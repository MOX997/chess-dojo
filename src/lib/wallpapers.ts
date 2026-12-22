/**
 * App wallpaper presets and custom image compression helper.
 * Built-in wallpapers live under /public/wallpapers so they work 100% offline.
 */
export type WallpaperId = 'none' | 'luffy' | 'zoro' | 'chess' | 'cosmos' | 'waves' | 'custom';

export interface WallpaperPreset {
  id: Exclude<WallpaperId, 'custom'>;
  name: string;
  tag: string;
  /** Path relative to BASE_URL, or null for the classic plain background. */
  file: string | null;
}

export const WALLPAPERS: readonly WallpaperPreset[] = [
  { id: 'none', name: 'عادية داكنة', tag: 'عادي', file: null },
  { id: 'luffy', name: 'لوفي (قبعة القش)', tag: 'أنمي شفاف', file: 'wallpapers/luffy.svg' },
  { id: 'zoro', name: 'زورو (السياف الأخضر)', tag: 'أنمي شفاف', file: 'wallpapers/zoro.svg' },
  { id: 'chess', name: 'شطرنج ملكي', tag: 'فاخر', file: 'wallpapers/chess.svg' },
  { id: 'cosmos', name: 'مجرة هادئة', tag: 'فضاء', file: 'wallpapers/cosmos.jpg' },
  { id: 'waves', name: 'تموجات الدوجو', tag: 'هادئ', file: 'wallpapers/waves.svg' },
];

export function wallpaperUrl(id: WallpaperId, customDataUrl: string): string | null {
  if (id === 'none') return null;
  if (id === 'custom') return customDataUrl || null;
  const preset = WALLPAPERS.find((w) => w.id === id);
  return preset?.file ? `${import.meta.env.BASE_URL}${preset.file}` : null;
}

/** Scales an uploaded photo down so it stays crisp while keeping local storage fast. */
export async function prepareCustomWallpaper(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
      el.src = url;
    });
    const max = 1440;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', 0.82);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}
