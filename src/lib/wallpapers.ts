/**
 * App wallpaper presets (real high-contrast anime & dark space imagery) plus
 * custom local photo upload. All built-in files live in /public/wallpapers
 * and are precached for 100% offline use in PWA and Android APK.
 */
export type WallpaperFit = 'whole' | 'fill';
export type Surface = 'solid' | 'glass' | 'clear';
export type SurfaceChoice = 'auto' | Surface;
export type WallpaperId = 'none' | 'luffy-dark' | 'luffy-haki' | 'luffy-red' | 'luffy-chess' | 'cosmos' | 'custom';

export interface WallpaperPreset {
  id: Exclude<WallpaperId, 'custom'>;
  name: string;
  tag: string;
  file: string | null;
  thumb: string | null;
}

export const WALLPAPERS: readonly WallpaperPreset[] = [
  { id: 'none', name: 'عادية داكنة', tag: 'عادي', file: null, thumb: null },
  { id: 'luffy-dark', name: 'لوفي (قبعة القش)', tag: '4K OLED', file: 'wallpapers/luffy-dark.webp', thumb: 'wallpapers/thumbs/luffy-dark.webp' },
  { id: 'luffy-haki', name: 'لوفي (برق الهاكي)', tag: '4K ذهبي', file: 'wallpapers/luffy-haki.webp', thumb: 'wallpapers/thumbs/luffy-haki.webp' },
  { id: 'luffy-red', name: 'لوفي (عيون حمراء)', tag: '4K أحمر', file: 'wallpapers/luffy-red.webp', thumb: 'wallpapers/thumbs/luffy-red.webp' },
  { id: 'luffy-chess', name: 'لوفي (شطرنج)', tag: '4K شطرنج', file: 'wallpapers/luffy-chess.webp', thumb: 'wallpapers/thumbs/luffy-chess.webp' },
  { id: 'cosmos', name: 'مجرة هادئة', tag: '4K فضاء', file: 'wallpapers/cosmos.webp', thumb: 'wallpapers/thumbs/cosmos.webp' },
];

export function wallpaperUrl(id: WallpaperId | string, customDataUrl: string): string | null {
  if (id === 'none') return null;
  if (id === 'custom') return customDataUrl || null;
  // Backwards-compatible mapping from earlier preset names.
  const normalized = id === 'luffy' ? 'luffy-dark' : id;
  const preset = WALLPAPERS.find((w) => w.id === normalized);
  return preset?.file ? `${import.meta.env.BASE_URL}${preset.file}` : null;
}

/** Lightweight ~420px preview for Settings cards and blurred ambient fill (avoids decoding multiple 4K textures). */
export function wallpaperThumbUrl(id: WallpaperId | string, customDataUrl: string): string | null {
  if (id === 'none') return null;
  if (id === 'custom') return customDataUrl || null;
  const normalized = id === 'luffy' ? 'luffy-dark' : id;
  const preset = WALLPAPERS.find((w) => w.id === normalized);
  const path = preset?.thumb ?? preset?.file;
  return path ? `${import.meta.env.BASE_URL}${path}` : null;
}

/** Glass needs something behind it, so without a wallpaper the site stays solid unless the player picks glass. */
export const resolveSurface = (choice: SurfaceChoice, hasWallpaper: boolean): Surface => (choice === 'auto' ? (hasWallpaper ? 'glass' : 'solid') : choice);

interface Size {
  w: number;
  h: number;
}

/** Hiding more than this share of a picture reads as "zoomed in". */
const MAX_CROP = 0.22;
/** Small pictures are enlarged at most this much; a soft copy of the picture fills the rest. */
const MAX_ENLARGE = 1.8;

export type Placement = { cover: true } | { cover: false; w: number; h: number; fadeX: boolean; fadeY: boolean };

/** Fills the screen when that hides little; otherwise shows the whole picture in the middle. */
export function placePicture(picture: Size, room: Size, fit: WallpaperFit): Placement {
  const a = picture.w / picture.h;
  const b = room.w / room.h;
  if (fit === 'fill' || 1 - Math.min(a, b) / Math.max(a, b) <= MAX_CROP) return { cover: true };
  const scale = Math.min(room.w / picture.w, room.h / picture.h, MAX_ENLARGE);
  const w = Math.round(picture.w * scale);
  const h = Math.round(picture.h * scale);
  return { cover: false, w, h, fadeX: w < room.w - 1, fadeY: h < room.h - 1 };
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
    const max = 2048;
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
