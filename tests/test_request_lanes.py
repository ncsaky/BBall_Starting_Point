"""Clicks first (pass 1, 2026-12-13): the page's background refreshes wait while a request the user asked for runs."""
import http.client
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

from nba_gm_data import app_server
from nba_gm_data.request_lanes import BACKGROUND, USER, RequestLanes, lane_from_header


class LaneRulesTests(unittest.TestCase):
    def test_only_the_background_header_value_means_background(self):
        self.assertEqual(lane_from_header("background"), BACKGROUND)
        self.assertEqual(lane_from_header(" Background "), BACKGROUND)
        for value in (None, "", "user", "anything"):
            self.assertEqual(lane_from_header(value), USER)

    def test_a_background_request_waits_while_a_user_request_runs(self):
        lanes = RequestLanes(max_wait=5)
        log, user_in, user_go = [], threading.Event(), threading.Event()

        def user():
            with lanes.enter(USER):
                user_in.set()
                user_go.wait(5)
                log.append("user done")

        def background():
            user_in.wait(5)
            with lanes.enter(BACKGROUND) as waited:
                log.append(("background start", waited > 0.05))

        threads = [threading.Thread(target=user), threading.Thread(target=background)]
        for thread in threads:
            thread.start()
        time.sleep(0.15)
        self.assertEqual(log, [], "the background request has not started while the user's runs")
        user_go.set()
        for thread in threads:
            thread.join(5)
        self.assertEqual(log, ["user done", ("background start", True)])

    def test_user_requests_never_wait_and_background_runs_one_at_a_time(self):
        lanes = RequestLanes(max_wait=5)
        with lanes.enter(BACKGROUND):
            with lanes.enter(USER) as waited:
                self.assertEqual(waited, 0.0)
            started = []
            second = threading.Thread(target=lambda: lanes.enter(BACKGROUND).__enter__() and None or started.append(True))
            second.start()
            time.sleep(0.1)
            self.assertEqual(started, [], "a second background request waits for the first")
        second.join(5)
        self.assertEqual(started, [True])

    def test_a_background_request_is_never_starved(self):
        lanes = RequestLanes(max_wait=0.2)
        with lanes.enter(USER):
            begun = time.monotonic()
            with lanes.enter(BACKGROUND) as waited:
                self.assertGreaterEqual(waited, 0.19)
            self.assertLess(time.monotonic() - begun, 1.5)


class LiveServerLaneTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="nba-lanes-")
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        with patch.object(app_server, "load_app_canonical", return_value={"teams": []}):
            self.server = app_server.make_gui_server(root=root, save_dir=root / "saves", port=0)
        worker = threading.Thread(target=self.server.serve_forever, daemon=True)
        worker.start()

        def cleanup():
            self.server.shutdown()
            self.server.server_close()
            worker.join(5)

        self.addCleanup(cleanup)
        self.port = self.server.server_address[1]
        self.token = self.call("GET", "/api/session")[1]["token"]

    def call(self, method, path, action=None, lane=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        headers = {"Host": f"127.0.0.1:{self.port}"}
        body = None
        if method == "POST":
            body = json.dumps({"action": action, "payload": {}}).encode()
            headers.update({"Content-Type": "application/json", "Content-Length": str(len(body)), app_server.API_TOKEN_HEADER: self.token})
            if lane:
                headers["X-NBA-GM-Lane"] = lane
        connection.request(method, path, body=body, headers=headers)
        response = connection.getresponse()
        data = json.loads(response.read())
        reply = response.status, data, dict(response.getheaders())
        connection.close()
        return reply

    def test_a_click_is_answered_before_a_waiting_refresh_and_says_how_long_the_server_worked(self):
        order, clicked_in = [], threading.Event()

        def dispatch(action, payload, **kwargs):
            if action == "player_card":
                clicked_in.set()
                time.sleep(0.3)
            order.append(action)
            return {"ok": True}

        with patch.object(app_server, "dispatch_app_action", side_effect=dispatch):
            replies = {}
            click = threading.Thread(target=lambda: replies.setdefault("click", self.call("POST", "/api/action", "player_card")))
            click.start()
            clicked_in.wait(5)
            refresh = threading.Thread(target=lambda: replies.setdefault("refresh", self.call("POST", "/api/action", "team_wants", lane="background")))
            refresh.start()
            click.join(10)
            refresh.join(10)
        self.assertEqual(order, ["player_card", "team_wants"])
        status, _, headers = replies["click"]
        self.assertEqual(status, 200)
        self.assertRegex(headers.get("Server-Timing", ""), r"^app;dur=\d+(\.\d)?$")
        self.assertGreaterEqual(float(headers["Server-Timing"].split("=")[1]), 250)


if __name__ == "__main__":
    unittest.main()
