'use client';

import { useEffect, useMemo, useState } from "react";
import {
    ChartNoAxesCombined,
    Wallet,
    ShoppingBag,
    Ticket,
    TrendingUp,
    RefreshCw,
    Film,
    MapPin,
    CreditCard,
} from "lucide-react";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip as RechartsTooltip,
    CartesianGrid,
    PieChart,
    Pie,
    Cell,
} from "recharts";
import { Button } from "@heroui/react";
import { useBookingStore, type Booking } from "@/stores/useBookingStore";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

type TimeRange = "all" | "7d" | "30d" | "year";

const PAID_STATUSES = new Set(["1", "paid", "completed", "confirmed", "success"]);
const PENDING_STATUSES = new Set(["0", "pending", "processing"]);
const CANCELLED_STATUSES = new Set(["2", "cancelled", "canceled", "expired"]);

function classifyStatus(status?: string | number | null): "paid" | "pending" | "cancelled" | "failed" {
    const normalized = String(status ?? "").trim().toLowerCase();
    if (PAID_STATUSES.has(normalized)) return "paid";
    if (PENDING_STATUSES.has(normalized)) return "pending";
    if (CANCELLED_STATUSES.has(normalized)) return "cancelled";
    return "failed";
}

function formatVnd(amount: number): string {
    return `${Math.round(amount).toLocaleString("vi-VN")} ₫`;
}

function formatShortVnd(amount: number): string {
    if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)}B`;
    if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`;
    if (amount >= 1_000) return `${Math.round(amount / 1_000)}K`;
    return String(Math.round(amount));
}

const STATUS_COLORS = {
    paid: "#10b981",
    pending: "#f59e0b",
    cancelled: "#71717a",
    failed: "#f43f5e",
} as const;

const STATUS_PILL_CLASS = {
    paid: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    pending: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    cancelled: "bg-zinc-500/15 text-zinc-500 border-zinc-500/30",
    failed: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
} as const;

