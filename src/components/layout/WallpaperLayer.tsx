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
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#181715]" aria-hidden>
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
          background: 'radial-gradient(circle at 50% 30%, rgb(24 23 21 / 0.18), rgb(20 19 17 / 0.62) 100%)',
        }}
      />
    </div>
  );
}
