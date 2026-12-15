'use client';

import {
    CloudSync,
    Play,
    Square,
    Settings,
    MessageCircle,
    Flame,
    TrendingUp,
    Film,
    Loader2,
    Terminal,
    Trash2,
    Copy,
    Check,
    DatabaseZap,
    Clock,
} from "lucide-react";
import {
    useSyncDateStore,
    type SyncTaskKey,
    type SyncRunStatus,
} from "@/stores/useSyncDataStore";
import { useState, useMemo, useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Progress, Button, Tooltip } from "@heroui/react";
import { useTranslation } from "react-i18next";

type SyncItem = {
    key: SyncTaskKey;
    name: string;
    description: string;
    endpoint: string;
    icon: ReactNode;
    kind: "movie" | "review" | "status";
    action: () => Promise<void>;
};

const STATUS_DOT_CLASS: Record<SyncRunStatus, string> = {
    idle: "bg-zinc-400",
    running: "bg-amber-500 animate-pulse",
    success: "bg-emerald-500",
    error: "bg-rose-500",
    cancelled: "bg-zinc-500",
};

const STATUS_BADGE_CLASS: Record<SyncRunStatus, string> = {
    idle: "bg-secondary text-muted-foreground border-border",
    running: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
    success: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
    error: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30",
    cancelled: "bg-zinc-500/15 text-zinc-500 border-zinc-500/30",
};

const LOG_LEVEL_CLASS = {
    info: "text-sky-400",
    success: "text-emerald-400",
    warn: "text-amber-400",
    error: "text-rose-400",
} as const;

const LOG_LEVEL_LABEL = {
    info: "INFO",
    success: " OK ",
    warn: "WARN",
    error: "ERR ",
} as const;

