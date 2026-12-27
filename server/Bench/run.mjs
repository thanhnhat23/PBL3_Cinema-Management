import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
import { localGateway, mixedLoad } from './mixed.mjs';

const signalR = createRequire(new URL('../../client/package.json', import.meta.url))('@microsoft/signalr');
const base = 'http://127.0.0.1:45319';
const profile = process.argv[2]?.startsWith('--') ? process.argv[2].slice(2) : undefined;
const mixed = profile !== undefined;
if (mixed && !['browse', 'mixed', 'surge', 'cases', 'races'].includes(profile))
  throw Error('Choose --browse, --mixed, --surge, --cases or --races.');
const tmp = mkdtempSync(join(tmpdir(), 'cinema-load-'));
const database = join(tmp, 'db');
const password = randomUUID();
const env = { ...process.env, ASPNETCORE_ENVIRONMENT: 'Benchmark', DOTNET_ENVIRONMENT: 'Benchmark',
  ConnectionStrings__CinemaDatabase: 'Server=127.0.0.1;Port=43316;Database=cinema_bench;Uid=root;Password=' + password,
  Redis__ConnectionString: '127.0.0.1:46379,password=' + password,
  Jwt__Key: randomUUID(), TmdbConfig__BaseUrl: 'http://127.0.0.1:1/',
  Logging__LogLevel__Default: 'Critical', Database__AutoMigrate: 'false' };
