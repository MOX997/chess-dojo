import type { AppIconId } from '@/db/dojoDb';
import { useSettings } from '@/lib/settings';

/** Classic pre-Luffy crowned ivory pawn emblem. */
function ClassicPawnSvg({ size, className, ...rest }: { size: number; className?: string; 'aria-hidden'?: boolean }) {
  return (
    <svg viewBox="70 0 372 492" width={(size * 372) / 492} height={size} className={className} fill="none" strokeLinejoin="round" {...rest}>
      <path
        d="M256 138c45 0 81 35 81 79 0 25-11 46-29 61h12c11 0 19 8 19 19v5c0 11-8 19-19 19h-17c5 34 25 58 62 74 16 7 25 20 25 36v3h3c12 0 21 9 21 21v7c0 12-9 21-21 21H119c-12 0-21-9-21-21v-7c0-12 9-21 21-21h3v-3c0-16 9-29 25-36 37-16 57-40 62-74h-17c-11 0-19-8-19-19v-5c0-11 8-19 19-19h12c-18-15-29-36-29-61 0-44 36-79 81-79z"
        fill="#fbf4e2"
        stroke="#14110d"
        strokeWidth="14"
      />
      <path d="M124 434h264" stroke="#14110d" strokeWidth="12" strokeLinecap="round" />
      <g transform="rotate(-8 256 190) translate(20.5 -9) scale(.92)">
        <path
          d="M160 158 138 62c-2-10 9-16 16-9l49 42 42-65c5-8 17-8 22 0l42 65 49-42c7-7 18-1 16 9l-22 96c-2 9-9 15-18 15H178c-9 0-16-6-18-15z"
          fill="#ffc93c"
          stroke="#14110d"
          strokeWidth="15"
        />
        <circle cx="256" cy="121" r="17" fill="#ef4444" />
      </g>
    </svg>
  );
}

/** App emblem: dynamically follows the player's chosen icon (Luffy 4K Pawn or Classic Crowned Pawn). */
export function LogoIcon({
  size = 28,
  variant,
  className,
  ...rest
}: {
  size?: number;
  variant?: AppIconId;
  className?: string;
  'aria-hidden'?: boolean;
}) {
  const { appIcon } = useSettings();
  const active = variant ?? appIcon;
  if (active === 'classic') return <ClassicPawnSvg size={size} className={className} {...rest} />;
  return (
    <img
      src={`${import.meta.env.BASE_URL}icons/logo-emblem.webp`}
      alt=""
      width={size}
      height={size}
      draggable={false}
      className={className ? `inline-block object-contain select-none ${className}` : 'inline-block object-contain select-none'}
      {...rest}
    />
  );
}
