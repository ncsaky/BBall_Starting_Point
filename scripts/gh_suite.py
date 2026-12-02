#!/usr/bin/env python3
"""Run the full test suite on GitHub Actions, split across 12 machines at once (standard library only).

Needs only `git push` to work (no GitHub login or API). It pushes your last COMMIT (uncommitted changes are not
tested: commit first) to the branch ci/<name>; the workflow in .github/workflows/suite.yml runs every shard and pushes a
small results file to the branch ci-results/<name>; this script polls for it with `git fetch`, prints it, and exits
non-zero if anything failed.

  .venv/bin/python scripts/gh_suite.py run                  # test HEAD, name = this branch's name
  .venv/bin/python scripts/gh_suite.py run --name mytry --rev origin/main
  .venv/bin/python scripts/gh_suite.py run --no-wait        # push and return; later: gh_suite.py wait --name mytry
  .venv/bin/python scripts/gh_suite.py wait --name mytry
  .venv/bin/python scripts/gh_suite.py clean                # delete ci/ and ci-results/ branches older than a day
  .venv/bin/python scripts/gh_suite.py clean --all

The workflow file and scripts/ci_collect.py are added to the pushed commit if it lacks them or has older copies (it
is then a one-file-bigger "wrapper" commit on top of yours), so any branch can be tested. Free minutes are limited
(about 100 runner-minutes per full run): don't run it for a change a focused test can check.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INJECT = [".github/workflows/suite.yml", "scripts/ci_collect.py"]
REMOTE = "origin"


def git(*args: str, check: bool = True, env: dict | None = None, input: str | None = None) -> subprocess.CompletedProcess:
    proc = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, env=env, input=input)
    if check and proc.returncode != 0:
        sys.exit(f"git {' '.join(args)} failed:\n{proc.stderr.strip()}")
    return proc


def safe_name(text: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "-", text).strip("-.") or "suite"


def remote_sha(ref: str) -> str:
    out = git("ls-remote", REMOTE, ref, check=False).stdout.strip()
    return out.split()[0] if out else ""


def tested_commit(rev: str) -> tuple[str, str]:
    """(commit to push, the commit you asked for). Adds the workflow and collector when the commit lacks them."""
    base = git("rev-parse", "--verify", f"{rev}^{{commit}}").stdout.strip()
    with tempfile.TemporaryDirectory() as folder:
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(folder) / "index")}
        git("read-tree", base, env=env)
        changed = False
        for path in INJECT:
            local = ROOT / path
            if not local.exists():
                sys.exit(f"{path} is missing from this checkout; run gh_suite.py from a checkout that has it")
            blob = git("hash-object", "-w", str(local)).stdout.strip()
            have = git("rev-parse", f"{base}:{path}", check=False).stdout.strip()
            if have != blob:
                git("update-index", "--add", "--cacheinfo", f"100644,{blob},{path}", env=env)
                changed = True
        if not changed:
            return base, base
        tree = git("write-tree", env=env).stdout.strip()
    wrapper = git("commit-tree", tree, "-p", base, "-m", f"CI wrapper: adds the suite workflow to {base[:10]}").stdout.strip()
    return wrapper, base


def fetch_results(name: str) -> dict | None:
    ref = f"refs/remotes/{REMOTE}/ci-results/{name}"
    got = git("fetch", REMOTE, f"+refs/heads/ci-results/{name}:{ref}", check=False)
    if got.returncode != 0:
        return None
    shown = git("show", f"{ref}:results.json", check=False)
    return json.loads(shown.stdout) if shown.returncode == 0 else None


def print_results(name: str, report: dict) -> None:
    ref = f"refs/remotes/{REMOTE}/ci-results/{name}"
    text = git("show", f"{ref}:results.md").stdout
    out = ROOT / "output" / "gh-suite"
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{name}.md").write_text(text)
    times = git("show", f"{ref}:module_seconds.json", check=False)
    if times.returncode == 0:      # this run's time per test file: copy it to tests/module_seconds.json to rebalance the shards
        (out / f"{name}-module_seconds.json").write_text(times.stdout)
    lines = text.split("\n")
    print("\n".join(lines[:400]))
    if len(lines) > 400:
        print(f"... {len(lines) - 400} more lines; the full file is {out / (name + '.md')}")
    print(f"(results saved to {out / (name + '.md')})")


def wait(name: str, sha: str, timeout_min: float, poll: int = 30) -> int:
    started = time.time()
    warned = False
    print(f"Waiting for ci-results/{name} (checking every {poll}s; a full run takes about 10-15 minutes)...", flush=True)
    while time.time() - started < timeout_min * 60:
        report = fetch_results(name)
        if report and report.get("sha") == sha:
            print(f"Finished after {(time.time() - started) / 60:.1f} min of waiting.\n")
            print_results(name, report)
            return 0 if report.get("passed") else 1
        if not warned and time.time() - started > 15 * 60:
            warned = True
            print("No result after 15 minutes. If the run never started, check Actions (billing or settings) on GitHub: "
                  f"github.com/ncsaky/BBall_Starting_Point/actions. Still waiting...", flush=True)
        time.sleep(poll)
    print(f"Gave up after {timeout_min:g} minutes; look at ci-results/{name} later with: gh_suite.py wait --name {name}")
    return 2


def cmd_run(args: argparse.Namespace) -> int:
    dirty = git("status", "--porcelain", "--untracked-files=no").stdout.strip()
    if dirty and args.rev == "HEAD" and not args.allow_dirty:
        sys.exit("You have uncommitted changes; only commits are tested. Commit first (or pass --allow-dirty to test the "
                 "last commit anyway).")
    name = safe_name(args.name or git("rev-parse", "--abbrev-ref", "HEAD").stdout.strip())
    push_sha, base = tested_commit(args.rev)
    print(f"Testing {base[:10]} ({git('log', '-1', '--format=%s', base).stdout.strip()[:70]}) as ci/{name}")
    # Remove the old results first, so anything that appears afterwards is from this run. A branch that is already at
    # exactly this commit would not start a run when pushed again, so delete it first too.
    git("push", REMOTE, "--delete", f"ci-results/{name}", check=False)
    if remote_sha(f"refs/heads/ci/{name}"):
        git("push", REMOTE, "--delete", f"ci/{name}", check=False)
    pushed = git("push", "--force", REMOTE, f"{push_sha}:refs/heads/ci/{name}", check=False)
    if pushed.returncode != 0:
        sys.exit(f"Push failed:\n{pushed.stderr.strip()}")
    print(f"Pushed. Run view: https://github.com/ncsaky/BBall_Starting_Point/actions (branch ci/{name})")
    if args.no_wait:
        print(f"Later: .venv/bin/python scripts/gh_suite.py wait --name {name} --sha {push_sha}")
        return 0
    return wait(name, push_sha, args.timeout)


def cmd_wait(args: argparse.Namespace) -> int:
    name = safe_name(args.name)
    if args.sha:
        return wait(name, args.sha, args.timeout)
    report = fetch_results(name)
    if report is None:
        print(f"No results on ci-results/{name} yet.")
        return 2
    print_results(name, report)
    return 0 if report.get("passed") else 1


def cmd_clean(args: argparse.Namespace) -> int:
    git("fetch", REMOTE, "--prune", "+refs/heads/ci/*:refs/remotes/origin/ci/*", "+refs/heads/ci-results/*:refs/remotes/origin/ci-results/*",
        check=False)
    refs = git("for-each-ref", "--format=%(refname:short) %(committerdate:unix)", "refs/remotes/origin/ci/", "refs/remotes/origin/ci-results/").stdout
    cutoff = time.time() - (0 if args.all else args.days * 86400)
    doomed = []
    for line in refs.strip().splitlines():
        ref, stamp = line.rsplit(" ", 1)
        if float(stamp) <= cutoff:
            doomed.append(ref.removeprefix("origin/"))
    if not doomed:
        print("Nothing to delete.")
        return 0
    for start in range(0, len(doomed), 20):
        git("push", REMOTE, "--delete", *doomed[start:start + 20], check=False)
    print(f"Deleted {len(doomed)} branches: {', '.join(doomed)}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    run = sub.add_parser("run", help="push a commit and wait for the suite")
    run.add_argument("--name", help="branch name suffix (default: the current branch's name)")
    run.add_argument("--rev", default="HEAD", help="commit to test (default HEAD)")
    run.add_argument("--no-wait", action="store_true")
    run.add_argument("--allow-dirty", action="store_true")
    run.add_argument("--timeout", type=float, default=60, help="minutes to wait (default 60)")
    wait_p = sub.add_parser("wait", help="wait for / read an earlier run's results")
    wait_p.add_argument("--name", required=True)
    wait_p.add_argument("--sha", help="the commit the run was for (waits until its results appear)")
    wait_p.add_argument("--timeout", type=float, default=60)
    clean = sub.add_parser("clean", help="delete old ci/ and ci-results/ branches on GitHub")
    clean.add_argument("--days", type=float, default=1)
    clean.add_argument("--all", action="store_true")
    args = parser.parse_args()
    return {"run": cmd_run, "wait": cmd_wait, "clean": cmd_clean}[args.cmd](args)


if __name__ == "__main__":
    sys.exit(main())
