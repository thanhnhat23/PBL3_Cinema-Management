using CinemaAPI.Models;
using CinemaAPI.Models.DTOs;
using CinemaAPI.Models.DTOs.Response;

namespace CinemaAPI.Services.Interfaces
{
    public interface IMovieService
    {
        Task<List<Movie>> GetAllMovies();
        Task<PagedResult<Movie>> GetPagedMoviesAsync(int page, int pageSize, int? genreId = null, string? search = null, double? minRating = null);
        Task<List<Movie>> GetMoviesByGenreAsync(int genreId, int limit);
        Task<List<Movie>> GetMoviesByStatusAsync(int status, int limit);
        Task<List<Movie>> GetPopularMoviesAsync(int limit);
        Task<Movie?> GetMovieById(int movie_id);
        Task<Movie> UpdateMovie(int movie_id, MovieUpdateRequest request);
        Task<List<ActorWithMovie>> GetActorWithMovieAsync(int id);
    }
}