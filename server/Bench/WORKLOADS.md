# Booking and payment under 1,000 concurrent sessions

The [baseline](baseline/profiles.json) at **bf17460** and [updated API](profiles.json) at **04da417** each completed nine bursts. The updated API passed all 25 controls. Confirmation p95 fell for browsing and checkout surge. Mixed traffic was slower against the historical sample, so we also reran both builds in alternating order.

[Mixed traffic diagnosis and CPU controls](#why-mixed-varied)

## Before and after

Burst duration covers all 1,000 sessions. Confirmation p95 covers only approved journeys. Each comparison uses the median of three per-run values, with changes calculated before rounding. All times are in seconds.

| Profile | Before burst durations | After burst durations | Confirmation p95, before → after | Change |
|---|---|---|---:|---:|
| Browsing | 19.46 / 20.00 / 7.92 | 4.34 / 7.54 / 7.85 | 19.45 → 7.54 | -61.2% |
| Mixed | 8.38 / 33.41 / 8.80 | 15.61 / 14.07 / 14.57 | 8.78 → 14.53 | +65.4% |
| Checkout surge | 45.17 / 42.15 / 43.58 | 20.23 / 8.96 / 5.13 | 43.43 → 8.90 | -79.5% |

## Mixed traffic recheck

The [six extra runs](mixed-recheck.json) used the same 1,000-session mix, in order old 1, new 1, new 2, old 2, old 3, new 3. They are excluded from the nine-run totals for each version.

| Confirmation p95 (s) | Run 1 | Run 2 | Run 3 | Median |
|---|---:|---:|---:|---:|
| Before | 7.99 | 7.94 | 8.08 | 7.99 |
| After | 4.64 | 4.24 | 6.17 | 4.64 |

Median p95 fell 41.9% in this recheck. The direction reversed relative to the historical comparison. The measurements do not establish the cause of the variation or a consistent speedup under mixed traffic.

## Why Mixed varied

A follow-up compared the API at **87c53d7** and **2c601c5** with identical Mixed inputs. The first version shared concurrent database reads. The second also serializes each in-flight seat map once using the MVC JSON options. Completed responses are discarded. Each burst still delivered 27,752,100 bytes of map JSON.

**CPU placement was a major contributor.** With the updated API, the first two runs on four performance cores took 5.91 and 5.98 s at p95. The two intervening efficiency-core runs took 10.25 and 9.83 s. Both configurations used four logical CPUs. This reproduces a substantial gap without changing code or traffic. The original bursts lacked per-core telemetry, so the full historical spread remains unexplained.

**Code impact under the same CPU allocation.** Across three runs per build on four performance cores, median confirmation p95 fell 9.2%, map p95 fell 15.8% and API CPU time fell 10.7%. MySQL Questions rose 1.5%. Default median confirmation p95 improved 4.6% but varied widely. With only the API restricted to two performance cores, the median rose from 6.77 to 7.68 s in two runs per build. The small samples do not establish a universal speedup.

Each row reports all approval journey p95s in run order and the median of each metric. Driver lag is the largest delay observed by a 10 ms Node event loop monitor per run. All [18 diagnostic runs, two preliminary checks and CPU samples](mixed-cpu.json) are separate from the original profile totals.

| CPU placement | API | Confirmation p95 per run (s) | Median (s) | Map p95 (s) | API CPU (s) | Driver lag (ms) | MySQL Questions |
|---|---|---|---:|---:|---:|---:|---:|
| Default | Before | 4.21 / 14.67 / 14.84 | 14.67 | 5.26 | 25.80 | 1566 | 17393 |
| Default | After | 4.00 / 14.00 / 14.53 | 14.00 | 5.04 | 23.56 | 1625 | 17390 |
| API only, CPU 0 and 2 | Before | 8.16 / 5.37 | 6.77 | 3.48 | 11.78 | 290 | 17846 |
| API only, CPU 0 and 2 | After | 7.73 / 7.63 | 7.68 | 4.55 | 12.02 | 636 | 17385 |
| Stack, 4 E-cores | After | 10.25 / 9.83 | 10.04 | 5.61 | 18.48 | 1073 | 17369 |
| Stack, 4 P-cores | Before | 6.58 / 6.68 / 6.25 | 6.58 | 4.05 | 14.33 | 346 | 19008 |
| Stack, 4 P-cores | After | 5.91 / 5.98 / 6.62 | 5.98 | 3.41 | 12.80 | 485 | 19290 |

Two preliminary runs on the old build checked the instrumentation before the paired test. They are listed under `preflight` and excluded from the table.

### What the evidence supports

- **Same build, different timings.** Before the change, default runs ranged from 4.21 to 14.84 seconds. During the 14.67 s run the driver recorded 2.01 s of maximum event loop delay, compared with 0.29 s during the 4.21 s run. This can delay HTTP reads, SignalR handling and the next checkout step. It also affects the local MoMo stub in the same Node process. The client timer includes all of this work.
- **Per-core pressure.** During a slow default run after the change, all four efficiency cores reached 100% in 11 consecutive samples from Windows performance counters while other logical processors had spare capacity. Whole-machine utilization averaged 45.5% over the burst. These are host-wide counters. They cannot attribute individual threads or identify why the scheduler chose a particular CPU in earlier runs.
- **Data checks.** Every burst still produced 360 confirmations, 40 declines, 50 pending orders, 410 linked seats and 410 matching holds. All runs recorded zero MySQL row lock waits and zero Redis evictions. These counters cannot exclude other sources of I/O latency.
- **Scope.** The machine hosted every component. The controlled runs change placement for all processes, including the load generator. The default and restricted results should be compared within their own rows. For deployment sizing, repeat on separate hosts with the same CPU allocation and more samples.

### Reproduce the CPU comparison

Use the same driver for both API builds. Run each variant separately after the [setup steps](README.md#how-to-reproduce). Windows reported CPU pairs 0–1, 2–3, 4–5 and 6–7 as performance cores and CPUs 8–11 as efficiency cores on this i5-12450HX. Adapt masks to your CPU topology. The [launcher](mixed-cpu.ps1) restores its original mask on exit.

```powershell
node server/Bench/run.mjs --mixed default.json
$env:BENCH_API_AFFINITY = '5'
try { node server/Bench/run.mjs --mixed api-only.json }
finally { Remove-Item Env:BENCH_API_AFFINITY }
pwsh -NoProfile -File server/Bench/mixed-cpu.ps1 -CpuMask 85 -OutputPath performance.json
pwsh -NoProfile -File server/Bench/mixed-cpu.ps1 -CpuMask 3840 -OutputPath efficiency.json
```

Mask 5 restricts the API alone after launch. Mask 85 chooses CPUs 0, 2, 4 and 6. Mask 3840 selects 8 through 11. The latter two apply before startup to the whole benchmark process tree, which may also affect runtime worker counts. No affinity setting is applied by default.

## Where the users went

| Users per run | Browsing | Mixed | Checkout surge |
|---|---:|---:|---:|
| Read a map and leave | 800 | 300 | 0 |
| Lose a race for a seat | 0 | 100 | 200 |
| Hold and voluntarily release | 100 | 150 | 50 |
| Leave an order pending | 20 | 50 | 50 |
| Simulated payment declined | 20 | 40 | 60 |
| Simulated payment approved | 60 | 360 | 640 |
| **Total** | **1,000** | **1,000** | **1,000** |

Each profile spans ten showtimes. Half of all payment attempts use MoMo and half use VNPAY. The decline counts are inputs to the simulator. They are independent of server errors. The [driver](mixed.mjs) checks all HTTP responses, every winning and losing hold, the reported holder, callback signatures and outcomes, then compares booking IDs, users, amounts, seat assignments and payment records against MySQL. It reads every corresponding Redis key before clients disconnect. A mismatch fails the run.

Across nine bursts per version, the driver counted 4,800 successful holds, 900 contested losses and 900 voluntary releases. Of 3,900 orders, 3,180 were confirmed, 360 cancelled and 360 left pending. Each provider handled 1,770 simulated payments. The audit found no unexpected mismatches.

## Latency by step

Median per-run p95 in seconds, before → after. Step percentiles cannot be added to obtain a journey percentile.

| Metric | Browsing | Mixed | Checkout surge |
|---|---:|---:|---:|
| Load seat map | 16.64 → 4.62 | 5.16 → 7.81 | 26.33 → 6.43 |
| Hold decision | 7.45 → 0.70 | 2.60 → 3.60 | 5.06 → 2.35 |
| Voluntary release | 1.37 → 1.53 | 2.40 → 2.36 | 2.82 → 0.90 |
| Create booking | 4.26 → 1.93 | 3.53 → 5.85 | 10.90 → 2.42 |
| Start MoMo checkout | 1.95 → 1.41 | 1.84 → 3.38 | 16.47 → 1.46 |
| MoMo callback | 0.52 → 0.31 | 0.52 → 1.75 | 5.64 → 0.46 |
| Generate VNPAY URL | 1.21 → 1.09 | 1.24 → 2.36 | 11.63 → 1.00 |
| VNPAY return | 0.97 → 0.64 | 0.88 → 1.89 | 9.57 → 0.75 |
| Map to confirmation | 19.45 → 7.54 | 8.78 → 14.53 | 43.43 → 8.90 |
| Map to decline | 19.42 → 7.51 | 8.76 → 14.46 | 43.39 → 8.76 |

## Throughput and resource use

Median of three observations per profile, before → after. Peak metrics use the median of the three run peaks.

| Metric | Browsing | Mixed | Checkout surge |
|---|---:|---:|---:|
| Sessions completed per second | 51.38 → 132.58 | 113.7 → 68.65 | 22.95 → 111.58 |
| API CPU seconds | 36.13 → 14.08 | 38.95 → 25.91 | 69.58 → 25.39 |
| API peak working set (MiB) | 297.95 → 277.54 | 347.3 → 290.41 | 354.8 → 302.07 |
| Redis commands | 1,049 → 1,086 | 2,664 → 2,744 | 3,084 → 3,205 |
| Redis peak memory (MiB) | 1.25 → 1.22 | 1.35 → 1.35 | 1.42 → 1.42 |
| MySQL Questions | 11,842 → 4,185 | 28,702 → 17,668 | 43,305 → 29,612 |
| MySQL peak connections | 70 → 49 | 93 → 101 | 89 → 84 |
| Redis evictions | 0 → 0 | 0 → 0 | 0 → 0 |
| MySQL row lock waits | 0 → 0 | 0 → 0 | 0 → 0 |

The API now shares in-flight seat map reads for the same showtime, batches price lookups, pools database contexts and resolves the MySQL version once. The hub pipelines Redis operations. CPU time and MySQL statement counts fell in all three profiles. Redis command counts rose slightly. These runs measure the combined changes and cannot isolate the contribution of any single optimization.

## Seat contention in isolation

One [baseline run](baseline/results.json) and one [updated run](results.json) excluded payment. Latencies below are client p95 in milliseconds.

| Scenario | Before | After |
|---|---:|---:|
| Seat map, 1,000 concurrent requests (requests/s) | 452 | 1,553 |
| Seat map, 1,000 concurrent requests | 1,936.21 | 491.49 |
| Same seat, 20 rounds of 1,000 hold attempts | 1,367.44 | 91.39 |
| Different seats, 1,000 holds | 2,255.73 | 582.55 |
| Different seats, hold through booking | 4,719.88 | 1,982.32 |
| Same seat, 1,000 direct booking requests | 2,403.46 | 1,024.12 |

Both runs yielded one winner per round, 1,000 linked orders for distinct seats and one linked order plus 999 HTTP 409 conflicts for the direct race. The [earlier 12 HTTP successes](before.json) came from a separate revision before the seat fix. Only one of those 12 orders retained the seat. The other 11 lost the link and 988 requests returned HTTP 500 after concurrent database updates.

## Payment controls and counterexamples

[Before](baseline/cases.json) **19/25** passed. [After](cases.json) **25/25** passed. Each sequence below failed once for MoMo and once for VNPAY.

| Signed callbacks | Before, both providers | After, both providers |
|---|---|---|
| Approval twice | Second callback rewrote payment time | Original timestamp and seat retained |
| Approval then decline | Confirmed booking with failed payment | Confirmed and paid, seat retained |
| Decline then approval | Cancelled booking with successful payment and no seat | Cancelled and failed, seat free |

[Payment completion](../CinemaAPI/services/Implementations/PaymentCompletion.cs) conditionally updates a pending booking in a transaction. The first committed outcome wins. Subsequent valid callbacks return the stored result. A decline clears seat links in the transaction and releases the matching Redis hold after commit. Contradictory external settlements would require separate reconciliation.

Other controls covered invalid signatures (order stays pending), unauthorized release, reacquisition after release, independent showtimes, disconnects with and without an order, and rollback when only one of two requested seats is available.

In a separate [race test](races.json), each of 40 orders received an approval and a decline concurrently. Both responses agreed with the database and seat audit in **40/40** pairs. MoMo finished with 11 confirmations and 9 cancellations, VNPAY with 6 and 14. Either outcome can win. These counts describe callback ordering and do not estimate provider reliability.

## Measurement limits

- **Timing.** Each scenario runs three times on fresh processes and data. SignalR users open connections and join rooms in groups of 25 before timing. One seat map request warms up the API. The clock starts when the first session starts and stops when the last completes. Each confirmed journey starts with the map request and ends after the callback response. No login, browsing delay, browser rendering, Internet latency or human payment time is included.
- **Payment boundary.** The real controllers and services create payment records and validate signed test callbacks. MoMo sends an HTTP request to a loopback stub. VNPAY generates a URL locally. The driver never opens a provider checkout page. No money moves. These numbers describe server-side processing.
- **Architecture.** The Node.js load generator, local gateway, one .NET 10 API process, MySQL 8.0.44 and Redis 8.12.2 share a Windows host with an Intel Core i5-12450HX. Redis stores seat holds. SignalR uses WebSockets without a multi-node backplane. Lock latency includes the hub, Redis, group broadcasts and client scheduling.
- **Observability.** API CPU time sums work across cores. Peak working set, peak Redis memory and MySQL connection high-water marks include setup. Redis commands and MySQL Questions are counter differences between two probes, including monitoring and any background work. The deadlock counter was unavailable, so the JSON records null. Concurrent sessions are client tasks, not simultaneous database connections.
- **Boundaries.** Results apply to these bursts and this dataset. They do not establish a sustained request limit or prove that every possible interleaving is safe. Startup and database audit times are excluded. Earlier simultaneous room entry [timed out](README.md#limits).

## Reproduce

Follow the [benchmark prerequisites](README.md#how-to-reproduce). Run each command separately from the repository root because the harness reserves the same localhost ports. Each invocation starts a fresh isolated database, Redis and API. The final argument names a JSON output file.

```powershell
dotnet build server/Bench -c Release
node server/Bench/run.mjs --browse browse.json
node server/Bench/run.mjs --mixed mixed.json
node server/Bench/run.mjs --surge surge.json
node server/Bench/run.mjs --cases cases.json
node server/Bench/run.mjs --races races.json
```

[Load results](profiles.json) · [Control observations](cases.json) · [Test cases](cases.mjs)


Run each timed profile three times with distinct filenames. For the recheck, build both revisions separately and run the mixed profile in the order shown above. The updated control runner writes observations before exiting with an error if any check fails.
