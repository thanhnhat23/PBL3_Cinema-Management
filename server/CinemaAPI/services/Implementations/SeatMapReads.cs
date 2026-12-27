using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using CinemaAPI.Services.Interfaces;

namespace CinemaAPI.Services.Implementations;

// Only concurrent readers share a snapshot. Never cache a completed seat map.
public sealed class SeatMapReads(IOptions<JsonOptions> options)
{
    private readonly ConcurrentDictionary<int, Lazy<Task<byte[]?>>> _pending = new();

    public Task<byte[]?> GetAsync(int id, IShowTimeService service) =>
        _pending.GetOrAdd(id, key => new Lazy<Task<byte[]?>>(() => LoadAsync(key, service))).Value;

    private async Task<byte[]?> LoadAsync(int id, IShowTimeService service)
    {
        try
        {
            var map = await service.GetShowTimeById(id);
            return map == null ? null : JsonSerializer.SerializeToUtf8Bytes(map, options.Value.JsonSerializerOptions);
        }
        finally
        {
            _pending.TryRemove(id, out _);
        }
    }
}
