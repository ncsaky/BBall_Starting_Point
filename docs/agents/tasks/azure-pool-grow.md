# Azure pool: grow (2026-12-01/02)

Progress: 5/5 - done, waiting for review

## In plain words

The worker pool went from four machines to **six**. Two new small machines (2 cores, 8 GB each) joined: one in West US 2
and one in Sweden. Together with the four we had, the pool can now run six long jobs side by side (4 + 2 + 4 + 2 + 4 + 2 = 18 cores;
the student plan allows 6 per region, so Canada, West US 2 and Sweden are now full).

**Two regions could not be used.** I tried both and cleaned up afterwards:

- **Belgium Central** has no ARM machines at all (only Intel/AMD sizes). Our worker disk is an ARM disk.
- **France Central** lists the ARM size, but Azure refuses it for this subscription ("capacity restrictions"; the
  bigger ARM families there have a quota of 0).

An Intel/AMD machine in those two regions would need a fresh set-up (new Python and Node install) and its results could
differ in the last decimal place from the ARM machines, because maths libraries differ between chip types. I did not do
that without asking. That would add up to 12 more cores if wanted.

## What was added

| Worker name | Machine | Region | Size | Price per hour (CA$) |
|---|---|---|---|---|
| westus2 | bball-worker-westus2b | West US 2 | B2ps_v2 (2 cores, 8 GB) | 0.0962 |
| sweden2 | bball-worker-swedencentralb | Sweden Central | B2ps_v2 (2 cores, 8 GB) | 0.0985 |

Both are copies of the existing workers' disk (the 22 November snapshot already stored in each region), so Ubuntu 24.04,
Python 3.12, the `~/venv` layout, Node 18, the `~/base` code copy and the same SSH key are identical. I deleted the old job
folders that came along with the copy. They deallocate when idle like the others (the script does it).

Prices for every size and region come from Azure's public price list in Canadian dollars:

| Size | Canada | West US 2 | Sweden |
|---|---|---|---|
| B4ps_v2 (4 cores, 16 GB) | 0.2104 | 0.1918 | 0.1975 |
| B2ps_v2 (2 cores, 8 GB) | 0.1054 | 0.0962 | 0.0985 |

Each machine also costs about **CA$12.80 a month while switched off** (64 GB disk CA$7.56 plus its fixed public address
CA$5.26). Six machines: about CA$77 a month, CA$2.55 a day, even with nothing running.

## Script changes (`scripts/azure_worker.py`)

- **Start bug:** already fixed on main (the budget is read from the shared config, commit 9c44fc60). Kept, and a test now
  covers a non-first machine starting.
- **Per-size prices and a money cap:** each worker entry has `size` and `price_per_hour` (CA$). The ledger prices each
  interval at its own machine's rate. New config key `monthly_cost_cap` (CA$); `run`/`start` refuse to start a machine
  once it is reached (the old `monthly_hour_cap` still applies too). `status` and the end of every `run` print dollars
  (they used US$ at one flat rate).
- **Plain SSH hosts (design only, none configured):** a worker entry with `"kind": "ssh"` has no start, stop or cost; it
  counts as always on, is never deallocated, and a finished job only has its folder cleaned. A host that allows two jobs
  is two entries with the same `host` and different `runs_dir` values (so each entry sees only its own jobs). That is
  what the UofT teach.cs machines would need (at most two niced background jobs).

Tests: `tests.test_azure_worker` (14 tests, 4 new) pass.

## Budget arithmetic

- Credit left today: CA$87. Keep CA$10 in reserve: **CA$77 to spend**.
- Fixed charges for six machines for the next 7 days: 6 × CA$12.82 ÷ 30 × 7 ≈ CA$18.
- That leaves about CA$59 for machine hours. The ledger already shows CA$13 of December hours (partly in the CA$87).
- Cost cap set to **CA$75 for December** (13 spent + about 59 more + a little slack), and the hour cap raised from 300
  to **800** (it no longer limits anything: at the cheapest price CA$75 is about 780 hours).
- If all six run flat out: 0.2104 + 0.1054 + 0.1918 + 0.0962 + 0.1975 + 0.0985 = **CA$0.90 an hour, CA$21.60 a day**,
  so the cap is about 2.7 days of everything running at once. After the cap the pool stops starting machines (a running
  job finishes); `--force-budget` overrides it.
- Warning: the fixed charges run on after the push. If nothing is run for a while, CA$77 a month drains the credit by
  itself. Delete the extra machines (not done) or ask for that when the heavy days are over.

## Proof

Ran through `azure_worker.py run --worker <name>`: each new machine started from off, copied the code, ran
`uname -m` (aarch64), `nproc` (2), `node -v` (v18.19.1), `tests.test_azure_worker` (14 tests, OK) and a browser-side
Node test, fetched the log, and deallocated itself (exit code 0 on both, on 2026-12-02 UTC). Status afterwards:

```
6 workers; this month 74.7 of 800 machine-hours, CA$13.33 of the CA$75.00 cap (plus about CA$12.70 a month per Azure machine ...)
  canada    B4ps_v2   VM running       jobs: gm-v3-s31
  westus    B4ps_v2   VM running       jobs: gm-v3-s32
  sweden    B4ps_v2   VM running       jobs: gm-v3-s33
  canada2   B2ps_v2   VM running
  westus2   B2ps_v2   VM deallocated
  sweden2   B2ps_v2   VM deallocated
```

The git-ignored config and ledger were backed up first (`output/azure_worker_config.json.bak-pool-grow`,
`output/azure_ledger.json.bak-pool-grow`). The other four machines were not touched. The failed France and Belgium
attempts (disk copies, network pieces) were all deleted; nothing of them remains.
