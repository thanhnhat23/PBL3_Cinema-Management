using CinemaAPI.data;
using CinemaAPI.Models;
using static CinemaAPI.Tests.TestInfrastructure.TestSeedData;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;

var connection = Environment.GetEnvironmentVariable("ConnectionStrings__CinemaDatabase")!;
var settings = new MySqlConnector.MySqlConnectionStringBuilder(connection);
if (settings.Server != "127.0.0.1" || settings.Port != 43316 || settings.Database != "cinema_bench")
    throw new Exception("Use the isolated benchmark instance.");
using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
    .UseMySql(connection, ServerVersion.AutoDetect(connection)).Options);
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
