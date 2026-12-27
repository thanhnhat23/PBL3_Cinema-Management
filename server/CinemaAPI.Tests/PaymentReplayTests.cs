using System.Security.Cryptography;
using System.Text;
using CinemaAPI.Hubs;
using CinemaAPI.Models;
using CinemaAPI.Services.Implementations;
using CinemaAPI.Tests.TestInfrastructure;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Moq;
using StackExchange.Redis;
using Xunit;

namespace CinemaAPI.Tests;

public class PaymentReplayTests
{
    private const string Secret = "test-only";
    private static readonly byte[] Key = Encoding.UTF8.GetBytes(Secret);

    [Theory]
    [InlineData("momo", true, true)]
    [InlineData("momo", true, false)]
    [InlineData("momo", false, true)]
    [InlineData("vnpay", true, true)]
    [InlineData("vnpay", true, false)]
    [InlineData("vnpay", false, true)]
    public async Task FirstResultSurvivesReplay(string provider, bool first, bool replay)
    {
        using var factory = new SqliteTestDbContextFactory();
        await using var seed = factory.CreateContext();
        TestSeedData.SeedBookingData(seed);
        if (provider == "momo")
            seed.Add(new MomoPayment { booking_id = 1, orderId = "order", requestId = "request", requestType = "captureWallet", amount = 180000 });
        else
            seed.Add(new VnpayPayment { booking_id = 1, vnp_TxnRef = "order", amount = 180000 });
        await seed.SaveChangesAsync();

        async Task<(bool Success, DateTime? Paid)> Notify(bool approved)
        {
            await using var db = factory.CreateContext();
            var redis = Mock.Of<IConnectionMultiplexer>();
            var hub = Mock.Of<IHubContext<SeatLockHub>>();
            if (provider == "momo")
            {
                var config = Options.Create(new MomoConfig { PartnerCode = "shop", AccessKey = "local", SecretKey = Secret });
                using var http = new HttpClient();
                var service = new MomoPaymentService(db, config, http, redis, hub);
                var code = approved ? "0" : "1006";
                var raw = $"accessKey=local&amount=180000&extraData=&message=&orderId=order&orderInfo=&orderType=&partnerCode=shop&payType=&requestId=request&responseTime=&resultCode={code}&transId=10";
                var response = await service.HandleMomoCallbackAsync(new Dictionary<string,string> {
                    ["orderId"] = "order", ["requestId"] = "request", ["amount"] = "180000",
                    ["transId"] = "10", ["resultCode"] = code,
                    ["signature"] = Convert.ToHexString(HMACSHA256.HashData(Key, Encoding.UTF8.GetBytes(raw)))
                });
                Assert.True(response.isValidSignature);
                return (response.isSuccess, (await db.MomoPayments.AsNoTracking().SingleAsync()).paidAt);
            }
            else
            {
                var config = Options.Create(new VnpayConfig { vnp_HashSecret = Secret });
                var service = new VnpayPaymentService(db, config, redis, hub);
                var code = approved ? "00" : "24";
                var raw = $"vnp_Amount=18000000&vnp_ResponseCode={code}&vnp_TxnRef=order";
                var response = await service.HandleVnpayCallbackAsync(new Dictionary<string,string> {
                    ["vnp_Amount"] = "18000000", ["vnp_ResponseCode"] = code, ["vnp_TxnRef"] = "order",
                    ["vnp_SecureHash"] = Convert.ToHexString(HMACSHA512.HashData(Key, Encoding.UTF8.GetBytes(raw)))
                });
                Assert.True(response.isValidSignature);
                return (response.isSuccess, (await db.VnpayPayments.AsNoTracking().SingleAsync()).paid_at);
            }
        }

        var original = await Notify(first);
        Assert.Equal(first, original.Success);
        Assert.Equal(first, original.Paid.HasValue);
        Assert.Equal(original, await Notify(replay));
        var booking = await seed.Bookings.AsNoTracking().SingleAsync();
        Assert.Equal(first ? BookingStatus.Confirmed : BookingStatus.Cancelled, booking.status);
    }
}
