import { useEffect } from 'react';
import { installPieceSet } from '@/components/board/pieceSet';
import { useCustomWallpaper, useSettings } from '@/lib/settings';
import { wallpaperUrl } from '@/lib/wallpapers';

/**
 * Syncs global visual theme: active piece set stylesheet + optional translucent app wallpaper.
 * Lives once inside App so both Onboarding and AppShell share the same theme seamlessly.
 */
export function ThemeRuntime() {
  const { pieceSet, wallpaper, wallpaperOpacity, wallpaperBlur } = useSettings();
  const custom = useCustomWallpaper();
  const src = wallpaperUrl(wallpaper, custom);

  useEffect(() => {
    installPieceSet(pieceSet);
  }, [pieceSet]);

  useEffect(() => {
    document.documentElement.dataset.wallpaper = src ? 'on' : 'off';
    return () => {
      delete document.documentElement.dataset.wallpaper;
    };
  }, [src]);

  if (!src) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#141311]" aria-hidden>
      <img
        src={src}
        alt=""
        className="h-full w-full object-cover object-center transition-[opacity,filter] duration-300"
        style={{
          opacity: wallpaperOpacity,
          filter: wallpaperBlur > 0 ? `blur(${wallpaperBlur}px)` : undefined,
          transform: wallpaperBlur > 0 ? 'scale(1.04)' : undefined,
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: 'radial-gradient(circle at 50% 35%, rgb(20 19 17 / 0.05), rgb(16 15 14 / 0.36) 100%)',
        }}
      />
    </div>
  );
}
