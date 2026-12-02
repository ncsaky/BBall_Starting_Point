#!/usr/bin/env python3
"""Helper for the GitHub Actions suite (.github/workflows/suite.yml). Standard library only.

  shard   read one machine's worker logs (output/shard/worker*.log) and write its small result file
  js      run the tests/*.test.cjs browser tests with node, capturing failures, and write the result file
  report  gather every machine's result file into results.json and results.md (the last job pushes those two files)

You never need to run this by hand; scripts/gh_suite.py starts the workflow and reads the answer.
"""
from __future__ import annotations

import argparse
import calendar
import json
import math
import os
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

MAX_TRACE_LINES = 60       # per failing test
MAX_LOG_TAIL = 80          # lines of a crashed worker's log


def _started(path: str | None) -> int | None:
    try:
        return int(Path(path).read_text().strip()) if path else None
    except (OSError, ValueError):
        return None


def failure_blocks(text: str) -> list[dict]:
    """Every FAIL:/ERROR: block of a unittest log: the test name and the traceback (trimmed)."""
    blocks = []
    parts = re.split(r"^={70}$", text, flags=re.M)
    for part in parts[1:]:
        lines = part.strip("\n").split("\n")
        if not lines or not re.match(r"(FAIL|ERROR): ", lines[0]):
            continue
        body = [line for line in lines[1:] if not re.fullmatch(r"-{70}", line)]
        if len(body) > MAX_TRACE_LINES:
            body = body[: MAX_TRACE_LINES // 2] + ["    ... (trimmed) ..."] + body[-MAX_TRACE_LINES // 2:]
        blocks.append({"test": lines[0], "traceback": "\n".join(body)})
    return blocks


def cmd_shard(args: argparse.Namespace) -> int:
    logs = sorted(Path(args.logs).glob("worker*.log"))
    result = {"name": args.name, "kind": "python", "ran": 0, "failures": 0, "errors": 0, "skipped": 0,
              "import_skips": [], "import_errors": [], "failed": [], "crashed": [], "timings": {}, "skip_reasons": {}}
    if not logs:
        result["crashed"].append({"worker": 0, "tail": "no worker logs: the shard did not start the tests"})
    for log in logs:
        text = log.read_text(errors="ignore")
        found = re.findall(r"^PARALLEL_SUMMARY (.*)$", text, flags=re.M)
        if not found:
            tail = "\n".join(text.rstrip().split("\n")[-MAX_LOG_TAIL:])
            result["crashed"].append({"worker": log.stem, "tail": tail})
            continue
        summary = json.loads(found[-1])
        for key in ("ran", "failures", "errors", "skipped"):
            result[key] += summary[key]
        result["import_skips"] += summary["import_skips"]
        result["import_errors"] += summary["import_errors"]
        result["failed"] += failure_blocks(text)
        for reason, count in summary.get("skip_reasons", {}).items():
            result["skip_reasons"][reason] = result["skip_reasons"].get(reason, 0) + count
        for module, seconds in summary["timings"].items():
            result["timings"][module] = round(result["timings"].get(module, 0.0) + seconds, 2)
    result["started"] = _started(args.started)
    result["finished"] = int(time.time())
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{args.name}.json").write_text(json.dumps(result, indent=1))
    print(f"{args.name}: ran {result['ran']}, failures {result['failures']}, errors {result['errors']}, "
          f"skipped {result['skipped']}, crashed workers {len(result['crashed'])}")
    return 0


def tap_failures(text: str) -> str:
    """The `not ok` entries of node's test output with their detail blocks; the last lines if there are none."""
    lines = text.rstrip().split("\n")
    kept: list[str] = []
    inside = False
    for line in lines:
        if line.lstrip().startswith("not ok"):
            inside = True
        if inside:
            kept.append(line)
            if line.strip() == "...":
                inside = False
    chosen = kept if kept else lines
    return "\n".join(chosen[:MAX_TRACE_LINES] if kept else chosen[-MAX_TRACE_LINES:])


def cmd_js(args: argparse.Namespace) -> int:
    files = sorted(Path("tests").glob("*.test.cjs"))
    failed = []
    for path in files:
        proc = subprocess.run(["node", str(path)], capture_output=True, text=True)
        if proc.returncode != 0:
            tail = tap_failures(proc.stdout + proc.stderr)
            failed.append({"test": f"FAIL: {path.name}", "traceback": tail})
    result = {"name": args.name, "kind": "js", "ran": len(files), "failures": len(failed), "errors": 0, "skipped": 0,
              "import_skips": [], "import_errors": [], "failed": failed, "crashed": [],
              "started": _started(args.started), "finished": int(time.time())}
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{args.name}.json").write_text(json.dumps(result, indent=1))
    print(f"browser test files: {len(files)}, failed {len(failed)}")
    return 0


def job_times(repo: str, run_id: str) -> list[dict]:
    """This run's jobs (name, start, end) from the Actions API, using the workflow's own token. Best effort."""
    token = os.environ.get("GITHUB_TOKEN")
    if not (token and repo and run_id):
        return []
    try:
        request = urllib.request.Request(
            f"https://api.github.com/repos/{repo}/actions/runs/{run_id}/jobs?per_page=100",
            headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(request, timeout=30) as response:
            data = json.load(response)
    except Exception as exc:  # the report must still be written
        print(f"could not read job times: {exc}", file=sys.stderr)
        return []
    stamp = lambda s: calendar.timegm(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ")) if s else None
    jobs = []
    for job in data.get("jobs", []):
        jobs.append({"name": job["name"], "conclusion": job.get("conclusion"),
                     "started": stamp(job.get("started_at")), "completed": stamp(job.get("completed_at"))})
    return jobs


def cmd_report(args: argparse.Namespace) -> int:
    results = []
    for path in sorted(Path(args.inp).rglob("*.json")):
        results.append(json.loads(path.read_text()))
    names = {r["name"] for r in results}
    expected = [f"shard-{i}" for i in range(1, args.expected_shards + 1)] + ["browser"]
    missing = [n for n in expected if n not in names]
    totals = {key: sum(r[key] for r in results if r["kind"] == "python") for key in ("ran", "failures", "errors", "skipped")}
    failed = [f for r in results for f in r["failed"]]
    crashed = [{"shard": r["name"], **c} for r in results for c in r["crashed"]]
    import_errors = [e for r in results for e in r["import_errors"]]
    import_skips = [e for r in results for e in r["import_skips"]]
    js = next((r for r in results if r["kind"] == "js"), None)
    skip_reasons: dict[str, int] = {}
    for r in results:
        for reason, count in r.get("skip_reasons", {}).items():
            skip_reasons[reason] = skip_reasons.get(reason, 0) + count
    passed = not (failed or crashed or import_errors or missing) and totals["ran"] > 0 and js is not None

    jobs = job_times(args.repo, args.run_id)
    work = [j for j in jobs if j["started"] and j["completed"] and not j["name"].startswith("results")]
    billed = sum(math.ceil((j["completed"] - j["started"]) / 60) for j in work)       # each job rounds up to a minute
    first = min((j["started"] for j in work), default=None)
    last = max((j["completed"] for j in work), default=None)
    now = int(time.time())
    report = {
        "sha": args.sha, "ref": args.ref, "run_id": args.run_id, "passed": passed, "finished_at": now,
        "python_tests": totals, "browser_files": js["ran"] if js else None, "browser_failed": js["failures"] if js else None,
        "missing_results": missing, "crashed": crashed, "import_errors": import_errors, "import_skips": import_skips,
        "skip_reasons": dict(sorted(skip_reasons.items(), key=lambda kv: -kv[1])),
        "failed": failed,
        "wall_seconds": (last - first) if first and last else None,
        "billed_minutes": billed or None,
        "jobs": [{"name": j["name"], "starts_at": (j["started"] - first) if j["started"] and first else None,
                  "seconds": (j["completed"] - j["started"]) if j["started"] and j["completed"] else None,
                  "conclusion": j["conclusion"]} for j in jobs],
    }
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "results.json").write_text(json.dumps(report, indent=1))
    module_seconds: dict[str, float] = {}
    for r in results:
        for module, seconds in r.get("timings", {}).items():
            module_seconds[module] = round(module_seconds.get(module, 0.0) + seconds, 2)
    (out / "module_seconds.json").write_text(json.dumps(dict(sorted(module_seconds.items())), indent=1) + "\n")

    lines = [f"# Suite result: {'PASSED' if passed else 'FAILED'}", "",
             f"Commit {args.sha}, branch {args.ref}, run {args.run_id}.",
             f"Python tests: ran {totals['ran']}, failures {totals['failures']}, errors {totals['errors']}, skipped {totals['skipped']}.",
             f"Browser test files: {report['browser_files']} run, {report['browser_failed']} failed."]
    if report["wall_seconds"]:
        lines.append(f"Wall-clock {report['wall_seconds'] / 60:.1f} min; about {billed} billed runner-minutes.")
    if missing:
        lines.append(f"No result from: {', '.join(missing)} (that machine failed before reporting).")
    if skip_reasons:
        lines += ["", "Skipped tests, by reason:"] + [f"- {count} x {reason}" for reason, count in report["skip_reasons"].items()]
    for item in crashed:
        lines += ["", f"## Crashed worker ({item['shard']}, {item['worker']})", "```", item["tail"], "```"]
    for item in import_errors:
        lines.append(f"Import error: {item}")
    for item in failed:
        lines += ["", f"## {item['test']}", "```", item["traceback"], "```"]
    (out / "results.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:8]))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    shard = sub.add_parser("shard")
    shard.add_argument("--logs", required=True)
    shard.add_argument("--name", required=True)
    shard.add_argument("--out", required=True)
    shard.add_argument("--started")
    js = sub.add_parser("js")
    js.add_argument("--name", required=True)
    js.add_argument("--out", required=True)
    js.add_argument("--started")
    report = sub.add_parser("report")
    report.add_argument("--in", dest="inp", required=True)
    report.add_argument("--out", required=True)
    report.add_argument("--expected-shards", type=int, required=True)
    report.add_argument("--sha", required=True)
    report.add_argument("--ref", required=True)
    report.add_argument("--run-id", required=True)
    report.add_argument("--repo", default="")
    args = parser.parse_args()
    return {"shard": cmd_shard, "js": cmd_js, "report": cmd_report}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
