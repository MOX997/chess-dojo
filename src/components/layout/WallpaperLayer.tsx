import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { installPieceSet } from '@/components/board/pieceSet';
import { useCustomWallpaper, useSettings } from '@/lib/settings';
import { placePicture, resolveSurface, wallpaperThumbUrl, wallpaperUrl, type WallpaperFit } from '@/lib/wallpapers';

/**
 * Everything that sets the look of the whole site: the piece set, the background, and whether
 * the surfaces above it are solid, frosted glass or see-through (index.css does the rest).
 * Lives once inside App, so the first screen and the app share it.
 */
export function ThemeRuntime() {
  const { appIcon, pieceSet, surface: choice, wallpaper, wallpaperFit, wallpaperOpacity, wallpaperBlur } = useSettings();
  const custom = useCustomWallpaper();
  const src = wallpaperUrl(wallpaper, custom);
  const thumbSrc = wallpaperThumbUrl(wallpaper, custom);
  const surface = resolveSurface(choice, src !== null);
  const backdrop = src !== null || surface !== 'solid';

  useEffect(() => {
    installPieceSet(pieceSet);
  }, [pieceSet]);

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link) link.href = `${import.meta.env.BASE_URL}icons/${appIcon === 'classic' ? 'classic-icon.svg' : 'icon.svg'}`;
  }, [appIcon]);

  // Before the first paint, so the page never flashes in the other look.
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset.surface = surface;
    dataset.backdrop = backdrop ? 'on' : 'off';
  }, [surface, backdrop]);

  if (!backdrop) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0e0d0c]" aria-hidden>
      {src ? (
        <div className="absolute inset-0" style={{ opacity: wallpaperOpacity }}>
          <Picture key={src} src={src} thumbSrc={thumbSrc ?? src} fit={wallpaperFit} blur={wallpaperBlur} />
        </div>
      ) : (
        <div className="aurora absolute inset-0" />
      )}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgb(14_13_12/0.04),rgb(10_9_9/0.34)_100%)]" />
    </div>
  );
}

const fade = (angle: number, on: boolean): string => (on ? `linear-gradient(${angle}deg, transparent, #000 16%, #000 84%, transparent)` : 'linear-gradient(#000, #000)');

/** The whole picture, never zoomed into a corner of it: a lightweight blurred copy fills what it leaves open. */
function Picture({ src, thumbSrc, fit, blur }: { src: string; thumbSrc: string; fit: WallpaperFit; blur: number }) {
  const frame = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<{ w: number; h: number } | null>(null);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let live = true;
    const probe = new Image();
    probe.onload = () => {
      if (live && probe.naturalWidth > 0 && probe.naturalHeight > 0) {
        setPicture({ w: probe.naturalWidth, h: probe.naturalHeight });
      }
    };
    probe.src = src;
    return () => {
      live = false;
      probe.onload = null;
    };
  }, [src]);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setRoom({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const place = picture && room ? placePicture(picture, room, fit) : null;
  const filter = blur > 0 ? `blur(${blur}px)` : undefined;
  return (
    <>
      {place?.cover !== true && (
        // Uses the tiny ~420px thumbnail for the blurred ambient backdrop — zero extra 4K GPU texture.
        <img
          src={thumbSrc}
          alt=""
          decoding="async"
          className="absolute top-0 left-0 h-1/4 w-1/4 origin-top-left scale-[4.4] object-cover blur-[9px] saturate-125"
        />
      )}
      {/* The part of the screen beside the menu, so the picture is centred where the pages are. */}
      <div ref={frame} className="absolute inset-y-0 left-0 right-0 grid place-items-center lg:right-(--sidebar)">
        {place && !place.cover && (
          <img
            src={src}
            alt=""
            decoding="async"
            className="animate-fade max-w-none"
            style={{
              width: place.w,
              height: place.h,
              filter,
              maskImage: `${fade(90, place.fadeX)}, ${fade(180, place.fadeY)}`,
              maskComposite: 'intersect',
            }}
          />
        )}
      </div>
      {place?.cover && (
        <img
          src={src}
          alt=""
          decoding="async"
          className="animate-fade absolute inset-0 h-full w-full object-cover object-[50%_30%]"
          style={{ filter, transform: filter && 'scale(1.04)' }}
        />
      )}
    </>
  );
}
