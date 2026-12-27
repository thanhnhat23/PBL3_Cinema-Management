using System.Collections.Concurrent;
using CinemaAPI.Models;
using CinemaAPI.Services.Interfaces;

namespace CinemaAPI.Services.Implementations;

// Only concurrent readers share a snapshot. Never cache a completed seat map.
public sealed class SeatMapReads
{
    private readonly ConcurrentDictionary<int, Lazy<Task<ShowTime?>>> _pending = new();

    public Task<ShowTime?> GetAsync(int id, IShowTimeService service) =>
        _pending.GetOrAdd(id, key => new Lazy<Task<ShowTime?>>(() => LoadAsync(key, service))).Value;

    private async Task<ShowTime?> LoadAsync(int id, IShowTimeService service)
    {
        try
        {
            return await service.GetShowTimeById(id);
        }
        finally
        {
            _pending.TryRemove(id, out _);
        }
    }
}
