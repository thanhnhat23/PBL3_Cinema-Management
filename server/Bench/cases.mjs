import assert from 'node:assert/strict';

// Independent showtimes in a fresh database. No inputs from a real payment provider.
export async function cases({ clients, change, http, gateway, users, audit }) {
  const [a,b] = clients;
  await Promise.all([a.start(), b.start()]);
  const hold = async (i, show, seat) => (await change(i, show, seat, 'Lock')).success;
  const drop = async (i, show, seat) => (await change(i, show, seat, 'Unlock')).success;
  const book = (i, show, seats, expected = 200) => http(null, 'booking/create',
    { user_id: users[i], showtime_id: show, seat_ids: seats }, expected);
  const report = {};
  const check = (name, observed, expected) => {
    report[name] = { observed, expected, pass: JSON.stringify(observed) === JSON.stringify(expected) };
  };
  const state = (db, show, seat) => {
    const ix = db.seats.findIndex(s => s.showtime_id === show && s.seat_id === seat);
    assert.ok(ix >= 0);
    return { order: db.seats[ix].booking_id, lock: users.indexOf(db.holds[ix]) };
  };

  assert.ok(await hold(0, 1, 1));
  check('otherUserCannotRelease', [await drop(1,1,1), await hold(1,1,1)], [false,false]);
  check('sameSeatDifferentShow', await hold(1,2,1), true);
  check('ownerReleaseAndReacquire', [await drop(0,1,1),await hold(1,1,1)], [true,true]);
  assert.ok(await hold(0,3,1));
  const original = await book(0,3,[1]);
  await book(1,3,[2,1],409);
  const both = await book(1,4,[1,2]);
  assert.ok(await hold(0,5,1));
  await a.stop();
  const first = audit();
  check('disconnectBeforeOrder', state(first,5,1), { order: null, lock: -1 });
  check('disconnectPending', state(first,3,1), { order: original.booking_id, lock: 0 });
  check('multiSeatAtomicRollback', [state(first,3,1).order === original.booking_id,
    state(first,3,2).order, first.bookings.filter(x => x.showtime_id === 3).length], [true,null,1]);
  check('twoFreeSeats', [1,2].map(s => state(first,4,s).order === both.booking_id), [true,true]);

  // Isolate payment outcomes so a later event cannot alter the baseline of another case.
  const fixtures = [];
  for (const [index, provider] of ['momo','vnpay'].entries()) {
    for (const [n, scenario] of ['repeat','lateDecline','lateSuccess','invalid'].entries()) {
      const show = 6 + index, seat = n + 1;
      assert.ok(await hold(1,show,seat));
      const {booking_id} = await book(1,show,[seat]);
      const payment = provider === 'momo'
        ? await http(null, 'momoPayment/create', { booking_id, requestType: 'captureWallet' })
        : await http(null, 'vnpayPayment/create-url', { booking_id, method: 'VNPAYQR' });
      const callback = gateway.callback(payment,booking_id,scenario !== 'lateSuccess');
      const invalid = scenario === 'invalid';
      const result = await http(null, invalid ? callback + '0' : callback);
      assert.equal(result.isValidSignature, !invalid);
      fixtures.push({ provider, scenario, show, seat, booking_id, payment, callback });
    }
  }
  function inspect(db, f) {
    const orders = db.bookings.filter(x => x.booking_id === f.booking_id);
    const payments = db[f.provider].filter(x => x.booking_id === f.booking_id);
    assert.equal(orders.length, 1);
    assert.equal(payments.length, 1);
    const seat = state(db,f.show,f.seat);
    return { booking: ['pending','confirmed','cancelled'][orders[0].status],
      payment: ['pending','success','failed'][payments[0].status],
      linked: seat.order === f.booking_id, held: seat.lock === 1 };
  }
  const before = audit();
  for (const f of fixtures) {
    const cancelled = f.scenario === 'lateSuccess', invalid = f.scenario === 'invalid';
    const expected = { booking: invalid ? 'pending' : cancelled ? 'cancelled' : 'confirmed',
      payment: invalid ? 'pending' : cancelled ? 'failed' : 'success',
      linked: !cancelled, held: !cancelled };
    check(f.provider + '_' + f.scenario + '_initial', inspect(before,f), expected);
    if (invalid) continue;
    const repeat = f.scenario === 'repeat';
    const reply = await http(null, repeat ? f.callback : gateway.callback(f.payment,f.booking_id,cancelled));
    assert.equal(reply.isValidSignature,true);
    assert.equal(reply.isSuccess, !cancelled, 'Reply must reflect the stored outcome');
  }
  const after = audit();
  for (const f of fixtures) {
    if (f.scenario === 'invalid') continue;
    check(f.provider + '_' + f.scenario, inspect(after,f), inspect(before,f));
    if (f.scenario === 'repeat') {
      const paid = snapshot => snapshot[f.provider].find(p => p.booking_id === f.booking_id).paid;
      assert.ok(paid(before));
      check(f.provider + '_repeatPreservesPaidTime', paid(after) === paid(before), true);
    }
    if (f.scenario === 'lateSuccess') {
      check(f.provider + '_reacquireAfterDecline', await hold(1,f.show,f.seat), true);
    }
  }
  return report;
}

// Pair an approval with a decline for each payment. Either may commit first.
export async function callbackRaces({ clients, change, http, gateway, users, audit }) {
  const fixtures = await Promise.all(clients.map(async (client, i) => {
    await client.start();
    const seat = i + 1;
    assert.ok((await change(i, 1, seat, 'Lock')).success);
    const { booking_id } = await http(null, 'booking/create',
      { user_id: users[i], showtime_id: 1, seat_ids: [seat] });
    const provider = i % 2 ? 'momo' : 'vnpay';
    const payment = provider === 'momo'
      ? await http(null, 'momoPayment/create', { booking_id, requestType: 'captureWallet' })
      : await http(null, 'vnpayPayment/create-url', { booking_id, method: 'VNPAYQR' });
    return { provider, booking_id, payment, seat, user: users[i] };
  }));
  const results = await Promise.all(fixtures.map(async ({payment, booking_id}, i) => {
    const approveFirst = i % 4 < 2;
    const responses = await Promise.all([approveFirst, !approveFirst].map(outcome =>
      http(null, gateway.callback(payment, booking_id, outcome))));
    assert.ok(responses.every(r => r.isValidSignature));
    assert.equal(responses[0].isSuccess, responses[1].isSuccess);
    return responses[0].isSuccess;
  }));
  const db = audit();
  const report = { momo: { confirmed: 0, cancelled: 0 }, vnpay: { confirmed: 0, cancelled: 0 } };
  fixtures.forEach(({provider, booking_id, seat, user}, i) => {
    const success = results[i];
    const booking = db.bookings.find(b => b.booking_id === booking_id);
    const payment = db[provider].find(p => p.booking_id === booking_id);
    const ix = db.seats.findIndex(s => s.showtime_id === 1 && s.seat_id === seat);
    assert.equal(booking.user_id, user);
    assert.equal(booking.status, success ? 1 : 2);
    assert.equal(payment.status, success ? 1 : 2);
    assert.equal(Boolean(payment.paid), success);
    assert.equal(db.seats[ix].booking_id, success ? booking_id : null);
    assert.equal(db.holds[ix], success ? user : null);
    report[provider][success ? 'confirmed' : 'cancelled']++;
  });
  return report;
}
