/**
 * App wallpaper presets (real high-contrast anime & dark space imagery) plus
 * custom local photo upload. All built-in files live in /public/wallpapers
 * and are precached for 100% offline use in PWA and Android APK.
 */
export type WallpaperId = 'none' | 'luffy-dark' | 'luffy-haki' | 'luffy-red' | 'luffy-chess' | 'cosmos' | 'custom';

export interface WallpaperPreset {
  id: Exclude<WallpaperId, 'custom'>;
  name: string;
  tag: string;
  file: string | null;
}

export const WALLPAPERS: readonly WallpaperPreset[] = [
  { id: 'none', name: 'عادية داكنة', tag: 'عادي', file: null },
  { id: 'luffy-dark', name: 'لوفي (قبعة القش)', tag: 'OLED أسود', file: 'wallpapers/luffy-dark.jpg' },
  { id: 'luffy-haki', name: 'لوفي (برق الهاكي)', tag: 'ذهبي وناري', file: 'wallpapers/luffy-haki.jpg' },
  { id: 'luffy-red', name: 'لوفي (عيون حمراء)', tag: 'أحمر ناري', file: 'wallpapers/luffy-red.jpg' },
  { id: 'luffy-chess', name: 'لوفي (شطرنج)', tag: 'شطرنج', file: 'wallpapers/luffy-chess.webp' },
  { id: 'cosmos', name: 'مجرة هادئة', tag: 'فضاء', file: 'wallpapers/cosmos.jpg' },
];

export function wallpaperUrl(id: WallpaperId | string, customDataUrl: string): string | null {
  if (id === 'none') return null;
  if (id === 'custom') return customDataUrl || null;
  // Backwards-compatible mapping from earlier preset names.
  const normalized = id === 'luffy' ? 'luffy-dark' : id;
  const preset = WALLPAPERS.find((w) => w.id === normalized);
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
    const webp = canvas.toDataURL('image/webp', 0.84);
    return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.84);
  } finally {
    URL.revokeObjectURL(url);
  }
}
