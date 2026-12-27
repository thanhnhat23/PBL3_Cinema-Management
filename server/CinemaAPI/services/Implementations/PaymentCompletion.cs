using CinemaAPI.data;
using CinemaAPI.Hubs;
using CinemaAPI.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;

namespace CinemaAPI.Services.Implementations;

internal static class PaymentCompletion
{
    // Competing callbacks, including two providers for the same order, share one SQL gate.
    public static async Task ApplyAsync(AppDbContext db, int bookingId, object payment,
        bool approved, Action recordPayment, IConnectionMultiplexer redis, IHubContext<SeatLockHub> hub)
    {
        var released = new List<(int Show, int Seat, Guid User)>();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var changed = await db.Bookings
                .Where(b => b.booking_id == bookingId && b.status == BookingStatus.Pending)
                .ExecuteUpdateAsync(u => u.SetProperty(b => b.status,
                    approved ? BookingStatus.Confirmed : BookingStatus.Cancelled));
            if (changed == 0)
            {
                await transaction.RollbackAsync();
                // Another request may have committed after our initial payment lookup.
                await db.Entry(payment).ReloadAsync();
                return;
            }

            recordPayment();
            if (!approved)
            {
                var seats = db.ShowTimeSeats.Where(s => s.booking_id == bookingId);
                var rows = await seats.Select(s => new { s.showtime_id, s.seat_id, s.Booking!.user_id }).ToListAsync();
                released.AddRange(rows.Select(s => (s.showtime_id, s.seat_id, s.user_id)));
                await seats.ExecuteUpdateAsync(u => u
                    .SetProperty(s => s.booking_id, (int?)null)
                    .SetProperty(s => s.status, ShowTimeSeatStatus.Available));
            }
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
        }

        // Never publish a rolled-back release or delete another user's newer hold.
        foreach (var (show, seat, user) in released)
        {
            try
            {
                var removed = await redis.GetDatabase().ScriptEvaluateAsync(SeatLockHub.LuaUnlockScript,
                    new RedisKey[] { $"seat_lock:{show}:{seat}" }, new RedisValue[] { user.ToString() });
                if ((int)removed == 1)
                    await hub.Clients.Group(show.ToString()).SendAsync("SeatUnlocked", new { showtimeId = show, seatId = seat });
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"Seat release notification failed for booking {bookingId}: {ex.Message}");
            }
        }
    }
}
