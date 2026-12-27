import { create } from 'zustand';
import { isAxiosError } from 'axios';
import { _axios } from '@/lib/axios';
import { addToast } from '@heroui/toast';
import i18n from '@/lib/i18n';

export type MovieSyncStatus = 'upcoming' | 'nowplaying' | 'popular';
export type SyncTaskKey = MovieSyncStatus | 'review' | 'status';
export type SyncRunStatus = 'idle' | 'running' | 'success' | 'error' | 'cancelled';
export type SyncLogLevel = 'info' | 'success' | 'warn' | 'error';

export interface SyncLogEntry {
  id: string;
  timestamp: string;
  level: SyncLogLevel;
  message: string;
}

const MAX_LOGS_PER_TASK = 200;

const abortControllers: Record<SyncTaskKey, AbortController | null> = {
  upcoming: null,
  nowplaying: null,
  popular: null,
  status: null,
  review: null,
};

const pollingTimers: Record<SyncTaskKey, ReturnType<typeof setInterval> | null> = {
  upcoming: null,
  nowplaying: null,
  popular: null,
  status: null,
  review: null,
};

const lastBackendLogIds: Record<SyncTaskKey, number> = {
  upcoming: 0,
  nowplaying: 0,
  popular: 0,
  status: 0,
  review: 0,
};

const booleanKeyMap: Record<
  SyncTaskKey,
  | 'isSyncingUpcomingMovie'
  | 'isSyncingNowPlayingMovie'
  | 'isSyncingPopularMovie'
  | 'isSyncingReviewMovie'
  | 'isSyncingStatusMovie'
> = {
  upcoming: 'isSyncingUpcomingMovie',
  nowplaying: 'isSyncingNowPlayingMovie',
  popular: 'isSyncingPopularMovie',
  review: 'isSyncingReviewMovie',
  status: 'isSyncingStatusMovie',
};

function formatTimeNow(): string {
  const now = new Date();
  return now.toTimeString().slice(0, 8);
}

function createLogEntry(level: SyncLogLevel, message: string): SyncLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: formatTimeNow(),
    level,
    message,
  };
}

function formatResponseSummary(data: unknown): string {
  if (data == null || data === '') return 'Completed with empty response body.';
  if (typeof data === 'string') return data;
  try {
    const serialized = JSON.stringify(data);
    return serialized.length > 260 ? `${serialized.slice(0, 260)}...` : serialized;
  } catch {
    return 'Completed successfully.';
  }
}

function clearPolling(type: SyncTaskKey) {
  if (pollingTimers[type]) {
    clearInterval(pollingTimers[type]!);
    pollingTimers[type] = null;
  }
}

interface SyncStoreState {
  isSyncingUpcomingMovie: boolean;
  isSyncingNowPlayingMovie: boolean;
  isSyncingPopularMovie: boolean;
  isSyncingStatusMovie: boolean;
  isSyncingReviewMovie: boolean;

  statuses: Record<SyncTaskKey, SyncRunStatus>;
  logs: Record<SyncTaskKey, SyncLogEntry[]>;
  startedAt: Record<SyncTaskKey, number | null>;
  finishedAt: Record<SyncTaskKey, number | null>;
  activeConsoleTab: SyncTaskKey;

  appendLog: (type: SyncTaskKey, level: SyncLogLevel, message: string) => void;
  clearLogs: (type: SyncTaskKey) => void;
  clearAllLogs: () => void;
  setActiveConsoleTab: (type: SyncTaskKey) => void;

  syncMovie: (status: MovieSyncStatus) => Promise<void>;
  syncStatusMovie: () => Promise<void>;
  syncReviewMovie: () => Promise<void>;
  stopSync: (type: SyncTaskKey) => void;
  stopAllSyncs: () => void;
}

const initialStatuses: Record<SyncTaskKey, SyncRunStatus> = {
  upcoming: 'idle',
  nowplaying: 'idle',
  popular: 'idle',
  review: 'idle',
  status: 'idle',
};

const initialLogs: Record<SyncTaskKey, SyncLogEntry[]> = {
  upcoming: [],
  nowplaying: [],
  popular: [],
  review: [],
  status: [],
};

const initialTimestamps: Record<SyncTaskKey, number | null> = {
  upcoming: null,
  nowplaying: null,
  popular: null,
  review: null,
  status: null,
};

