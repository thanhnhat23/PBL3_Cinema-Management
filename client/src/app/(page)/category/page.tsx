"use client";

import { useEffect, useState } from "react";
import { _axios } from "@/lib/axios";
import { normalizePagedResponse } from "@/lib/pagination";
import { type Movie } from "@/stores/useMovieStore";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Pagination, Input } from "@heroui/react";
import { CardMovie } from "@/components/layout/cardMovie";
import CardMovieSkeleton from "@/components/skeletons/cardMovie";
import { BlurFade } from "@/components/ui/effects/blur-fade";
import { useGenreStore } from "@/stores/useGenreStore";
import { FiSearch } from "react-icons/fi";
import { useTranslation } from "react-i18next";

export default function CategoryPage() {
    const { t } = useTranslation();
    const [selectedTab, setSelectedTab] = useState<string>("all");
    const [page, setPage] = useState<number>(1);
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [debouncedSearch, setDebouncedSearch] = useState<string>("");
    const [minRating, setMinRating] = useState<string>("0");
    const [pagedMovies, setPagedMovies] = useState<Movie[]>([]);
    const [totalPages, setTotalPages] = useState<number>(1);
    const [isFetchingPaged, setIsFetchingPaged] = useState<boolean>(true);
    const pageSize = 16;

    const { genres, isFetchingGenres, fetchAllGenres } = useGenreStore();

    useEffect(() => {
        fetchAllGenres();
    }, [fetchAllGenres]);

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchQuery), 250);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    useEffect(() => {
        let cancelled = false;
        const loadMovies = async () => {
            try {
                setIsFetchingPaged(true);
                const res = await _axios.get('/v1/movie/get-paged', {
                    params: {
                        page,
                        pageSize,
                        genreId: selectedTab === "all" ? undefined : Number(selectedTab),
                        search: debouncedSearch || undefined,
                        minRating: Number(minRating) > 0 ? Number(minRating) : undefined,
                    },
                });
                if (!cancelled && res.data) {
                    const { items, totalPages } = normalizePagedResponse<Movie>(res.data);
                    setPagedMovies(items);
                    setTotalPages(totalPages);
                }
            } catch (error) {
                console.error("Error fetching paged movies:", error);
            } finally {
                if (!cancelled) setIsFetchingPaged(false);
            }
        };
        loadMovies();
        return () => { cancelled = true; };
    }, [page, selectedTab, debouncedSearch, minRating]);

    const isLoading = isFetchingGenres || isFetchingPaged;

    const genreMapping: Record<string, string> = {
        "Phim Hành Động": "action",
        "Phim Phiêu Lưu": "adventure",
        "Phim Hoạt Hình": "animation",
        "Phim Hài": "comedy",
        "Phim Hình Sự": "crime",
        "Phim Tài Liệu": "documentary",
        "Phim Chính Kịch": "drama",
        "Phim Gia Đình": "family",
        "Phim Giả Tượng": "fantasy",
        "Phim Lịch Sử": "history",
        "Phim Kinh Dị": "horror",
        "Phim Nhạc": "music",
        "Phim Bí Ẩn": "mystery",
        "Phim Lãng Mạn": "romance",
        "Phim Khoa Học Viễn Tưởng": "science_fiction",
        "Chương Trình Truyền Hình": "tv_movie",
        "Phim Gây Cấn": "thriller",
        "Phim Chiến Tranh": "war",
        "Phim Miền Tây": "western"
    };

    const getGenreTranslation = (genreName: string) => {
        const key = genreMapping[genreName];
        return key ? t(`genres.${key}`) : genreName;
    };

    return (
        <div className="min-h-screen bg-background pb-20">
            {/* Elegant Header Section */}
            <div className="w-full bg-sidebar py-16 mb-12 relative overflow-hidden">
                <div className="absolute inset-0 bg-linear-to-r from-orange-500/10 via-transparent to-amber-500/10" />
                <div className="relative z-10 max-w-7xl mx-auto px-4 md:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
                    <BlurFade delay={0.1}>
                        <div className="flex flex-col items-start gap-4">
                            <div className="inline-flex items-center gap-3 px-4 py-1.5 rounded-full bg-zinc-100 dark:bg-white/5 backdrop-blur-md border border-zinc-200 dark:border-white/10 text-[10px] font-black uppercase tracking-[0.3em] text-zinc-500 dark:text-white/60">
                                <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                {t('category.genre_discovery')}
                            </div>
                            <h1 className="text-5xl md:text-6xl font-black tracking-tighter text-zinc-900 dark:text-white uppercase drop-shadow-2xl">
                                {t('category.hero_title')} <span className="text-transparent bg-clip-text bg-linear-to-r from-orange-400 to-amber-600">{t('category.hero_subtitle')}</span>
                            </h1>
                            <p className="text-zinc-500 font-medium max-w-xl text-sm md:text-base leading-relaxed">
                                {t('category.hero_desc')}
                            </p>
                        </div>
                    </BlurFade>

                    <BlurFade delay={0.2}>
                        <div className="flex flex-col gap-6 w-full md:w-auto min-w-[320px]">
                            <div className="w-full md:w-md mt-4">
                                <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2 block">{t('category.search_label')}</span>
                                <Input
                                    placeholder={t('category.search_placeholder')}
                                    value={searchQuery}
                                    onValueChange={(val) => {
                                        setSearchQuery(val);
                                        setPage(1);
                                    }}
                                    startContent={<FiSearch className="text-zinc-400" />}
                                    classNames={{
                                        inputWrapper: "bg-zinc-100/10 dark:bg-zinc-900/40 border-2 border-zinc-200/20 dark:border-white/10 h-12 rounded-full backdrop-blur-xl focus-within:ring-2 focus-within:ring-amber-500/50 transition-all shadow-2xl px-4",
                                        input: "text-base font-medium text-white placeholder:text-zinc-500",
                                    }}
                                />
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="w-full">
                                    <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2 block">{t('category.filter_genre')}</span>
                                    <Select
                                        value={selectedTab}
                                        onValueChange={(value) => {
                                            setSelectedTab(value);
                                            setPage(1);
                                        }}
                                    >
                                        <SelectTrigger className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white font-bold h-14 rounded-2xl shadow-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-all">
                                            <SelectValue placeholder={t('category.select_genre_placeholder')} />
                                        </SelectTrigger>

                                        <SelectContent className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white rounded-2xl shadow-2xl">
                                            <SelectGroup>
                                                <SelectLabel className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 p-4 pb-2">{t('category.genre_list_label')}</SelectLabel>
                                                <SelectItem value="all" className="font-semibold cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:bg-zinc-100 dark:focus:bg-zinc-800">{t('category.all_movies')}</SelectItem>
                                                {genres.map((genre) => (
                                                    <SelectItem key={genre.genreId} value={String(genre.genreId)} className="font-semibold cursor-pointer hover:bg-zinc-100 dark:hover:bg-zinc-800 focus:bg-zinc-100 dark:focus:bg-zinc-800">
                                                        {getGenreTranslation(genre.genre)}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="w-full">
                                    <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2 block">{t('category.min_rating')}</span>
                                    <Select
                                        value={minRating}
                                        onValueChange={(value) => {
                                            setMinRating(value);
                                            setPage(1);
                                        }}
                                    >
                                        <SelectTrigger className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white font-bold h-14 rounded-2xl shadow-xl">
                                            <SelectValue placeholder={t('category.rating_placeholder')} />
                                        </SelectTrigger>

                                        <SelectContent className="bg-white dark:bg-zinc-900 border-zinc-200 dark:border-white/10 text-zinc-900 dark:text-white rounded-2xl shadow-2xl">
                                            <SelectGroup>
                                                <SelectLabel className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 p-4 pb-2">{t('category.select_rating_level')}</SelectLabel>
                                                {[0, 3, 5, 7, 8, 9].map((rating) => (
                                                    <SelectItem key={rating} value={String(rating)} className="font-semibold cursor-pointer">
                                                        {rating === 0 ? t('category.all_ratings') : `${rating}+ ${t('category.stars')}`}
                                                    </SelectItem>
                                                ))}
                                            </SelectGroup>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </div>
                    </BlurFade>
                </div>
            </div>

            <div className="max-w-7xl mx-auto px-4 md:px-8">
                <div className="flex flex-col items-center">
                    <div className="gap-6 md:gap-10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-4 w-full">
                        {isLoading ? (
                            Array.from({ length: 16 }).map((_, index) => (
                                <CardMovieSkeleton key={index} />
                            ))
                        ) : (
                            pagedMovies.map((movie, index) => (
                                <CardMovie key={movie.movie_id} movie={movie} index={index} />
                            ))
                        )}
                    </div>

                    {!isLoading && totalPages > 1 ? (
                        <div className="flex justify-center mt-20">
                            <Pagination
                                page={page}
                                total={totalPages}
                                onChange={setPage}
                                classNames={{
                                    wrapper: "gap-2",
                                    item: "bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-bold",
                                    cursor: "bg-amber-500 text-white font-black"
                                }}
                            />
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
}