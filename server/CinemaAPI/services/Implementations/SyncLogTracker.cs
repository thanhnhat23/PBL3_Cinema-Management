using System.Collections.Concurrent;

namespace CinemaAPI.Services.Implementations
{
    public class SyncLogItem
    {
        public long Id { get; set; }
        public string Timestamp { get; set; } = string.Empty;
        public string Level { get; set; } = "info";
        public string Message { get; set; } = string.Empty;
    }

    public class SyncLogsResponse
    {
        public string TaskKey { get; set; } = string.Empty;
        public long LastId { get; set; }
        public List<SyncLogItem> Logs { get; set; } = new();
    }

    public class SyncLogTracker
    {
        private const int MaxEntriesPerTask = 500;
        private long _sequence = 0;
        private readonly ConcurrentDictionary<string, List<SyncLogItem>> _store = new(StringComparer.OrdinalIgnoreCase);

        public void Append(string taskKey, string level, string message)
        {
            var list = _store.GetOrAdd(taskKey, _ => new List<SyncLogItem>());
            var item = new SyncLogItem
            {
                Id = Interlocked.Increment(ref _sequence),
                Timestamp = DateTime.Now.ToString("HH:mm:ss"),
                Level = level,
                Message = message,
            };

            lock (list)
            {
                list.Add(item);
                if (list.Count > MaxEntriesPerTask)
                {
                    list.RemoveRange(0, list.Count - MaxEntriesPerTask);
                }
            }
        }

        public SyncLogsResponse GetLogs(string taskKey, long afterId = 0)
        {
            if (!_store.TryGetValue(taskKey, out var list))
            {
                return new SyncLogsResponse
                {
                    TaskKey = taskKey,
                    LastId = afterId,
                    Logs = new List<SyncLogItem>(),
                };
            }

            lock (list)
            {
                var items = afterId > 0
                    ? list.Where(l => l.Id > afterId).ToList()
                    : list.ToList();
                var lastId = list.Count > 0 ? list[^1].Id : afterId;

                return new SyncLogsResponse
                {
                    TaskKey = taskKey,
                    LastId = lastId,
                    Logs = items,
                };
            }
        }
    }
}
