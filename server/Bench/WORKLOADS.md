# What happens when 1,000 customers arrive together?

Each burst starts 1,000 client tasks against one Release build of CinemaAPI on localhost. All customers load a 100-seat map. Some stop there, while others request a hold over SignalR, release it, create an order or complete a simulated payment. Actions run as soon as the preceding response arrives. The mix is synthetic and does not estimate production traffic.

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

## Performance

The table gives the **median of three per-run p95 values** in seconds, rounded to two decimals. Each column represents a different traffic mix. Individual step percentiles cannot be added to obtain journey latency.

| Client-observed p95 | Browsing | Mixed | Checkout surge |
|---|---:|---:|---:|
| Load the seat map | 16.64 | 5.16 | 26.33 |
| Receive a hold decision | 7.45 | 2.60 | 5.06 |
| Release a hold | 1.37 | 2.40 | 2.82 |
| Create an order | 4.26 | 3.53 | 10.90 |
| Initiate MoMo | 1.95 | 1.84 | 16.47 |
| Process MoMo callback | 0.52 | 0.52 | 5.64 |
| Generate VNPAY URL | 1.21 | 1.24 | 11.63 |
| Process VNPAY return | 0.97 | 0.88 | 9.57 |
| Map to confirmed order | 19.45 | 8.78 | 43.43 |
| Map to declined payment | 19.42 | 8.76 | 43.39 |

**Variation matters.** The mixed profile had a faster median than browsing, but its slowest burst took 33.41 seconds. The three runs per profile shared a host with other workloads and ran at different times. They cannot establish that adding checkout work improves map performance. The surge took over 42 seconds in every run. Loading the seat map was the slowest individual stage by median p95. These measurements alone cannot isolate the underlying cause.

| Per-run measurements | Browsing | Mixed | Checkout surge |
|---|---:|---:|---:|
| Burst duration, min–max (s) | 7.92–20.00 | 8.38–33.41 | 42.15–45.17 |
| Completed sessions/s, median | 51.38 | 113.70 | 22.95 |
| API CPU seconds, median | 36.13 | 38.95 | 69.58 |
| API peak working set, largest (MiB) | 309.50 | 349.97 | 375.83 |
| MySQL Questions, median | 11,842 | 28,702 | 43,305 |
| MySQL connections, largest peak | 81 | 128 | 98 |
| Redis commands, median | 1,049 | 2,664 | 3,084 |
| Redis peak memory, largest (MiB) | 1.25 | 1.35 | 1.45 |
| Linked seats matching Redis before disconnect | 80 | 410 | 690 |

Across the nine recorded bursts, all 3,900 orders matched their expected final states. The simulator approved 3,180 payments and declined 360. The other 360 orders remained pending. The audit confirmed that declined orders had no seat or Redis hold. We observed no Redis evictions or MySQL row lock waits in these measurement windows.

## What the measurements cover

- **Timing.** Each scenario runs three times on fresh processes and data. SignalR users open connections and join rooms in groups of 25 before timing. One seat map request warms up the API. The clock starts when the first session starts and stops when the last completes. Each confirmed journey starts with the map request and ends after the callback response. No login, browsing delay, browser rendering, Internet latency or human payment time is included.
- **Payment boundary.** The real controllers and services create payment records and validate signed test callbacks. MoMo sends an HTTP request to a loopback stub. VNPAY generates a URL locally. The driver never opens a provider checkout page. No money moves. These numbers describe server-side processing.
- **Architecture.** The Node.js load generator, local gateway, one .NET 10 API process, MySQL 8.0.44 and Redis 8.12.2 share a Windows host with an Intel Core i5-12450HX. Redis stores seat holds. SignalR uses WebSockets without a multi-node backplane. Lock latency includes the hub, Redis, group broadcasts and client scheduling.
- **Observability.** API CPU time sums work across cores. Peak working set, peak Redis memory and MySQL connection high-water marks include setup. Redis commands and MySQL Questions are counter differences between two probes, including monitoring and any background work. The deadlock counter was unavailable, so the JSON records null. Concurrent sessions are client tasks, not simultaneous database connections.
- **Boundaries.** Results apply to these bursts and this dataset. They do not establish a sustained request limit or prove that every possible interleaving is safe. Startup and database audit times are excluded. Earlier simultaneous room entry [timed out](README.md#limits).

## Controls and counterexamples

The [separate control run](cases.json) used two clients and isolated showtimes. **19 of 25 checks matched expectations.** The six mismatches below are reproducible inputs for investigation. They are outside the nine timed bursts. They do not estimate a real provider's failure rate.

| Test | Expected | Observed |
|---|---|---|
| Release with another user's ID, then request the seat | Original owner keeps it | Both attempts denied |
| Owner releases, another user requests | Seat becomes available | New hold granted |
| Same seat number, different showtime | Independent holds | Both granted |
| Disconnect before vs. after order creation | Release an unbooked hold, keep a pending one | Both matched |
| Two free seats vs. one already booked | Assign both or roll back the entire second order | Original booking preserved, free seat unchanged |
| Valid approval vs. decline | Confirm and keep the seat or cancel and release | Both providers matched, released seats could be held again |
| Invalid callback signature | Keep the order and payment pending | Both providers matched |
| Repeat the same successful callback | Keep status, seat and original payment timestamp | Both kept the status and seat but **rewrote the timestamp** |
| Success followed by decline | Preserve the first terminal result | Both left a **confirmed order with a failed payment** |
| Decline followed by success | Preserve the first result or reconcile explicitly | Both left a **cancelled order with a successful payment and no seat** |

The last three rows each failed once per provider. The controls assume that a terminal outcome should remain stable until an explicit reconciliation step. The [MoMo](../CinemaAPI/services/Implementations/MomoPaymentService.cs) and [VNPAY](../CinemaAPI/services/Implementations/VnpayPaymentService.cs) handlers update payment fields again on later valid callbacks, while changing the booking only if it is pending. A repeated success also assigns a new payment time. These observations concern simulated callback sequences only. There was no transfer of funds.

The control command writes each expected and observed value and a `pass` flag. A completed command can contain failed checks. Read the flags before drawing conclusions.

## Reproduce

Follow the [benchmark prerequisites](README.md#how-to-reproduce). Run each command separately from the repository root because the harness reserves the same localhost ports. Each invocation starts a fresh isolated database, Redis and API. The final argument names a JSON output file.

```powershell
dotnet build server/Bench -c Release
node server/Bench/run.mjs --browse browse.json
node server/Bench/run.mjs --mixed mixed.json
node server/Bench/run.mjs --surge surge.json
node server/Bench/run.mjs --cases cases.json
```

[Load results](profiles.json) · [Control observations](cases.json) · [Test cases](cases.mjs)