export const useSyncDateStore = create<SyncStoreState>((set, get) => {
  const appendLog = (type: SyncTaskKey, level: SyncLogLevel, message: string) => {
    const entry = createLogEntry(level, message);
    set((state) => {
      const nextList = [...state.logs[type], entry].slice(-MAX_LOGS_PER_TASK);
      return {
        logs: {
          ...state.logs,
          [type]: nextList,
        },
      };
    });
  };

  const runIndependentTask = async (
    type: SyncTaskKey,
    endpoint: string,
    toastKeys: {
      successTitle: string;
      successDesc: string;
      cancelTitle: string;
      cancelDesc: string;
      errorTitle: string;
      errorDesc: string;
    }
  ) => {
    if (get().statuses[type] === 'running') {
      appendLog(type, 'warn', 'Task is already running independently.');
      return;
    }

    const controller = new AbortController();
    abortControllers[type] = controller;
    const startTs = Date.now();
    const boolKey = booleanKeyMap[type];

    set((state) => ({
      [boolKey]: true,
      activeConsoleTab: type,
      statuses: { ...state.statuses, [type]: 'running' },
      startedAt: { ...state.startedAt, [type]: startTs },
      finishedAt: { ...state.finishedAt, [type]: null },
    }));

    const pollBackendLogs = async () => {
      try {
        const res = await _axios.get(`/v1/tmdb/sync-logs/${type}`, {
          params: { afterId: lastBackendLogIds[type] },
        });
        const items: Array<{
          id?: number; Id?: number;
          timestamp?: string; Timestamp?: string;
          level?: string; Level?: string;
          message?: string; Message?: string;
        }> = res.data?.logs ?? res.data?.Logs ?? [];
        const newLastId: number = res.data?.lastId ?? res.data?.LastId ?? lastBackendLogIds[type];

        if (newLastId > lastBackendLogIds[type]) {
          lastBackendLogIds[type] = newLastId;
        }

        if (items.length > 0) {
          set((state) => {
            const mapped: SyncLogEntry[] = items.map((item, idx) => {
              const rawId = item.id ?? item.Id ?? idx;
              const rawLevel = item.level ?? item.Level ?? 'info';
              return {
                id: `srv-${rawId}`,
                timestamp: item.timestamp ?? item.Timestamp ?? formatTimeNow(),
                level: (['info', 'success', 'warn', 'error'].includes(rawLevel)
                  ? rawLevel
                  : 'info') as SyncLogLevel,
                message: item.message ?? item.Message ?? '',
              };
            });
            const nextList = [...state.logs[type], ...mapped].slice(-MAX_LOGS_PER_TASK);
            return {
              logs: {
                ...state.logs,
                [type]: nextList,
              },
            };
          });
        }
      } catch {
        // Ignore transient poll errors while sync is active
      }
    };

    // Snapshot current backend cursor so we only stream logs from this run onwards
    try {
      const initRes = await _axios.get(`/v1/tmdb/sync-logs/${type}`, { params: { afterId: 0 } });
      const initLastId: number = initRes.data?.lastId ?? initRes.data?.LastId ?? 0;
      if (initLastId > lastBackendLogIds[type]) {
        lastBackendLogIds[type] = initLastId;
      }
    } catch {
      // Ignore cursor init error
    }

    appendLog(type, 'info', `Starting sync job -> POST ${endpoint}`);

    clearPolling(type);
    pollingTimers[type] = setInterval(() => {
      void pollBackendLogs();
    }, 1000);

    try {
      const response = await _axios.post(endpoint, {}, { signal: controller.signal });
      await pollBackendLogs();
      const durationSec = ((Date.now() - startTs) / 1000).toFixed(2);

      appendLog(
        type,
        'success',
        `HTTP ${response.status} (${durationSec}s) — ${formatResponseSummary(response.data)}`
      );

      set((state) => ({
        statuses: { ...state.statuses, [type]: 'success' },
        finishedAt: { ...state.finishedAt, [type]: Date.now() },
      }));

      addToast({
        title: toastKeys.successTitle,
        description: toastKeys.successDesc,
        color: 'success',
        variant: 'flat',
      });
    } catch (error: unknown) {
      await pollBackendLogs();
      const durationSec = ((Date.now() - startTs) / 1000).toFixed(2);
      const isCanceled =
        (error instanceof Error && (error.name === 'CanceledError' || error.name === 'AbortError')) ||
        (isAxiosError(error) && error.code === 'ERR_CANCELED');

      if (isCanceled) {
        appendLog(type, 'warn', `Sync cancelled by user after ${durationSec}s.`);
        set((state) => ({
          statuses: { ...state.statuses, [type]: 'cancelled' },
          finishedAt: { ...state.finishedAt, [type]: Date.now() },
        }));

        addToast({
          title: toastKeys.cancelTitle,
          description: toastKeys.cancelDesc,
          color: 'warning',
          variant: 'flat',
        });
      } else {
        const errMsg = isAxiosError(error)
          ? `HTTP ${error.response?.status ?? 'NETWORK'} — ${
              typeof error.response?.data === 'string'
                ? error.response.data
                : error.message
            }`
          : error instanceof Error
            ? error.message
            : 'Unknown sync error';

        appendLog(type, 'error', `Failed after ${durationSec}s: ${errMsg}`);
        set((state) => ({
          statuses: { ...state.statuses, [type]: 'error' },
          finishedAt: { ...state.finishedAt, [type]: Date.now() },
        }));

        addToast({
          title: toastKeys.errorTitle,
          description: toastKeys.errorDesc,
          color: 'danger',
          variant: 'flat',
        });
      }
    } finally {
      clearPolling(type);
      abortControllers[type] = null;
      set({ [boolKey]: false } as Partial<SyncStoreState>);
    }
  };

  return {
    isSyncingUpcomingMovie: false,
    isSyncingNowPlayingMovie: false,
    isSyncingPopularMovie: false,
    isSyncingStatusMovie: false,
    isSyncingReviewMovie: false,

    statuses: { ...initialStatuses },
    logs: { ...initialLogs },
    startedAt: { ...initialTimestamps },
    finishedAt: { ...initialTimestamps },
    activeConsoleTab: 'upcoming',

    appendLog,

    clearLogs: (type) => {
      set((state) => ({
        logs: {
          ...state.logs,
          [type]: [],
        },
      }));
    },

    clearAllLogs: () => {
      set({
        logs: {
          upcoming: [],
          nowplaying: [],
          popular: [],
          review: [],
          status: [],
        },
      });
    },

    setActiveConsoleTab: (type) => set({ activeConsoleTab: type }),

    stopSync: (type) => {
      if (abortControllers[type]) {
        appendLog(type, 'warn', 'Abort signal sent...');
        abortControllers[type]?.abort();
        abortControllers[type] = null;
      }
      clearPolling(type);
    },

    stopAllSyncs: () => {
      (['upcoming', 'nowplaying', 'popular', 'review', 'status'] as SyncTaskKey[]).forEach((key) => {
        if (abortControllers[key]) {
          appendLog(key, 'warn', 'Abort signal sent (Stop All)...');
          abortControllers[key]?.abort();
          abortControllers[key] = null;
        }
        clearPolling(key);
      });
    },

    syncMovie: (status: MovieSyncStatus) =>
      runIndependentTask(status, `/v1/tmdb/sync-movies/${status}`, {
        successTitle: i18n.t('toasts.sync.movie_success'),
        successDesc: i18n.t('toasts.sync.movie_desc', { status }),
        cancelTitle: i18n.t('toasts.sync.movie_cancelled'),
        cancelDesc: i18n.t('toasts.sync.movie_cancelled_desc', { status }),
        errorTitle: i18n.t('toasts.sync.movie_error'),
        errorDesc: i18n.t('toasts.sync.movie_error_desc', { status }),
      }),

    syncStatusMovie: () =>
      runIndependentTask('status', '/v1/tmdb/sync-update-status', {
        successTitle: i18n.t('toasts.sync.status_success'),
        successDesc: i18n.t('toasts.sync.status_desc'),
        cancelTitle: i18n.t('toasts.sync.status_cancelled'),
        cancelDesc: i18n.t('toasts.sync.status_cancelled_desc'),
        errorTitle: i18n.t('toasts.sync.status_error'),
        errorDesc: i18n.t('toasts.sync.status_error_desc'),
      }),

    syncReviewMovie: () =>
      runIndependentTask('review', '/v1/tmdb/sync-reviews', {
        successTitle: i18n.t('toasts.sync.review_success'),
        successDesc: i18n.t('toasts.sync.review_desc'),
        cancelTitle: i18n.t('toasts.sync.review_cancelled'),
        cancelDesc: i18n.t('toasts.sync.review_cancelled_desc'),
        errorTitle: i18n.t('toasts.sync.review_error'),
        errorDesc: i18n.t('toasts.sync.review_error_desc'),
      }),
  };
});
