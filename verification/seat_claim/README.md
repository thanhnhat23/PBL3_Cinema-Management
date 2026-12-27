# Seat ownership contract

The model covers one seat for one showtime between releases. The database serializes competing writes to that row. Zero represents a null booking ID. Each successful order has a positive ID.

- [Rattle](src/lib.rt) describes the owner after a conditional update. An unavailable or already owned seat keeps its previous owner.
- [AnTT](specs/Lib.antt) specifies the transition. The `first-wins` lemma states that once a free seat takes a positive ID, any finite sequence of further attempts preserves it, even if the availability flag is stale.
- The model assumes atomic writes. It does not verify EF Core, MySQL isolation, Redis ownership, cancellation or payment. A separate [regression test](../../server/CinemaAPI.Tests/AdditionalServiceTests.cs) checks rollback across multiple seats. The [load test](../../server/Bench/README.md) checks concurrent HTTP requests against MySQL.

## Verification status

AnTT accepted all five declarations with no holes. Changing the occupied-seat case to overwrite the owner in a temporary copy caused the checker to reject both `occupied` and `first-wins`. The Rattle implementation has not been checked against the specification. The test machine lacked Bazel and a bootstrapped Rattle compiler.

## Run the checks

Start with the regression test from the project root. It fails against the original implementation at `a4f5be8`, which returned HTTP 200 for an overlapping order.

```sh
dotnet test server/CinemaAPI.Tests -c Release --filter BookingConflict
```

Use the [Rattle repository](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56) on Linux. Set `RATTLE_ROOT` to the checkout containing both `antt` and `rattle`. The default is `$HOME/rattle`.

```sh
export RATTLE_ROOT="$HOME/rattle"
(cd "$RATTLE_ROOT/antt" && cargo build --locked -p antt)
export ANTT="$RATTLE_ROOT/antt/target/debug/antt"
bash verification/seat_claim/check.sh
```

The default command checks the standalone AnTT specification. To also check the Rattle implementation against that specification, first bootstrap the Rattle compiler and install Bazelisk as described in its build guide. Then run the following command.

```sh
bash verification/seat_claim/check.sh --rattle
```