const dll = name => join(import.meta.dirname, '..', name, 'bin/Release/net10.0', name + '.dll');
const read = name => JSON.parse(readFileSync(join(tmp, name + '.json')));
const children = [];
const opts = { cwd: tmp, env, stdio: 'inherit', windowsHide: true };
function start(command, ...args) {
  const child = spawn(command, args, opts);
  children.push(child);
  return child;
}
async function wait(child, ready) {
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw Error('Server exited early');
    try { if (await ready()) return; } catch {}
    await delay(200);
  }
  throw Error('Startup timed out');
}
const runDb = (...args) => execFileSync('dotnet', [dll('Bench'), ...args], opts);
let gateway;
try {
  for (const port of [43316, 46379, 45319]) {
    await new Promise((resolve, reject) => {
      const server = createServer().on('error', reject);
      server.listen(port, '127.0.0.1', () => server.close(resolve));
    });
  }
  const mysql = ['--no-defaults', '--datadir=' + database];
  execFileSync('mysqld', [...mysql, '--initialize-insecure'], opts);
  writeFileSync(join(tmp, 'init.sql'), "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + password + "';\n");
  const sql = start('mysqld', ...mysql, '--port=43316', '--bind-address=127.0.0.1', '--mysqlx=OFF',
    '--init-file=' + join(tmp, 'init.sql'), '--console');
  await wait(sql, () => {
    execFileSync('mysql', ['--no-defaults', '-h127.0.0.1', '-P43316', '-uroot', '-e', 'SELECT 1'],
      { env: { ...env, MYSQL_PWD: password }, stdio: 'ignore' });
    return true;
  });
  const redis = start(process.env.REDIS_SERVER || 'redis-server', '--bind', '127.0.0.1',
    '--port', '46379', '--requirepass', password, '--loglevel', 'warning');
  runDb();
  assert.equal(redis.exitCode, null);
  if (mixed) gateway = await localGateway(env);
  const api = start('dotnet', dll('CinemaAPI'), '--urls', base);
  // Optional Windows sensitivity test. Limit only this child, leaving the driver and stores alone.
  if (process.env.BENCH_API_AFFINITY) {
    assert.equal(process.platform, 'win32');
    const mask = Number(process.env.BENCH_API_AFFINITY);
    assert.ok(Number.isSafeInteger(mask) && mask > 0);
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$ErrorActionPreference='Stop'; $p=Get-Process -Id ${api.pid}; $p.ProcessorAffinity=[IntPtr]${mask}; if ($p.ProcessorAffinity.ToInt64() -ne ${mask}) {throw 'Affinity mismatch'}`], opts);
  }
  await wait(api, async () => (await fetch(base + '/api/ping')).ok);
  if (mixed) {
    const report = await mixedLoad({ users: read('users'), signalR, base, gateway, profile,
      metrics() { runDb('metrics', String(api.pid)); return read('metrics'); },
      audit() { runDb('mixed'); return read('mixed'); }
    });
    console.log(JSON.stringify(report, null, 2));
    if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(report, null, 2) + '\n');
    if (profile === 'cases' && Object.values(report).some(test => !test.pass))
      throw Error('A control failed. See the expected and observed values above.');
  } else await benchmark(read('users'));
} finally {
  gateway?.close();
  if (children.length) {
    try {
      execFileSync('mysqladmin', ['--no-defaults', '-h127.0.0.1', '-P43316', '-uroot', 'shutdown'],
        { env: { ...env, MYSQL_PWD: password }, stdio: 'ignore' });
    } catch { console.warn('Check MySQL shutdown'); }
  }
  for (const child of children.reverse()) {
    if (child.exitCode === null && child.pid) {
      const closed = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await closed;
    }
  }
  await delay(3500);
  try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); }
  catch { console.warn('Temporary directory retained:', tmp); }
}

async function benchmark(users) {
  const report = {};
  const stats = samples => {
    const sorted = samples.toSorted((a,b) => a-b);
    const percentile = q => +sorted[Math.ceil(q * sorted.length) - 1].toFixed(2);
    return { count: samples.length, p50ms: percentile(.5), p95ms: percentile(.95), p99ms: percentile(.99) };
  };
  async function request(path, body) {
    const response = await fetch(base + '/api/v1/' + path, {
      signal: AbortSignal.timeout(60000),
      ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    });
    const text = await response.text();
    return { status: response.status, data: response.ok ? JSON.parse(text) : text };
  }
  async function map() {
    const { status, data } = await request('showtime/get/1');
    assert.equal(status, 200, String(data));
    assert.equal(data.ShowTimeSeats.length, 100);
  }
  for (const concurrency of [1, 50, 1000]) {
    const workers = Array.from({ length: concurrency });
    await Promise.all(workers.map(map));
    const samples = [];
    const start = performance.now();
    await Promise.all(workers.map(async () => {
      for (let i = 0; i < 1000 / concurrency; i++) {
        const t = performance.now();
        await map();
        samples.push(performance.now() - t);
      }
    }));
    const elapsed = performance.now() - start;
    report['GET'+concurrency] = { ...stats(samples), rps: Math.round(samples.length * 1000 / elapsed) };
    console.log('GET', concurrency, report['GET'+concurrency]);
  }

  const clients = users.map(() => {
    const hub = new signalR.HubConnectionBuilder().configureLogging(signalR.LogLevel.Warning).withUrl(base + '/seatlockhub', {
      skipNegotiation: true, transport: signalR.HttpTransportType.WebSockets
    }).build();
    hub.on('CurrentLockedSeats', () => {});
    hub.on('SeatLocked', () => {});
    return hub;
  });
  const all = fn => Promise.all(clients.map(fn));
  async function setup(fn) {
    for (let i = 0; i < clients.length; i += 25)
      await Promise.all(clients.slice(i, i+25).map((h,j) => fn(h, i+j)));
  }
  // Only one outstanding lock per connection. Measure through the LockResult event.
  async function lock(i, show, seat) {
    const hub = clients[i];
    const t = performance.now();
    const result = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Missing LockResult')), 30000);
      hub.on('LockResult', msg => {
        clearTimeout(timeout);
        hub.off('LockResult');
        resolve(msg);
      });
      hub.send('LockSeat', show, seat, users[i]).catch(reject);
    });
    const ms = performance.now() - t;
    assert.equal(result.showtimeId, show);
    assert.equal(result.seatId, seat);
    if (!result.success) assert.ok(users.includes(result.currentHolder), result.message);
    return { i, ms, ...result };
  }
  const orders = [];
  async function book(i, show, seat, scenario) {
    const t = performance.now();
    const {status, data} = await request('booking/create', {
      user_id: users[i], showtime_id: show, seat_ids: [seat]
    });
    const ms = performance.now() - t;
    if (status === 200) {
      assert.ok(data.booking_id);
      assert.equal(data.finalAmount, 100000);
    } else if (scenario !== 'direct') throw Error(String(data));
    orders.push({ scenario, show, seat, user: users[i], id: data.booking_id, status, ms });
  }
  try {
    for (let i = 0; i < clients.length; i += 50)
      await Promise.all(clients.slice(i, i+50).map(h => h.start()));
    console.log('connected', clients.length);
    await setup(h => h.invoke('JoinShowtimeGroup', 1));
    console.log("joined");
    await lock(0, 1, 100);
    await book(0, 1, 100, 'warmup');
    const race = [];
    for (let seat = 1; seat <= 20; seat++) {
      const batch = await all((_, i) => lock(i, 1, seat));
      const winners = batch.filter(x => x.success);
      assert.equal(winners.length, 1);
      const winner = winners[0].i;
      assert.ok(batch.every(x => x.success || x.currentHolder === users[winner]));
      console.log('round', seat, stats(batch.map(x => x.ms)));
      race.push(...batch);
      await book(winner, 1, seat, 'winner');
    }
    report.race = { ...stats(race.map(x => x.ms)), wins: race.filter(x => x.success).length };
    const flows = [], locks = [];
    console.log('race', report.race);
    await setup(h => h.invoke('LeaveShowtimeGroup', 1));
    const group = i => 2 + Math.floor(i / 100);
    await setup((h,i) => h.invoke('JoinShowtimeGroup', group(i)));

    await all(async (_, i) => {
      const start = performance.now();
      const show = group(i), seat = i % 100 + 1;
      const result = await lock(i, show, seat);
      assert.ok(result.success);
      locks.push(result.ms);
      await book(i, show, seat, 'distinct');
      flows.push(performance.now() - start);
    });
    console.log("flows",stats(flows));
    report.locks = stats(locks);
    report.flows = stats(flows);
    // Separate showtime to check the HTTP write path independently.
    await Promise.all(users.map((_, i) => book(i, 12, 1, 'direct')));
    await book(0, 13, 1, 'first');
    await book(1, 13, 1, 'direct');
    runDb('verify');
    const { bookings, seats } = read('audit');
    for (const scenario of ['winner', 'distinct', 'direct']) {
      const rows = orders.filter(o => o.scenario === scenario && (scenario !== 'direct' || o.show === 12));
      const pending = rows.filter(o => bookings.some(b => b.booking_id === o.id &&
        b.user_id === o.user && b.showtime_id === o.show));
      const linked = pending.filter(o => seats.some(s => s.booking_id === o.id &&
        s.seat_id === o.seat && s.showtime_id === o.show));
      report[scenario] = { ...stats(rows.map(o => o.ms)), ok: rows.filter(o => o.status === 200).length,
        pending: pending.length, linked: linked.length, http409: rows.filter(o => o.status === 409).length,
        http500: rows.filter(o => o.status === 500).length };
    }
    report.sequential = { pending: bookings.filter(b => b.showtime_id === 13).length,
      seats: seats.filter(s => s.showtime_id === 13).length };
    assert.equal(report.direct.http409, users.length - 1);
    assert.equal(report.direct.linked, 1);
    assert.equal(bookings.filter(b => b.showtime_id === 12).length, 1);
    assert.equal(report.sequential.pending, 1);
    assert.equal(orders.at(-1).status, 409);
    assert.equal(report.distinct.linked, users.length);
    assert.equal(report.winner.linked, report.race.wins);
    console.log(JSON.stringify(report, null, 2));
    if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n');
  } finally {
    await setup(h => h.stop());
  }
}
