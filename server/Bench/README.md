# Seat booking load test

For the three 1,000-user traffic profiles, payment simulations and callback controls, see [mixed workloads](WORKLOADS.md). The tests below isolate seat contention before payment.

[Recorded results](results.json) · [Load generator](run.mjs) · [Test data and database checks](Program.cs)

## Can two orders claim the same seat?

We sent 1,000 concurrent requests directly to the booking API for a single seat, without using SignalR. We then matched the returned IDs to MySQL orders and seat assignments.

| Outcome | [Before](before.json) | [After](results.json) |
|---|---:|---:|
| HTTP 200, pending order linked to the seat | 1 | 1 |
| HTTP 200, pending order without a seat | 11 | 0 |
| HTTP 409, seat unavailable | 0 | 999 |
| HTTP 500 | 988 | 0 |

The original code checked that a seat existed. A request that read the latest row version could still replace the previous booking ID. Concurrent writes with stale versions triggered database exceptions. The number of successful overwrites varied with timing.

[BookingService](../CinemaAPI/services/Implementations/BookingService.cs) now updates only available seats with no booking ID. If the number of updated rows differs from the requested count, the whole transaction rolls back and the API returns HTTP 409. This protects the committed seat assignment. The database check alone does not authenticate the owner of an outstanding Redis hold.

The [regression test](../CinemaAPI.Tests/AdditionalServiceTests.cs) also checks that an order for a free seat and an occupied seat leaves both unchanged. Run it before the load test.

```bash
dotnet test server/CinemaAPI.Tests -c Release --filter BookingConflict
```

The [seat ownership model](../../verification/seat_claim/README.md) describes the first-writer rule and its verification scope.

## How to reproduce

The two runs used [a4f5be8](https://github.com/thanhnhat23/PBL3_Cinema-Management/commit/a4f5be8) and [abf104b](https://github.com/thanhnhat23/PBL3_Cinema-Management/commit/abf104b) on Windows with an Intel Core i5-12450HX (12 logical processors). Node.js 24.13.0, one .NET 10 Release API process, MySQL 8.0.44 and Redis 8.12.2 shared the same machine. Redis stored seat holds. SignalR used WebSockets without a Redis backplane.

Install .NET SDK 10 and Node.js 24. Put `mysqld`, `mysql`, `mysqladmin` and `redis-server` on PATH or set `REDIS_SERVER` to the Redis executable. Run these commands from the repository root.

```powershell
npm ci --prefix client
dotnet build server/Bench -c Release
node server/Bench/run.mjs
```

Pass a new JSON file path as the last argument to save a run. The script uses temporary storage and requires free localhost ports 43316 (MySQL), 46379 (Redis) and 45319 (API). It creates a fresh schema from the EF Core model and stops the test processes on completion.

## What the numbers measure

- **Seat map.** Each worker warms up with one GET. Each concurrency level then measures 1,000 requests in total. Every response must return HTTP 200 and 100 seats. Throughput is the number of completed requests divided by elapsed time.
- **Same seat.** After warm-up, 1,000 clients request one new seat per round for 20 rounds. Each round must yield one winner and 999 responses identifying that winner. Only the winner creates an order. Latency includes both accepted and rejected holds.
- **Different seats.** One burst of 1,000 clients spans 10 showtimes with 100 seats each. Each client submits its order after receiving its hold. End-to-end latency runs from the lock request through receipt of the booking response.
- **Database audit.** The script matches each returned booking ID to its user, showtime and seat in MySQL. The report counts pending orders and linked seats separately.
- **Timing.** Percentiles use the nearest-rank method on client-side timings. They exclude SignalR connection setup, room entry and payment.

## Limits

A simultaneous room join timed out after 30 seconds during an initial trial. The recorded run opened connections in groups of 50 and joined rooms in groups of 25 before 1,000 users competed for seats together. These local bursts do not establish sustained production capacity.
