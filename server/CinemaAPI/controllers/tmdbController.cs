using CinemaAPI.Models;
using CinemaAPI.Models.DTOs;
using CinemaAPI.Services.Implementations;
using CinemaAPI.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;

namespace CinemaAPI.Controllers
{
    [ApiController]
    [Route("api/v1/[controller]")]
    public class tmdbController : ControllerBase
    {
        private readonly ITmdbService _tmdbService;
        private readonly SyncLogTracker _syncLogTracker;

        public tmdbController(ITmdbService tmdbService, SyncLogTracker syncLogTracker)
        {
            _tmdbService = tmdbService;
            _syncLogTracker = syncLogTracker;
        }

        [HttpGet("sync-logs/{taskKey}")]
        public IActionResult GetSyncLogs([FromRoute] string taskKey, [FromQuery] long afterId = 0)
        {
            return Ok(_syncLogTracker.GetLogs(taskKey, afterId));
        }

        [HttpPost("sync-genres")]
        public async Task<IActionResult> SeedGenres()
        {
            try
            {
                await _tmdbService.ISyncGenresAsync();
                return Ok("Genres synchronized successfully.");
            }
            catch (Exception ex)
            {
                return StatusCode(500, $"An error occurred in tmdbController.SyncGenres: {ex.Message}");
            }
        }

        [HttpPost("sync-movies/{type}")]
        public async Task<IActionResult> SyncMovie([FromRoute] string type, CancellationToken ct)
        {
            if (type != "nowplaying" && type != "upcoming" && type != "popular")
            {
                return BadRequest("Invalid type. Allowed values are 'nowplaying', 'upcoming', or 'popular'.");
            }

            try
            {
                await _tmdbService.SyncMovieAsync(type, ct);
                return Ok($"Movies ({type}) synchronized successfully.");
            }
            catch (OperationCanceledException)
            {
                _syncLogTracker.Append(type, "warn", $"Server received cancellation for '{type}' sync.");
                return StatusCode(499, $"Sync '{type}' was cancelled.");
            }
            catch (Exception ex)
            {
                _syncLogTracker.Append(type, "error", $"Fatal error: {ex.Message}");
                return StatusCode(500, $"An error occurred in tmdbController.SyncMovie: {ex.Message}");
            }
        }

        [HttpPost("sync-reviews")]
        public async Task<IActionResult> SyncReviews(CancellationToken ct)
        {
            try
            {
                await _tmdbService.SyncReviewsAsync(ct);
                return Ok("Reviews synchronized successfully.");
            }
            catch (OperationCanceledException)
            {
                _syncLogTracker.Append("review", "warn", "Server received cancellation for review sync.");
                return StatusCode(499, "Review sync was cancelled.");
            }
            catch (Exception ex)
            {
                _syncLogTracker.Append("review", "error", $"Fatal error: {ex.Message}");
                return StatusCode(500, $"An error occurred in tmdbController.SyncReviews: {ex.Message}");
            }
        }

        [HttpPost("sync-update-status")]
        public async Task<IActionResult> SyncUpdateStatus(CancellationToken ct)
        {
            try
            {
                await _tmdbService.UpdateMovieStatusesAsync(ct);
                return Ok("Movie statuses updated successfully.");
            }
            catch (OperationCanceledException)
            {
                _syncLogTracker.Append("status", "warn", "Server received cancellation for status sync.");
                return StatusCode(499, "Status sync was cancelled.");
            }
            catch (Exception ex)
            {
                _syncLogTracker.Append("status", "error", $"Fatal error: {ex.Message}");
                return StatusCode(500, $"An error occurred in tmdbController.SyncUpdateStatus: {ex.Message}");
            }
        }
    }
}