export default function LayoutSyncData() {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const [onlyActiveTabs, setOnlyActiveTabs] = useState(false);
    const logEndRef = useRef<HTMLDivElement | null>(null);

    const {
        syncMovie,
        syncStatusMovie,
        syncReviewMovie,
        stopSync,
        stopAllSyncs,
        statuses,
        logs,
        activeConsoleTab,
        setActiveConsoleTab,
        clearLogs,
    } = useSyncDateStore();

    const syncItems: SyncItem[] = useMemo(() => [
        {
            key: "upcoming",
            name: t('sync_tab.tasks.upcoming.name'),
            description: t('sync_tab.tasks.upcoming.desc'),
            endpoint: "POST /v1/tmdb/sync-movies/upcoming",
            icon: <TrendingUp size={18} />,
            kind: "movie",
            action: () => syncMovie("upcoming"),
        },
        {
            key: "nowplaying",
            name: t('sync_tab.tasks.nowplaying.name'),
            description: t('sync_tab.tasks.nowplaying.desc'),
            endpoint: "POST /v1/tmdb/sync-movies/nowplaying",
            icon: <Film size={18} />,
            kind: "movie",
            action: () => syncMovie("nowplaying"),
        },
        {
            key: "popular",
            name: t('sync_tab.tasks.popular.name'),
            description: t('sync_tab.tasks.popular.desc'),
            endpoint: "POST /v1/tmdb/sync-movies/popular",
            icon: <Flame size={18} />,
            kind: "movie",
            action: () => syncMovie("popular"),
        },
        {
            key: "review",
            name: t('sync_tab.tasks.reviews.name'),
            description: t('sync_tab.tasks.reviews.desc'),
            endpoint: "POST /v1/tmdb/sync-reviews",
            icon: <MessageCircle size={18} />,
            kind: "review",
            action: () => syncReviewMovie(),
        },
        {
            key: "status",
            name: t('sync_tab.tasks.status.name'),
            description: t('sync_tab.tasks.status.desc'),
            endpoint: "POST /v1/tmdb/sync-update-status",
            icon: <Settings size={18} />,
            kind: "status",
            action: () => syncStatusMovie(),
        },
    ], [syncMovie, syncReviewMovie, syncStatusMovie, t]);

    const runningKeys = useMemo(
        () => syncItems.filter((item) => statuses[item.key] === "running").map((i) => i.key),
        [syncItems, statuses]
    );

    const visibleConsoleTabs = useMemo(() => {
        if (!onlyActiveTabs) return syncItems;
        const filtered = syncItems.filter(
            (item) => statuses[item.key] === "running" || logs[item.key].length > 0
        );
        return filtered.length > 0 ? filtered : syncItems;
    }, [onlyActiveTabs, syncItems, statuses, logs]);

    const activeItem = syncItems.find((i) => i.key === activeConsoleTab) ?? syncItems[0];
    const activeLogs = logs[activeItem.key] ?? [];
    const activeStatus = statuses[activeItem.key];

    useEffect(() => {
        logEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, [activeLogs.length, activeConsoleTab]);

    const handleToggleSync = (item: SyncItem) => () => {
        if (statuses[item.key] === "running") {
            stopSync(item.key);
            return;
        }
        setActiveConsoleTab(item.key);
        void item.action();
    };

    const handleCopyLogs = async () => {
        const text = activeLogs
            .map((entry) => `[${entry.timestamp}] [${entry.level.toUpperCase()}] ${entry.message}`)
            .join("\n");
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // Ignore clipboard permission errors
        }
    };

    const getStatusLabel = (status: SyncRunStatus) => {
        if (status === "running") return t('sync_tab.status.syncing');
        if (status === "success") return t('sync_tab.console.done');
        if (status === "error") return t('sync_tab.console.error');
        if (status === "cancelled") return t('sync_tab.console.stopped');
        return t('sync_tab.status.ready');
    };

    return (
        <div className="flex flex-col gap-5">
            {/* --- Flat Header Bar --- */}
            <div className="rounded-sm border border-border bg-secondary/40 p-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                        <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 border border-primary/20 rounded-full text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                            <DatabaseZap size={12} />
                            {t('sync_tab.status.integration')}
                        </div>
                        <h1 className="text-2xl md:text-3xl font-black tracking-tight text-foreground flex items-center gap-2.5">
                            <CloudSync size={28} className="text-primary" />
                            {t('sync_tab.title')}
                        </h1>
                        <p className="text-sm text-muted-foreground max-w-2xl">
                            {t('sync_tab.desc')}
                        </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-border bg-card text-xs font-bold">
                            <span className={cn("w-2 h-2 rounded-full", runningKeys.length > 0 ? "bg-amber-500 animate-pulse" : "bg-emerald-500")} />
                            <span>{runningKeys.length} / {syncItems.length} {t('sync_tab.console.running')}</span>
                        </div>
                        {runningKeys.length > 0 && (
                            <Button
                                radius="sm"
                                size="sm"
                                color="danger"
                                variant="flat"
                                className="font-bold rounded-sm"
                                startContent={<Square size={13} fill="currentColor" />}
                                onPress={stopAllSyncs}
                            >
                                {t('sync_tab.console.stop_all')}
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* --- Independent Sync Task Cards --- */}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {syncItems.map((item) => {
                    const status = statuses[item.key];
                    const isRunning = status === "running";
                    const isSelectedInConsole = activeConsoleTab === item.key;
                    const logCount = logs[item.key].length;

                    return (
                        <div
                            key={item.key}
                            className={cn(
                                "rounded-sm border p-4 bg-card transition-colors flex flex-col justify-between gap-4",
                                isRunning
                                    ? "border-primary bg-primary/5"
                                    : isSelectedInConsole
                                        ? "border-foreground/30"
                                        : "border-border hover:border-foreground/20"
                            )}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-3 min-w-0">
                                    <div className={cn(
                                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-sm border transition-colors",
                                        isRunning
                                            ? "bg-primary text-primary-foreground border-primary"
                                            : "bg-secondary text-foreground border-border"
                                    )}>
                                        {isRunning ? <Loader2 className="animate-spin" size={18} /> : item.icon}
                                    </div>
                                    <div className="min-w-0">
                                        <h3 className="text-base font-bold text-foreground truncate">{item.name}</h3>
                                        <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                                            {item.description}
                                        </p>
                                    </div>
                                </div>

                                <Tooltip content={isRunning ? t('sync_tab.status.stop') : t('sync_tab.status.start')}>
                                    <Button
                                        isIconOnly
                                        radius="full"
                                        size="sm"
                                        variant={isRunning ? "solid" : "flat"}
                                        color={isRunning ? "danger" : "primary"}
                                        className="rounded-full shrink-0"
                                        onPress={handleToggleSync(item)}
                                    >
                                        {isRunning ? <Square size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                                    </Button>
                                </Tooltip>
                            </div>

                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                                    <span className={cn("inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border", STATUS_BADGE_CLASS[status])}>
                                        <span className={cn("w-1.5 h-1.5 rounded-full", STATUS_DOT_CLASS[status])} />
                                        {getStatusLabel(status)}
                                    </span>
                                    <span className="text-muted-foreground flex items-center gap-1">
                                        <Clock size={11} />
                                        {item.kind}
                                    </span>
                                </div>
                                <Progress
                                    size="sm"
                                    radius="sm"
                                    aria-label={item.name}
                                    isIndeterminate={isRunning}
                                    value={status === "success" ? 100 : 0}
                                    color={isRunning ? "warning" : status === "success" ? "success" : status === "error" ? "danger" : "default"}
                                    className="h-1"
                                />
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-border text-[11px]">
                                <span className="font-mono text-muted-foreground truncate max-w-[60%]">
                                    {logCount} {t('sync_tab.console.logs')}
                                </span>
                                <Button
                                    size="sm"
                                    radius="sm"
                                    variant={isSelectedInConsole ? "solid" : "flat"}
                                    color={isSelectedInConsole ? "primary" : "default"}
                                    className="h-7 px-2.5 text-[11px] font-bold rounded-sm"
                                    startContent={<Terminal size={12} />}
                                    onPress={() => setActiveConsoleTab(item.key)}
                                >
                                    Console
                                </Button>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* --- Multi-Tab Live Sync Console (Light & Dark synced, Preserves Logs Per Sync) --- */}
            <div className="rounded-sm border border-border bg-card text-foreground overflow-hidden">
                {/* Console Top Bar + Per-Sync Tabs */}
                <div className="flex flex-col gap-2.5 border-b border-border bg-secondary/50 px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <Terminal size={16} className="text-primary" />
                            <span className="text-xs font-bold uppercase tracking-widest text-foreground">
                                {t('sync_tab.console.title')}
                            </span>
                            <span className="text-[11px] font-mono text-muted-foreground">
                                ({activeItem.endpoint})
                            </span>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setOnlyActiveTabs((v) => !v)}
                                className={cn(
                                    "px-2.5 py-1 rounded-sm text-[11px] font-semibold border transition-colors cursor-pointer",
                                    onlyActiveTabs
                                        ? "bg-primary/15 text-primary border-primary/30"
                                        : "bg-card text-muted-foreground border-border hover:text-foreground"
                                )}
                            >
                                {onlyActiveTabs ? t('sync_tab.console.active_logged') : t('sync_tab.console.all_tabs')}
                            </button>

                            {activeStatus === "running" && (
                                <Button
                                    size="sm"
                                    radius="sm"
                                    color="danger"
                                    variant="flat"
                                    className="h-7 px-2.5 text-[11px] font-bold rounded-sm"
                                    startContent={<Square size={11} fill="currentColor" />}
                                    onPress={() => stopSync(activeItem.key)}
                                >
                                    {t('sync_tab.console.stop')}
                                </Button>
                            )}

                            <Button
                                size="sm"
                                radius="sm"
                                variant="flat"
                                className="h-7 px-2.5 text-[11px] font-bold rounded-sm bg-card border border-border text-foreground hover:bg-secondary"
                                startContent={copied ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                                onPress={handleCopyLogs}
                                isDisabled={activeLogs.length === 0}
                            >
                                {copied ? t('sync_tab.console.copied') : t('sync_tab.console.copy')}
                            </Button>

                            <Button
                                size="sm"
                                radius="sm"
                                variant="flat"
                                className="h-7 px-2.5 text-[11px] font-bold rounded-sm bg-card border border-border text-muted-foreground hover:text-rose-500 hover:border-rose-500/30"
                                startContent={<Trash2 size={12} />}
                                onPress={() => clearLogs(activeItem.key)}
                                isDisabled={activeLogs.length === 0}
                            >
                                {t('sync_tab.console.clear')}
                            </Button>
                        </div>
                    </div>

                    {/* Switchable Tabs for Every Sync Task */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                        {visibleConsoleTabs.map((item) => {
                            const status = statuses[item.key];
                            const isSelected = activeConsoleTab === item.key;
                            const count = logs[item.key].length;

                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setActiveConsoleTab(item.key)}
                                    className={cn(
                                        "inline-flex items-center gap-2 px-3 py-1.5 rounded-sm text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer",
                                        isSelected
                                            ? "bg-primary text-primary-foreground border-primary"
                                            : "bg-card text-muted-foreground border-border hover:text-foreground hover:border-foreground/20"
                                    )}
                                >
                                    <span className={cn(
                                        "w-2 h-2 rounded-full",
                                        isSelected && status === "running"
                                            ? "bg-primary-foreground animate-pulse"
                                            : STATUS_DOT_CLASS[status]
                                    )} />
                                    <span>{item.name}</span>
                                    <span className={cn(
                                        "px-1.5 py-0.2 rounded-full text-[10px] font-mono",
                                        isSelected ? "bg-black/15 text-primary-foreground" : "bg-secondary text-muted-foreground"
                                    )}>
                                        {count}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Console Output Body */}
                <div className="h-72 overflow-y-auto p-4 font-mono text-xs leading-relaxed space-y-1.5 bg-zinc-50 dark:bg-zinc-950">
                    {activeLogs.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2 text-center">
                            <Terminal size={24} className="opacity-40" />
                            <p>{t('sync_tab.console.empty_title')} <span className="text-foreground font-semibold">{activeItem.name}</span>.</p>
                            <p className="text-[11px] opacity-75 max-w-md">
                                {t('sync_tab.console.empty_hint')}
                            </p>
                        </div>
                    ) : (
                        activeLogs.map((entry) => (
                            <div key={entry.id} className="flex items-start gap-2.5 break-all">
                                <span className="text-muted-foreground shrink-0">[{entry.timestamp}]</span>
                                <span className={cn("font-bold shrink-0", LOG_LEVEL_CLASS[entry.level])}>
                                    [{LOG_LEVEL_LABEL[entry.level]}]
                                </span>
                                <span className="text-foreground">{entry.message}</span>
                            </div>
                        ))
                    )}
                    <div ref={logEndRef} />
                </div>
            </div>
        </div>
    );
}
