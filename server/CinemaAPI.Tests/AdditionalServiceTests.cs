using System.Diagnostics;
using CinemaAPI.data;
using CinemaAPI.Hubs;
using CinemaAPI.Models;
using CinemaAPI.Models.DTOs;
using CinemaAPI.Services.Implementations;
using CinemaAPI.Tests.TestInfrastructure;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Moq;
using StackExchange.Redis;
using Xunit;
using LocationService = CinemaAPI.Services.Implementations.LocationService;

namespace CinemaAPI.Tests;

public class AdditionalServiceTests
{
    [Fact]
    public async Task SeatMapReads_SharesOnlyOverlappingRequestsForTheSameShow()
    {
        var options = new Microsoft.AspNetCore.Mvc.JsonOptions();
        options.JsonSerializerOptions.PropertyNamingPolicy = null;
        var reads = new SeatMapReads(Microsoft.Extensions.Options.Options.Create(options));
        var service = new Mock<CinemaAPI.Services.Interfaces.IShowTimeService>();
        var loading = new TaskCompletionSource<ShowTime?>(TaskCreationOptions.RunContinuationsAsynchronously);
        service.SetupSequence(s => s.GetShowTimeById(1))
            .Returns(loading.Task)
            .ThrowsAsync(new InvalidOperationException())
            .ReturnsAsync(TestSeedData.CreateShowTime());
        service.Setup(s => s.GetShowTimeById(3)).ReturnsAsync((ShowTime?)null);
        Assert.Null(await reads.GetAsync(3, service.Object));
        var first = reads.GetAsync(1, service.Object);
        var second = reads.GetAsync(1, service.Object);
        var other = TestSeedData.CreateShowTime(2);
        service.Setup(s => s.GetShowTimeById(2)).ReturnsAsync(other);
        Assert.Equal(System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(other, options.JsonSerializerOptions),
            await reads.GetAsync(2, service.Object));
        service.Verify(s => s.GetShowTimeById(1), Times.Once);
        loading.SetResult(TestSeedData.CreateShowTime());
        Assert.Same(await first, await second);
        await Assert.ThrowsAsync<InvalidOperationException>(() => reads.GetAsync(1, service.Object));
        Assert.NotSame(await first, await reads.GetAsync(1, service.Object));
    }

