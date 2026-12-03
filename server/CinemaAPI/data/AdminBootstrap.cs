using System.Globalization;
using System.Net.Mail;
using CinemaAPI.Models;
using CinemaAPI.Models.DTOs;
using CinemaAPI.Services.Interfaces;
using Microsoft.EntityFrameworkCore;

namespace CinemaAPI.data;

internal static class AdminBootstrap
{
    public static async Task RunAsync(IServiceProvider services, IConfiguration configuration)
    {
        var settings = configuration.GetSection("AdminBootstrap");
        var userName = settings["UserName"]?.Trim();
        if (string.IsNullOrEmpty(userName))
            return;

        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger(nameof(AdminBootstrap));
        var email = settings["Email"]?.Trim();
        var password = settings["Password"];
        if (userName.Length > 50 || string.IsNullOrEmpty(email) || email.Length > 150
            || !MailAddress.TryCreate(email, out var address) || address.Address != email
            || string.IsNullOrWhiteSpace(password)
            || !DateOnly.TryParseExact(settings["BirthDate"], "yyyy-MM-dd",
                CultureInfo.InvariantCulture, DateTimeStyles.None, out var birthDate))
        {
            logger.LogWarning("Admin bootstrap settings are invalid.");
            return;
        }

        try
        {
            var db = services.GetRequiredService<AppDbContext>();
            if (await db.Users.AnyAsync(user => user.userName == userName || user.email == email))
            {
                logger.LogWarning("Admin bootstrap skipped because the username or email already exists.");
                return;
            }

            var auth = services.GetRequiredService<IAuthService>();
            var request = new RegisterRequest(userName, email, password, nameof(UserType.Admin),
                birthDate.ToDateTime(TimeOnly.MinValue));
            if (await auth.RegisterAsync(request, UserType.Admin))
                logger.LogInformation("Admin bootstrap created the account.");
        }
        catch (Exception ex)
        {
            logger.LogError("Admin bootstrap failed ({ExceptionType}).", ex.GetType().Name);
        }
    }
}