export default function LayoutStatistics() {
    const { t, i18n } = useTranslation();
    const { bookings, isFetchingBookings, fetchAllBookings } = useBookingStore();
    const [range, setRange] = useState<TimeRange>("all");

    useEffect(() => {
        void fetchAllBookings();
    }, [fetchAllBookings]);

    const filteredBookings = useMemo(() => {
        if (range === "all") return bookings;
        const now = new Date();
        const cutoff = new Date(now);
        if (range === "7d") cutoff.setDate(now.getDate() - 7);
        else if (range === "30d") cutoff.setDate(now.getDate() - 30);
        else if (range === "year") cutoff.setMonth(0, 1);
        cutoff.setHours(0, 0, 0, 0);

        return bookings.filter((b) => {
            const d = new Date(b.createAt);
            return !Number.isNaN(d.getTime()) && d >= cutoff;
        });
    }, [bookings, range]);

    const metrics = useMemo(() => {
        const paidBookings: Booking[] = [];
        const statusCounts = { paid: 0, pending: 0, cancelled: 0, failed: 0 };
        const paymentMap = new Map<string, { method: string; count: number; revenue: number }>();

        let totalRevenue = 0;
        let totalDiscount = 0;
        let totalTickets = 0;

        for (const b of filteredBookings) {
            const st = classifyStatus(b.status);
            statusCounts[st]++;
            if (st === "paid") {
                paidBookings.push(b);
                const amt = Number(b.finalAmount ?? b.totalAmount ?? 0);
                totalRevenue += amt;
                totalDiscount += Number(b.discountAmount ?? 0);
                totalTickets += b.seats?.length || 1;

                const method = b.paymentMethod || "Direct";
                const prev = paymentMap.get(method) ?? { method, count: 0, revenue: 0 };
                paymentMap.set(method, {
                    method,
                    count: prev.count + 1,
                    revenue: prev.revenue + amt,
                });
            }
        }

        const totalOrders = filteredBookings.length;
        const paidCount = paidBookings.length;
        const avgOrder = paidCount > 0 ? totalRevenue / paidCount : 0;
        const conversionRate = totalOrders > 0 ? (paidCount / totalOrders) * 100 : 0;

        // Revenue trend grouped by day (7d/30d) or month (year/all)
        const groupByDay = range === "7d" || range === "30d";
        const trendMap = new Map<string, { label: string; sortKey: string; revenue: number; orders: number }>();
        for (const b of paidBookings) {
            const d = new Date(b.createAt);
            if (Number.isNaN(d.getTime())) continue;
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, "0");
            const day = String(d.getDate()).padStart(2, "0");
            const sortKey = groupByDay ? `${y}-${m}-${day}` : `${y}-${m}`;
            const label = groupByDay ? `${day}/${m}` : `${m}/${y}`;
            const prev = trendMap.get(sortKey) ?? { label, sortKey, revenue: 0, orders: 0 };
            trendMap.set(sortKey, {
                label,
                sortKey,
                revenue: prev.revenue + Number(b.finalAmount ?? b.totalAmount ?? 0),
                orders: prev.orders + 1,
            });
        }
        const revenueTrend = Array.from(trendMap.values()).sort((a, b) =>
            a.sortKey.localeCompare(b.sortKey)
        );

        // Top Movies by Revenue
        const movieMap = new Map<string, { title: string; revenue: number; tickets: number }>();
        const cinemaMap = new Map<string, { name: string; revenue: number; orders: number }>();
        for (const b of paidBookings) {
            const title = b.movieTitle || t("dashboard.statistics_tab.tables.unknown");
            const amt = Number(b.finalAmount ?? b.totalAmount ?? 0);
            const tks = b.seats?.length || 1;
            const prevM = movieMap.get(title) ?? { title, revenue: 0, tickets: 0 };
            movieMap.set(title, { title, revenue: prevM.revenue + amt, tickets: prevM.tickets + tks });

            const cinema = b.cinemaName || t("dashboard.statistics_tab.tables.unknown");
            const prevC = cinemaMap.get(cinema) ?? { name: cinema, revenue: 0, orders: 0 };
            cinemaMap.set(cinema, { name: cinema, revenue: prevC.revenue + amt, orders: prevC.orders + 1 });
        }

        const topMovies = Array.from(movieMap.values())
            .sort((a, b) => b.revenue - a.revenue)
            .slice(0, 6);

        const topCinemas = Array.from(cinemaMap.values())
            .sort((a, b) => b.revenue - a.revenue)
            .slice(0, 6);

        const paymentMethods = Array.from(paymentMap.values()).sort((a, b) => b.revenue - a.revenue);

        const statusPieData = (["paid", "pending", "cancelled", "failed"] as const)
            .map((key) => ({
                key,
                name: t(`dashboard.statistics_tab.status.${key}`),
                value: statusCounts[key],
                color: STATUS_COLORS[key],
            }))
            .filter((item) => item.value > 0);

        const recentTransactions = [...filteredBookings]
            .sort((a, b) => new Date(b.createAt).getTime() - new Date(a.createAt).getTime())
            .slice(0, 8);

        return {
            totalRevenue,
            totalDiscount,
            totalTickets,
            paidCount,
            totalOrders,
            avgOrder,
            conversionRate,
            revenueTrend,
            topMovies,
            topCinemas,
            paymentMethods,
            statusPieData,
            recentTransactions,
        };
    }, [filteredBookings, range, t]);

    const ranges: { key: TimeRange; label: string }[] = [
        { key: "7d", label: t("dashboard.statistics_tab.ranges.7d") },
        { key: "30d", label: t("dashboard.statistics_tab.ranges.30d") },
        { key: "year", label: t("dashboard.statistics_tab.ranges.year") },
        { key: "all", label: t("dashboard.statistics_tab.ranges.all") },
    ];

    const localeTag = i18n.language === "ja" ? "ja-JP" : i18n.language === "en" ? "en-US" : "vi-VN";

    return (
        <div className="flex flex-col gap-5">
            {/* --- Header & Time Range Controls --- */}
            <div className="rounded-sm border border-border bg-secondary/40 p-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-col gap-2">
                        <div className="inline-flex items-center gap-2 w-fit rounded-full bg-primary/10 border border-primary/20 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                            {t("common.management_system")}
                        </div>
                        <h1 className="text-2xl md:text-3xl font-black tracking-tight text-foreground flex items-center gap-2.5">
                            <ChartNoAxesCombined size={28} className="text-primary" />
                            {t("dashboard.statistics_tab.title")}
                        </h1>
                        <p className="text-sm text-muted-foreground max-w-xl">
                            {t("dashboard.statistics_tab.desc")}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center p-1 rounded-sm border border-border bg-card gap-1">
                            {ranges.map((item) => (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setRange(item.key)}
                                    className={cn(
                                        "px-3 py-1.5 rounded-sm text-xs font-bold transition-colors cursor-pointer",
                                        range === item.key
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                                    )}
                                >
                                    {item.label}
                                </button>
                            ))}
                        </div>

                        <Button
                            size="sm"
                            radius="sm"
                            variant="flat"
                            className="h-9 px-3 rounded-sm font-bold border border-border bg-card"
                            startContent={<RefreshCw size={14} className={cn(isFetchingBookings && "animate-spin")} />}
                            onPress={() => void fetchAllBookings()}
                        >
                            {t("dashboard.statistics_tab.refresh")}
                        </Button>
                    </div>
                </div>
            </div>

            {/* --- 4 KPI Summary Cards --- */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dashboard.statistics_tab.kpi.total_revenue")}
                        </span>
                        <div className="p-2 rounded-sm bg-primary/10 text-primary">
                            <Wallet size={16} />
                        </div>
                    </div>
                    <p className="text-2xl font-black tabular-nums text-foreground">
                        {formatVnd(metrics.totalRevenue)}
                    </p>
                    <p className="text-xs text-muted-foreground border-t border-border pt-2.5">
                        {t("dashboard.statistics_tab.kpi.total_revenue_sub")}
                    </p>
                </div>

                <div className="rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dashboard.statistics_tab.kpi.paid_orders")}
                        </span>
                        <div className="p-2 rounded-sm bg-emerald-500/10 text-emerald-500">
                            <ShoppingBag size={16} />
                        </div>
                    </div>
                    <div className="flex items-baseline gap-2">
                        <p className="text-2xl font-black tabular-nums text-foreground">
                            {metrics.paidCount.toLocaleString()}
                        </p>
                        <span className="text-xs font-bold text-muted-foreground">
                            / {metrics.totalOrders.toLocaleString()}
                        </span>
                    </div>
                    <p className="text-xs text-muted-foreground border-t border-border pt-2.5">
                        {t("dashboard.statistics_tab.kpi.conversion_rate")}:{" "}
                        <span className="font-bold text-emerald-500">{metrics.conversionRate.toFixed(1)}%</span>
                    </p>
                </div>

                <div className="rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dashboard.statistics_tab.kpi.tickets_sold")}
                        </span>
                        <div className="p-2 rounded-sm bg-blue-500/10 text-blue-500">
                            <Ticket size={16} />
                        </div>
                    </div>
                    <p className="text-2xl font-black tabular-nums text-foreground">
                        {metrics.totalTickets.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted-foreground border-t border-border pt-2.5">
                        {t("dashboard.statistics_tab.kpi.tickets_sold_sub")}
                    </p>
                </div>

                <div className="rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            {t("dashboard.statistics_tab.kpi.avg_order")}
                        </span>
                        <div className="p-2 rounded-sm bg-amber-500/10 text-amber-500">
                            <TrendingUp size={16} />
                        </div>
                    </div>
                    <p className="text-2xl font-black tabular-nums text-foreground">
                        {formatVnd(metrics.avgOrder)}
                    </p>
                    <p className="text-xs text-muted-foreground border-t border-border pt-2.5">
                        {t("dashboard.statistics_tab.kpi.total_discount")}:{" "}
                        <span className="font-bold text-foreground">{formatVnd(metrics.totalDiscount)}</span>
                    </p>
                </div>
            </div>

            {/* --- Charts Row --- */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Revenue Trend Bar Chart */}
                <div className="lg:col-span-8 rounded-sm border border-border bg-card p-5 flex flex-col gap-4">
                    <div>
                        <h2 className="text-base font-bold text-foreground">
                            {t("dashboard.statistics_tab.charts.revenue_trend")}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            {t("dashboard.statistics_tab.charts.revenue_trend_sub")}
                        </p>
                    </div>

                    {metrics.revenueTrend.length === 0 ? (
                        <div className="h-72 flex items-center justify-center text-sm text-muted-foreground">
                            {t("dashboard.statistics_tab.charts.no_data")}
                        </div>
                    ) : (
                        <div className="h-72 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={metrics.revenueTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                                    <XAxis
                                        dataKey="label"
                                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                                        axisLine={false}
                                        tickLine={false}
                                    />
                                    <YAxis
                                        tickFormatter={formatShortVnd}
                                        tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                                        axisLine={false}
                                        tickLine={false}
                                        width={48}
                                    />
                                    <RechartsTooltip
                                        cursor={{ fill: "var(--secondary)", opacity: 0.5 }}
                                        contentStyle={{
                                            backgroundColor: "var(--card)",
                                            border: "1px solid var(--border)",
                                            borderRadius: "4px",
                                            fontSize: "12px",
                                        }}
                                        formatter={(value: unknown) => [
                                            formatVnd(Number(value ?? 0)),
                                            t("dashboard.statistics_tab.charts.revenue_label"),
                                        ]}
                                    />
                                    <Bar dataKey="revenue" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={40} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>

                {/* Order Status Donut + Payment Methods */}
                <div className="lg:col-span-4 rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-4">
                    <div>
                        <h2 className="text-base font-bold text-foreground">
                            {t("dashboard.statistics_tab.charts.order_status")}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            {t("dashboard.statistics_tab.charts.order_status_sub")}
                        </p>
                    </div>

                    {metrics.statusPieData.length === 0 ? (
                        <div className="h-44 flex items-center justify-center text-sm text-muted-foreground">
                            {t("dashboard.statistics_tab.charts.no_data")}
                        </div>
                    ) : (
                        <div className="h-44 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <PieChart>
                                    <Pie
                                        data={metrics.statusPieData}
                                        dataKey="value"
                                        nameKey="name"
                                        innerRadius={45}
                                        outerRadius={70}
                                        paddingAngle={2}
                                    >
                                        {metrics.statusPieData.map((entry) => (
                                            <Cell key={entry.key} fill={entry.color} />
                                        ))}
                                    </Pie>
                                    <RechartsTooltip
                                        contentStyle={{
                                            backgroundColor: "var(--card)",
                                            border: "1px solid var(--border)",
                                            borderRadius: "4px",
                                            fontSize: "12px",
                                        }}
                                    />
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                        {metrics.statusPieData.map((entry) => (
                            <span
                                key={entry.key}
                                className={cn(
                                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border",
                                    STATUS_PILL_CLASS[entry.key]
                                )}
                            >
                                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: entry.color }} />
                                {entry.name}: {entry.value}
                            </span>
                        ))}
                    </div>

                    {metrics.paymentMethods.length > 0 && (
                        <div className="border-t border-border pt-3 space-y-2">
                            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <CreditCard size={13} />
                                {t("dashboard.statistics_tab.charts.payment_methods")}
                            </p>
                            {metrics.paymentMethods.map((pm) => (
                                <div key={pm.method} className="flex items-center justify-between text-xs">
                                    <span className="font-semibold text-foreground">{pm.method}</span>
                                    <span className="font-mono text-muted-foreground">
                                        {formatVnd(pm.revenue)} ({pm.count} {t("dashboard.statistics_tab.charts.orders_label")})
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* --- Top Movies & Top Cinemas --- */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-sm border border-border bg-card p-5 space-y-4">
                    <div className="flex items-center gap-2">
                        <div className="p-2 rounded-sm bg-primary/10 text-primary">
                            <Film size={16} />
                        </div>
                        <h2 className="text-base font-bold text-foreground">
                            {t("dashboard.statistics_tab.tables.top_movies")}
                        </h2>
                    </div>

                    {metrics.topMovies.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                            {t("dashboard.statistics_tab.charts.no_data")}
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {metrics.topMovies.map((movie, idx) => {
                                const share = metrics.totalRevenue > 0 ? (movie.revenue / metrics.totalRevenue) * 100 : 0;
                                return (
                                    <div key={movie.title} className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2 text-sm">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-foreground">
                                                    {idx + 1}
                                                </span>
                                                <span className="font-semibold text-foreground truncate">{movie.title}</span>
                                            </div>
                                            <div className="flex items-center gap-3 shrink-0 text-xs">
                                                <span className="text-muted-foreground">
                                                    {movie.tickets} {t("dashboard.statistics_tab.tables.tickets")}
                                                </span>
                                                <span className="font-bold font-mono text-foreground">
                                                    {formatVnd(movie.revenue)}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-primary"
                                                style={{ width: `${Math.max(4, Math.min(100, share))}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="rounded-sm border border-border bg-card p-5 space-y-4">
                    <div className="flex items-center gap-2">
                        <div className="p-2 rounded-sm bg-emerald-500/10 text-emerald-500">
                            <MapPin size={16} />
                        </div>
                        <h2 className="text-base font-bold text-foreground">
                            {t("dashboard.statistics_tab.tables.top_cinemas")}
                        </h2>
                    </div>

                    {metrics.topCinemas.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-6 text-center">
                            {t("dashboard.statistics_tab.charts.no_data")}
                        </p>
                    ) : (
                        <div className="space-y-3">
                            {metrics.topCinemas.map((cinema, idx) => {
                                const share = metrics.totalRevenue > 0 ? (cinema.revenue / metrics.totalRevenue) * 100 : 0;
                                return (
                                    <div key={cinema.name} className="space-y-1.5">
                                        <div className="flex items-center justify-between gap-2 text-sm">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-foreground">
                                                    {idx + 1}
                                                </span>
                                                <span className="font-semibold text-foreground truncate">{cinema.name}</span>
                                            </div>
                                            <div className="flex items-center gap-3 shrink-0 text-xs">
                                                <span className="text-muted-foreground">
                                                    {cinema.orders} {t("dashboard.statistics_tab.charts.orders_label")}
                                                </span>
                                                <span className="font-bold font-mono text-foreground">
                                                    {formatVnd(cinema.revenue)}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                                            <div
                                                className="h-full rounded-full bg-emerald-500"
                                                style={{ width: `${Math.max(4, Math.min(100, share))}%` }}
                                            />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {/* --- Recent Transactions Table --- */}
            <div className="rounded-sm border border-border bg-card overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                    <h2 className="text-base font-bold text-foreground">
                        {t("dashboard.statistics_tab.tables.recent_transactions")}
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-secondary text-muted-foreground">
                        {metrics.recentTransactions.length} / {metrics.totalOrders}
                    </span>
                </div>

                {metrics.recentTransactions.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                        {t("dashboard.statistics_tab.charts.no_data")}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-secondary/60 text-muted-foreground uppercase text-[10px] tracking-wider border-b border-border">
                                <tr>
                                    <th className="px-4 py-3 font-bold">#</th>
                                    <th className="px-4 py-3 font-bold">{t("dashboard.statistics_tab.tables.customer")}</th>
                                    <th className="px-4 py-3 font-bold">{t("dashboard.statistics_tab.tables.movie")}</th>
                                    <th className="px-4 py-3 font-bold">{t("dashboard.statistics_tab.tables.payment")}</th>
                                    <th className="px-4 py-3 font-bold">{t("dashboard.statistics_tab.tables.status")}</th>
                                    <th className="px-4 py-3 font-bold text-right">{t("dashboard.statistics_tab.tables.revenue")}</th>
                                    <th className="px-4 py-3 font-bold text-right">{t("dashboard.statistics_tab.tables.date")}</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                                {metrics.recentTransactions.map((tx) => {
                                    const st = classifyStatus(tx.status);
                                    return (
                                        <tr key={tx.booking_id} className="hover:bg-secondary/40 transition-colors">
                                            <td className="px-4 py-3 font-mono text-muted-foreground">#{tx.booking_id}</td>
                                            <td className="px-4 py-3 font-semibold text-foreground">
                                                {tx.userName || t("dashboard.statistics_tab.tables.unknown")}
                                            </td>
                                            <td className="px-4 py-3 text-foreground max-w-52 truncate">
                                                {tx.movieTitle || t("dashboard.statistics_tab.tables.unknown")}
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="inline-flex px-2 py-0.5 rounded-full bg-secondary text-foreground font-semibold text-[10px]">
                                                    {tx.paymentMethod || "Direct"}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className={cn(
                                                    "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold",
                                                    STATUS_PILL_CLASS[st]
                                                )}>
                                                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: STATUS_COLORS[st] }} />
                                                    {t(`dashboard.statistics_tab.status.${st}`)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-right font-mono font-bold text-foreground">
                                                {formatVnd(Number(tx.finalAmount ?? tx.totalAmount ?? 0))}
                                            </td>
                                            <td className="px-4 py-3 text-right text-muted-foreground whitespace-nowrap">
                                                {tx.createAt ? new Date(tx.createAt).toLocaleString(localeTag) : "-"}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