    [Fact]
    public async Task SeatMapAndBooking_UseSlotOverrideAndRoomFallback()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var db = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(db);
        var user = TestSeedData.CreateUser();
        var show = TestSeedData.CreateShowTime();
        show.slot_id = 1;
        db.AddRange(user, show, new ShowTimeSlot { slot_id = 1 },
            new ShowTimePrice { slot_id = 1, type_id = 2, base_price = 160000 });
        foreach (var id in new[] { 1, 2 })
        {
            db.Add(new Seat { seat_id = id, room_id = 1, type_id = id, column_index = id, seat_code = $"A{id}" });
            db.Add(new ShowTimeSeat { seat_id = id, showtime_id = 1 });
        }
        await db.SaveChangesAsync();
        var shows = new ShowTimeService(db);
        var map = await shows.GetShowTimeById(1);
        Assert.Equal(260000m, map!.ShowTimeSeats.Sum(s => s.Price));
        var order = await new BookingService(db, shows).CreateBookingWithSnacksAsync(new BookingCreateRequest
            { showtime_id = 1, user_id = user.user_id.ToString(), seat_ids = [1, 2] });
        Assert.Equal(260000m, order.finalAmount);
    }

    [Fact]
    public async Task BookingConflict_PreservesOriginalOrderAndRollsBackOtherSeats()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(context);
        var user = TestSeedData.CreateUser();
        context.AddRange(user, TestSeedData.CreateShowTime());
        foreach (var id in new[] { 1, 2 })
        {
            context.Add(new Seat { seat_id = id, room_id = 1, type_id = 1, column_index = id, seat_code = $"A{id}" });
            context.Add(new ShowTimeSeat { seat_id = id, showtime_id = 1, status = ShowTimeSeatStatus.Available });
        }
        await context.SaveChangesAsync();
        var service = new BookingService(context, new ShowTimeService(context));
        var request = new BookingCreateRequest { user_id = user.user_id.ToString(), showtime_id = 1, seat_ids = [2] };
        var first = await service.CreateBookingWithSnacksAsync(request);
        request.seat_ids = [1, 2];
        var response = await new CinemaAPI.Controllers.bookingController(service).CreateBooking(request);
        Assert.IsType<Microsoft.AspNetCore.Mvc.ConflictObjectResult>(response);
        await using var check = factory.CreateContext();
        Assert.Single(await check.Bookings.ToListAsync());
        var seats = await check.ShowTimeSeats.OrderBy(s => s.seat_id).ToArrayAsync();
        Assert.Null(seats[0].booking_id);
        Assert.Equal(ShowTimeSeatStatus.Available, seats[0].status);
        Assert.Equal(first.booking_id, seats[1].booking_id);
    }

    [Fact]
    public async Task AdminService_GetTotalsAndAggregations_Works()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();

        TestSeedData.SeedBaseCatalog(context);
        context.Movies.Add(TestSeedData.CreateMovie(2, "Movie B", MovieStatus.Upcoming, new DateTime(DateTime.UtcNow.Year, 2, 10), DateTime.UtcNow.AddDays(30)));
        context.Genres.Add(TestSeedData.CreateGenre(2, "Drama"));
        context.MovieGenres.Add(TestSeedData.CreateMovieGenre(2, 2));
        context.Users.AddRange(
            TestSeedData.CreateUser(userName: "admin1", email: "admin1@example.com", role: UserType.Admin),
            TestSeedData.CreateUser(userName: "staff1", email: "staff1@example.com", role: UserType.Staff));
        await context.SaveChangesAsync();

        var mongoContext = MongoDbContextFactory.CreateWithReviewCount(7);
        var service = new AdminService(context, mongoContext);

        Assert.Equal(2, await service.GetTotalMoviesAsync());
        Assert.Equal(1, await service.GetTotalActorsAsync());
        Assert.Equal(2, await service.GetTotalGenresAsync());
        Assert.Equal(7, await service.GetTotalReviewsAsync());

        var statuses = await service.GetTotalMoviesByStatusAsync();
        Assert.Contains(statuses, item => item.status == "released" && item.total == 1);
        Assert.Contains(statuses, item => item.status == "upcoming" && item.total == 1);
        Assert.Contains(statuses, item => item.status == "ended" && item.total == 0);

        var monthCounts = await service.GetTotalMoviesByMonthAsync();
        Assert.Equal(12, monthCounts.Count);
        Assert.Equal(1, monthCounts.First(item => item.month == 2).total);

        var genres = await service.GetTotalMoviesByGenreAsync();
        Assert.Contains(genres, item => item.genre == "Action" && item.movie == 1);
        Assert.Contains(genres, item => item.genre == "Drama" && item.movie == 1);

        var admins = await service.GetAdminsAsync();
        Assert.Single(admins);
        Assert.Equal(UserType.Admin, admins[0].role);
    }

    [Fact]
    public async Task CouponService_GenerateUniqueCode_ReturnsNonExistingCode()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();

        context.Coupons.Add(new Coupon
        {
            coupon_id = 1,
            code = "ABCDEFGH",
            type = DiscountType.Percentage,
            description = "desc",
            discountValue = 10,
            maxDiscountAmount = 100,
            minOrderValue = 50,
            startDate = DateTime.UtcNow,
            endDate = DateTime.UtcNow.AddDays(10),
            isHoliday = false,
        });
        await context.SaveChangesAsync();

        var service = new CouponService(context);
        var code = await service.GenerateUniqueCouponCodeAsync();

        Assert.Equal(8, code.Length);
        Assert.NotEqual("ABCDEFGH", code);
    }

    [Fact]
    public async Task InventoryService_AddUpdateDelete_Works()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(context);

        var service = new InventoryService(context);

        await service.AddInventory(TestSeedData.CreateInventory(1, 1));
        var item = await service.GetInventoryById(1, 1);
        Assert.NotNull(item);

        await service.UpdateInventory(1, 1, new InventoryUpdateRequest
        {
            quantity = 30,
        });

        var updated = await service.GetInventoryById(1, 1);
        Assert.Equal(30, updated!.quantity);
    }

    [Fact]
    public async Task ComboDetailService_AddUpdateDelete_Works()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(context);

        var service = new ComboDetailService(context);

        await service.AddComboDetail(TestSeedData.CreateComboDetail(1, 1));
        var item = await service.GetComboDetail(1, 1);
        Assert.NotNull(item);

        await service.UpdateComboDetail(1, 1, new ComboDetailUpdateRequest
        {
            quantity = 5,
        });

        var updated = await service.GetComboDetail(1, 1);
        Assert.Equal(5, updated!.quantity);

        await service.HardDeleteComboDetail(1, 1);
        var deleted = await service.GetComboDetail(1, 1);
        Assert.Null(deleted);
    }

    [Fact]
    public async Task BookingService_CreateBookingWithCombo_AppliesDiscountAndDeductsCinemaInventory()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(context);

        var user = TestSeedData.CreateUser();
        var showtime = TestSeedData.CreateShowTime(id: 1, movieId: 1, roomId: 1);
        var comboSnack = TestSeedData.CreateSnack(id: 2, name: "Combo 1", type: SnackType.Combo);

        context.Users.Add(user);
        context.ShowTimes.Add(showtime);
        context.Snacks.Add(comboSnack);
        context.ComboDetails.Add(TestSeedData.CreateComboDetail(2, 1));
        context.Inventories.AddRange(
            TestSeedData.CreateInventory(snackId: 1, cinemaId: 1),
            TestSeedData.CreateInventory(snackId: 2, cinemaId: 1));
        await context.SaveChangesAsync();

        var service = new BookingService(context, new ShowTimeService(context));

        var booking = await service.CreateBookingWithSnacksAsync(new BookingCreateRequest
        {
            user_id = user.user_id.ToString(),
            showtime_id = showtime.showtime_id,
            snacks = new List<BookingSnackRequest>
            {
                new() { snack_id = 2, quantity = 2 },
            },
        });

        Assert.Equal(200000m, booking.totalAmount);
        Assert.Equal(20000m, booking.discountAmount);
        Assert.Equal(180000m, booking.finalAmount);

        var popcornInventory = await context.Inventories.FirstAsync(item => item.snack_id == 1 && item.cinema_id == 1);
        Assert.Equal(11, popcornInventory.quantity);
    }

    [Fact]
    public async Task VnpayPaymentService_CreatePaymentUrl_WithMissingBooking_Throws()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        var service = CreateVnpayPaymentService(context);
        var request = new VnpayPaymentCreateRequest { booking_id = 999, method = VnpayPaymentType.VNPAYQR };

        var exception = await Assert.ThrowsAsync<Exception>(() => service.CreatePaymentUrlAsync(request, "127.0.0.1"));

        Assert.Equal("Booking 999 not found.", exception.Message);
        Assert.False(await context.VnpayPayments.AnyAsync());
    }

    [Fact]
    public async Task VnpayPaymentService_CreatePaymentUrl_PersistsPendingPayment()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBookingData(context);

        var service = CreateVnpayPaymentService(context);

        var result = await service.CreatePaymentUrlAsync(new VnpayPaymentCreateRequest
        {
            booking_id = 1,
            method = VnpayPaymentType.VNBANK,
        }, "127.0.0.1");

        var payment = await service.GetPaymentByIdAsync(result.payment_id);
        Assert.NotNull(payment);
        Assert.Equal(1, payment.booking_id);
        Assert.Equal(180000m, payment.amount);
        Assert.Equal(VnpayPaymentType.VNBANK, payment.method);
        Assert.Equal(VnpayPaymentStatus.Pending, payment.status);
        Assert.Equal(result.txnRef, payment.vnp_TxnRef);
        Assert.Equal(TimeSpan.FromMinutes(5), payment.vnp_ExpireDate - payment.vnp_CreateDate);
        Assert.Contains($"vnp_TxnRef={result.txnRef}", result.paymentUrl);
        Assert.Contains("vnp_BankCode=VNBANK", result.paymentUrl);
    }

    private static VnpayPaymentService CreateVnpayPaymentService(AppDbContext context) => new(
        context,
        Options.Create(new VnpayConfig
        {
            vnp_TmnCode = "TEST",
            vnp_HashSecret = "test-secret",
            vnp_Url = "https://example.test/pay",
            vnp_ReturnUrl = "https://example.test/return",
        }),
        Mock.Of<IConnectionMultiplexer>(),
        Mock.Of<IHubContext<SeatLockHub>>());

    [Fact]
    public async Task LocationService_AddUpdateDelete_Works()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();

        var service = new LocationService(context);

        await service.AddLocation(TestSeedData.CreateLocation(1, "Hue"));
        var location = await service.GetLocationById(1);
        Assert.NotNull(location);
        Assert.Equal("Hue", location.city);

        await service.UpdateLocation(1, new Location
        {
            city = "Da Nang"
        });

        var updated = await service.GetLocationById(1);
        Assert.NotNull(updated);
        Assert.Equal("Da Nang", updated.city);

        await service.HardDeleteLocation(1);
        var deleted = await service.GetLocationById(1);
        Assert.Null(deleted);
    }

    [Fact]
    public async Task MovieService_GetMoviesByStatus_ReturnsExpectedItems()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(context);
        context.Movies.Add(TestSeedData.CreateMovie(2, "Upcoming Movie", MovieStatus.Upcoming));
        await context.SaveChangesAsync();

        var service = new MovieService(context);
        var releasedMovies = await service.GetMoviesByStatusAsync((int)MovieStatus.Released, 10);
        var upcomingMovies = await service.GetMoviesByStatusAsync((int)MovieStatus.Upcoming, 10);

        Assert.Single(releasedMovies);
        Assert.Single(upcomingMovies);
        Assert.Equal("Upcoming Movie", upcomingMovies[0].title);
    }

    [Fact]
    public async Task RoomService_AddRoom_PerformanceSanity()
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var context = factory.CreateContext();
        TestSeedData.SeedBaseCatalog(context);

        var service = new RoomService(context);

        var stopwatch = Stopwatch.StartNew();
        await service.AddRoom(new Room
        {
            cinema_id = 1,
            nameRoom = "Perf Room",
            roomLayoutType = RoomLayoutType.Standard,
            price = 100000,
            row = 20,
            column = 20,
        });
        stopwatch.Stop();

        var seats = await context.Seats.CountAsync();
        Assert.Equal(400, seats);
        Assert.True(stopwatch.ElapsedMilliseconds < 5000, $"AddRoom took {stopwatch.ElapsedMilliseconds}ms");
    }
}
