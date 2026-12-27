namespace CinemaAPI.Services.Interfaces
{
    public interface ITmdbService
    {
        Task SyncMovieAsync(string endpointType, CancellationToken ct = default);
        Task SyncReviewsAsync(CancellationToken ct = default);
        Task ISyncGenresAsync();
        Task SyncGenresAsync(int movieId, List<int> genreIds);
        Task SyncActorsAsync(int movieId, string tmdbMovieId);
        Task UpdateMovieStatusesAsync(CancellationToken ct = default);
    }
}