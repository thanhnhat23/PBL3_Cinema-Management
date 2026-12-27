using CinemaAPI.data;
using CinemaAPI.Models;
using static CinemaAPI.Tests.TestInfrastructure.TestSeedData;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using StackExchange.Redis;
using System.Diagnostics;

var connection = Environment.GetEnvironmentVariable("ConnectionStrings__CinemaDatabase")!;
var settings = new MySqlConnector.MySqlConnectionStringBuilder(connection);
if (settings.Server != "127.0.0.1" || settings.Port != 43316 || settings.Database != "cinema_bench")
    throw new Exception("Use the isolated benchmark instance.");
using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
    .UseMySql(connection, ServerVersion.AutoDetect(connection)).Options);
if (args is ["metrics", var pid])
{
    using var process = Process.GetProcessById(int.Parse(pid));
    var options = ConfigurationOptions.Parse(Environment.GetEnvironmentVariable("Redis__ConnectionString")!);
    options.AllowAdmin = true; // INFO on the isolated benchmark process only.
    using var redis = await ConnectionMultiplexer.ConnectAsync(options);
    var info = (await redis.GetServer(redis.GetEndPoints().Single()).InfoAsync())
        .SelectMany(group => group).Where(kv => kv.Key is "total_commands_processed" or "used_memory" or "used_memory_peak" or "evicted_keys")
        .ToDictionary(kv => kv.Key, kv => long.Parse(kv.Value));
    await db.Database.OpenConnectionAsync();
    await using var cmd = db.Database.GetDbConnection().CreateCommand();
    cmd.CommandText = "SHOW GLOBAL STATUS WHERE Variable_name IN ('Questions','Threads_connected','Max_used_connections','Innodb_deadlocks','Innodb_row_lock_waits')";
    await using var reader = await cmd.ExecuteReaderAsync();
    var sql = new Dictionary<string,long>();
    while (await reader.ReadAsync()) sql[reader.GetString(0)] = long.Parse(reader.GetString(1));
    File.WriteAllText("metrics.json", JsonSerializer.Serialize(new {
        info, sql, cpuMs = process.TotalProcessorTime.TotalMilliseconds, peakBytes = process.PeakWorkingSet64
    }));
    return;
}
if (args is ["mixed"])
{
    var bookings = await db.Bookings.Select(b => new { b.booking_id, b.showtime_id, b.user_id, b.finalAmount, b.status }).ToListAsync();
    var seats = await db.ShowTimeSeats.Select(s => new { s.booking_id, s.showtime_id, s.seat_id, s.status }).ToListAsync();
    var momo = await db.MomoPayments.Select(p => new { p.booking_id, p.payment_id, p.amount, p.status, paid = p.paidAt }).ToListAsync();
    var vnpay = await db.VnpayPayments.Select(p => new { p.booking_id, p.payment_id, p.amount, p.status, paid = p.paid_at }).ToListAsync();
    using var redis = await ConnectionMultiplexer.ConnectAsync(Environment.GetEnvironmentVariable("Redis__ConnectionString")!);
    var keys = seats.Select(s => (RedisKey)$"seat_lock:{s.showtime_id}:{s.seat_id}").ToArray();
    var holds = (await redis.GetDatabase().StringGetAsync(keys)).Select(v => (string?)v).ToArray();
    File.WriteAllText("mixed.json", JsonSerializer.Serialize(new { bookings, seats, momo, vnpay, holds }));
    return;
}
if (args is ["verify"])
{
    var bookings = await db.Bookings.Where(b => b.status == BookingStatus.Pending)
        .Select(b => new { b.booking_id, b.showtime_id, b.user_id }).ToListAsync();
    var seats = await db.ShowTimeSeats.Where(s => s.booking_id != null && s.status == ShowTimeSeatStatus.Booked)
        .Select(s => new { s.booking_id, s.showtime_id, s.seat_id }).ToListAsync();
    File.WriteAllText("audit.json", JsonSerializer.Serialize(new { bookings, seats }));
    return;
}
if (!await db.Database.EnsureCreatedAsync()) throw new Exception("Require a fresh database.");
db.AddRange(CreateLocation(), CreateCinema(), CreateRoom(row: 10, column: 10), CreateMovie(), CreateSeatType());
var users = Enumerable.Range(1, 1000).Select(i => new User {
    userName = $"bench{i}", email = $"bench{i}@example.invalid", role = UserType.User,
    passwordHash = "disabled", birthDate = new DateTime(1995, 1, 1)
}).ToArray();
db.Users.AddRange(users);
foreach (var id in Enumerable.Range(1, 100))
    db.Seats.Add(new Seat { seat_id = id, seat_code = $"S{id}", type_id = 1, room_id = 1,
        row_index = (id-1)/10, column_index = (id-1)%10 });
foreach (var id in Enumerable.Range(1, 13))
{
    var show = CreateShowTime(id);
    show.startTime = show.startTime.AddHours(id * 3);
    show.endTime = show.endTime.AddHours(id * 3);
    db.Add(show);
    foreach (var seat in Enumerable.Range(1, 100))
        db.Add(new ShowTimeSeat { showtime_id = id, seat_id = seat, status = ShowTimeSeatStatus.Available });
}
await db.SaveChangesAsync();
File.WriteAllText("users.json", JsonSerializer.Serialize(users.Select(u => u.user_id)));
