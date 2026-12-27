export interface PagedResponse<T> {
  items: T[];
  totalPages: number;
}

export function normalizePagedResponse<T>(
  data?: { items?: T[]; Items?: T[]; totalPages?: number; TotalPages?: number } | null
): PagedResponse<T> {
  return {
    items: data?.items ?? data?.Items ?? [],
    totalPages: Math.max(1, data?.totalPages ?? data?.TotalPages ?? 1),
  };
}
