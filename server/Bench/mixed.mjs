import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpus } from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';

function hostTimes() {
  const cores = cpus();
  const idle = cores.reduce((sum, c) => sum + c.times.idle, 0);
  const total = cores.reduce((sum, c) => sum + Object.values(c.times).reduce((a,b) => a+b), 0);
  return { idle, total };
}

// Only the provider side is simulated. The API persists payments and validates callbacks.
export async function localGateway(env) {
  const orders = new Map();
  const server = createServer(async (req, res) => {
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const order = JSON.parse(body);
      assert.equal(order.amount, 100000);
      assert.equal(order.partnerCode, 'BENCH');
      orders.set(order.orderId, order);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ resultCode: 0, payUrl: url + '/checkout' }));
    } catch { res.writeHead(400).end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const momo = randomUUID(), vnpay = randomUUID();
  Object.assign(env, {
    Momo__MomoApiUrl: url, Momo__ReturnUrl: url, Momo__NotifyUrl: url,
    Momo__PartnerCode: 'BENCH', Momo__AccessKey: 'local', Momo__SecretKey: momo,
    Vnpay__vnp_Url: url, Vnpay__vnp_ReturnUrl: url, Vnpay__vnp_TmnCode: 'BENCH',
    Vnpay__vnp_HashSecret: vnpay
  });
  return {
    close: () => server.close(),
    callback(payment, id, success) {
      if (payment.orderId) {
        const { amount, orderId, orderInfo, requestId } = orders.get(payment.orderId);
        const fields = { accessKey: 'local', amount, extraData: '', message: success ? 'OK' : 'Declined',
          orderId, orderInfo, orderType: 'momo_wallet', partnerCode: 'BENCH', payType: 'qr',
          requestId, responseTime: Date.now(), resultCode: success ? 0 : 1006, transId: id };
        const raw = Object.entries(fields).map(([key, value]) => key + '=' + value).join('&');
        fields.signature = createHmac('sha256', momo).update(raw).digest('hex');
        delete fields.accessKey;
        return 'momoPayment/callback?' + new URLSearchParams(fields);
      }
      const query = new URLSearchParams({ vnp_Amount: '10000000', vnp_ResponseCode: success ? '00' : '24',
        vnp_TransactionNo: id, vnp_TxnRef: payment.txnRef });
      query.set('vnp_SecureHash', createHmac('sha512', vnpay).update(query.toString()).digest('hex'));
      return 'vnpayPayment/vnpay-return?' + query;
    }
  };
}

function summarize(values) {
  values.sort((a,b) => a-b);
  const p = q => +values[Math.ceil(values.length*q)-1].toFixed(2);
  return { n: values.length, p50ms: p(.5), p95ms: p(.95), p99ms: p(.99) };
}

// Per showtime, each stage is a subset of the previous stage.
const profiles = {
  browse: { attempts: 20, seats: 20, books: 10, pays: 8, approved: 6 },
  mixed:  { attempts: 70, seats: 60, books: 45, pays: 40, approved: 36 },
  surge:  { attempts: 100, seats: 80, books: 75, pays: 70, approved: 64 }
};

