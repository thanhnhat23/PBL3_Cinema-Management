export type TmdbImageSize = 'w185' | 'w342' | 'w500' | 'w780' | 'w1280';

export function getTmdbImageUrl(
  path?: string | null,
  size: TmdbImageSize = 'w500',
  fallback = '/h.png'
): string {
  if (!path) return fallback;
  if (path.startsWith('http')) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `https://image.tmdb.org/t/p/${size}${normalizedPath}`;
}

export function optimizeCloudinaryImage(
  url: string,
  width: number,
  animated = true
): string {
  if (!url.includes('res.cloudinary.com') || !url.includes('/image/upload/')) {
    return url;
  }
  const transform = animated
    ? `f_webp,fl_awebp,q_auto,w_${width}`
    : `f_webp,q_auto,w_${width}`;
  return url.replace('/image/upload/', `/image/upload/${transform}/`);
}
