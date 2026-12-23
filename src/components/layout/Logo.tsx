/** Luffy Chess emblem: 4K-derived painted Luffy crowned in his Straw Hat atop a sculpted ivory-gold Chess Pawn. */
export function LogoIcon({ size = 28, className, ...rest }: { size?: number; className?: string; 'aria-hidden'?: boolean }) {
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