export async function mixedLoad({ users, signalR, base, gateway, metrics, audit, profile = 'mixed' }) {
  const { attempts, seats, books, pays, approved } = profiles[profile] ?? {};
  const samples = {}, winners = new Map(), losers = [], orders = [];
  let active = 0, peak = 0;
  let mapBytes = 0;
  const key = (show, seat) => show + '/' + seat;
  function record(label, start) {
    (samples[label] ??= []).push(performance.now() - start);
  }
  async function http(label, path, body, expectedStatus = 200) {
    const start = performance.now();
    const response = await fetch(base + '/api/v1/' + path, {
      signal: AbortSignal.timeout(60000),
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    const text = await response.text();
    if (label === 'map') mapBytes += Buffer.byteLength(text);
    assert.equal(response.status, expectedStatus, label + ' ' + text.slice(0, 180));
    if (!response.ok) return;
    const data = JSON.parse(text);
    if (label) record(label, start);
    return data;
  }
  const clientCount = profile === 'cases' ? 2 : profile === 'races' ? 40 : attempts * 10;
  const clients = users.slice(0, clientCount).map(() => {
    const hub = new signalR.HubConnectionBuilder().configureLogging(signalR.LogLevel.Warning)
      .withUrl(base + '/seatlockhub', { skipNegotiation: true, transport: signalR.HttpTransportType.WebSockets })
      .build();
    for (const event of ['SeatLocked', 'SeatUnlocked', 'CurrentLockedSeats']) hub.on(event, () => {});
    return hub;
  });
  async function groups(fn) {
    for (let i = 0; i < clients.length; i += 25)
      await Promise.all(clients.slice(i, i+25).map((hub,j) => fn(hub,i+j)));
  }
  async function change(i, show, seat, action) {
    const hub = clients[i], event = action + 'Result';
    const start = performance.now();
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(event + ' timeout')), 60000);
      hub.on(event, message => {
        clearTimeout(timer);
        hub.off(event);
        resolve(message);
      });
      hub.send(action + 'Seat', show, seat, users[i]).catch(reject);
    });
    record(action, start);
    assert.equal(result.showtimeId, show);
    assert.equal(result.seatId, seat);
    return result;
  }

  async function session(user, i) {
    const start = performance.now();
    peak = Math.max(peak, ++active);
    const show = i % 10 + 1;
    const map = await http('map', 'showtime/get/' + show);
    assert.equal(map.ShowTimeSeats.length, 100);
    assert.equal(map.showtime_id, show);
    if (i >= clients.length) return;
    const seat = Math.floor(i / 10) % seats + 1;
    const lock = await change(i, show, seat, 'Lock');
    const k = key(show, seat);
    if (!lock.success) {
      assert.ok(seat <= attempts - seats && lock.currentHolder);
      losers.push([k, lock.currentHolder]);
      return;
    }
    assert.ok(!winners.has(k));
    winners.set(k, user);
    if (seat > books) {
      assert.ok((await change(i, show, seat, 'Unlock')).success);
      return;
    }
    const booking = await http('booking', 'booking/create', {
      user_id: user, showtime_id: show, seat_ids: [seat]
    });
    assert.equal(booking.finalAmount, 100000);
    const id = booking.booking_id;
    const row = { id, user, seat, show };
    orders.push(row);
    if (seat > pays) return;
    const provider = seat % 2 ? 'momo' : 'vnpay';
    const success = seat <= approved;
    const payment = provider === 'momo'
      ? await http('momoCreate', 'momoPayment/create', { booking_id: id, requestType: 'captureWallet' })
      : await http('vnpayCreate', 'vnpayPayment/create-url', { booking_id: id, method: 'VNPAYQR' });
    assert.ok(payment.payment_id && (payment.payUrl || payment.paymentUrl));
    const result = await http(provider + 'Callback', gateway.callback(payment, id, success));
    assert.equal(result.isValidSignature, true);
    assert.equal(result.isSuccess, success);
    Object.assign(row, { provider, success, paymentId: payment.payment_id });
    record(success ? 'confirmedJourney' : 'declinedJourney', start);
  }

  try {
    if (profile === 'races') {
      const { callbackRaces } = await import('./cases.mjs');
      return await callbackRaces({ clients, change, http, gateway, users, audit });
    }
    if (profile === 'cases') {
      const { cases } = await import('./cases.mjs');
      return await cases({ clients, change, http, gateway, users, audit });
    }
    await groups(async (hub,i) => {
      await hub.start();
      await hub.invoke('JoinShowtimeGroup', i % 10 + 1);
    });
    await http(null, 'showtime/get/1');
    const before = metrics();
    const lag = monitorEventLoopDelay({ resolution: 10 });
    lag.enable();
    const host = hostTimes();
    const cpu = process.cpuUsage();
    const start = performance.now();
    const outcomes = await Promise.allSettled(users.map((user,i) =>
      session(user,i).finally(() => active--)));
    const elapsedMs = performance.now() - start;
    const client = process.cpuUsage(cpu);
    const end = hostTimes();
    lag.disable();
    const after = metrics();
    const errors = outcomes.filter(x => x.status === 'rejected');
    if (errors.length) {
      console.error('Failed sessions:', errors.length);
      throw errors[0].reason;
    }
    assert.equal(winners.size, seats * 10);
    assert.equal(losers.length, (attempts - seats) * 10);
    for (const [k, owner] of losers) assert.equal(owner, winners.get(k));
    const db = audit();
    assert.equal(orders.length, books * 10);
    assert.equal(db.bookings.length, books * 10);
    assert.equal(db.momo.length, pays * 5);
    assert.equal(db.vnpay.length, pays * 5);
    const held = new Map();
    for (const { id, user, seat, show, provider, paymentId, success } of orders) {
      const b = db.bookings.find(x => x.booking_id === id);
      assert.equal(b.user_id, user);
      assert.equal(b.showtime_id, show);
      assert.equal(b.finalAmount, 100000);
      assert.equal(b.status, !provider ? 0 : success ? 1 : 2);
      if (provider) {
        const p = db[provider].find(x => x.payment_id === paymentId);
        assert.equal(p.booking_id, id);
        assert.equal(p.amount, b.finalAmount);
        assert.equal(p.status, success ? 1 : 2);
      }
      if (!provider || success) held.set(key(show, seat), { id, user });
    }
    assert.equal(held.size, (books - pays + approved) * 10);
    assert.equal(db.seats.length, 1300);
    db.seats.forEach((seat,i) => {
      const expected = held.get(key(seat.showtime_id, seat.seat_id));
      assert.equal(seat.booking_id, expected?.id ?? null);
      assert.equal(seat.status, expected ? 1 : 0);
      assert.equal(db.holds[i], expected?.user ?? null);
    });
    const count = state => db.bookings.filter(x => x.status === state).length;
    return {
      sessions: users.length, peakInFlight: peak, elapsedMs: +elapsedMs.toFixed(2),
      diagnostics: {
        mapBytes, driverCpuSeconds: +((client.user + client.system) / 1e6).toFixed(2),
        driverMaxLagMs: +(lag.max / 1e6).toFixed(2),
        hostBusyPercent: +(100 * (1 - (end.idle - host.idle) / (end.total - host.total))).toFixed(1)
      },
      sessionsPerSecond: +(users.length * 1000 / elapsedMs).toFixed(2),
      holds: winners.size, conflicts: losers.length, released: samples.Unlock.length,
      confirmed: count(1), cancelled: count(2), pending: count(0),
      verifiedSeatLinks: held.size, redisLocks: db.holds.filter(Boolean).length,
      apiCpuSeconds: +((after.cpuMs - before.cpuMs)/1000).toFixed(2),
      apiPeakWorkingSetMiB: +(after.peakBytes / 1048576).toFixed(2),
      redisCommands: after.info.total_commands_processed - before.info.total_commands_processed,
      redisPeakMiB: +(after.info.used_memory_peak / 1048576).toFixed(2),
      redisEvictions: after.info.evicted_keys - before.info.evicted_keys,
      mysqlPeakConnections: after.sql.Max_used_connections,
      mysqlStatements: after.sql.Questions - before.sql.Questions,
      mysqlDeadlocks: after.sql.Innodb_deadlocks == null ? null : after.sql.Innodb_deadlocks - before.sql.Innodb_deadlocks,
      mysqlRowLockWaits: after.sql.Innodb_row_lock_waits - before.sql.Innodb_row_lock_waits,
      timings: Object.fromEntries(Object.entries(samples).map(([k,v]) => [k,summarize(v)]))
    };
  } finally {
    await groups(h => h.stop());
  }
}
