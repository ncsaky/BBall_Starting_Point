import threading
import time
import unittest

from nba_gm_data.app_server import SimulationPace


class SimulationPaceTest(unittest.TestCase):
    def send_in_background(self, pace, date):
        done = threading.Event()
        threading.Thread(target=lambda: (pace.before_sending(date), done.set()), daemon=True).start()
        return done

    def test_a_new_day_waits_until_the_screen_reaches_the_one_before(self):
        pace = SimulationPace(threading.Event())
        pace.before_sending("2027-01-11")
        pace.before_sending("2027-01-11")
        done = self.send_in_background(pace, "2027-01-12")
        self.assertFalse(done.wait(0.2))
        pace.day_shown("2027-01-11")
        self.assertTrue(done.wait(1))

    def test_stop_releases_a_waiting_day_at_once(self):
        stop = threading.Event()
        pace = SimulationPace(stop)
        pace.before_sending("2027-01-11")
        done = self.send_in_background(pace, "2027-01-12")
        stop.set()
        pace.wake()
        self.assertTrue(done.wait(1))

    def test_a_silent_browser_only_delays_a_day(self):
        pace = SimulationPace(threading.Event())
        pace.TIMEOUT_SECONDS = 0.1
        pace.before_sending("2027-01-11")
        started = time.monotonic()
        pace.before_sending("2027-01-12")
        self.assertLess(time.monotonic() - started, 1)


if __name__ == "__main__":
    unittest.main()
