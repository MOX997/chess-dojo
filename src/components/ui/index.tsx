import { X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router';
import { headerTitle } from '@/components/layout/icons';

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

/* ---------------------------------------------------------------- */

type Variant = 'primary' | 'soft' | 'danger' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: LucideIcon;
  block?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Button({ variant = 'soft', icon: Icon, block, size = 'md', className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        'btn',
        `btn-${variant}`,
        block && 'w-full',
        size === 'sm' && 'min-h-9! px-3! py-1! text-sm',
        size === 'lg' && 'min-h-13! text-lg',
        className,
      )}
      {...rest}
    >
      {Icon && <Icon size={size === 'sm' ? 16 : 20} aria-hidden className="shrink-0" />}
      {children}
    </button>
  );
}

/** Square icon-only button. `label` is read by screen readers and shown on hover. */
export function IconButton({
  icon: Icon,
  label,
  active,
  className,
  size = 20,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; active?: boolean; size?: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cx(
        'grid size-11 shrink-0 place-items-center rounded-lg transition-colors disabled:opacity-35',
        active ? 'bg-brand text-white' : 'text-soft hover:bg-white/8 hover:text-ink',
        className,
      )}
      {...rest}
    >
      <Icon size={size} aria-hidden />
    </button>
  );
}

/* ---------------------------------------------------------------- */

export function Card({ className, children, title, icon: Icon, action }: { className?: string; children: ReactNode; title?: ReactNode; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <section className={cx('card p-4', className)}>
      {(title || action) && (
        <header className="mb-3 flex items-center gap-2">
          {Icon && <Icon size={20} className="shrink-0 text-brand" aria-hidden />}
          <h2 className="min-w-0 flex-1 text-base font-bold">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  const inHeader = headerTitle(useLocation().pathname) === title;
  return (
    <header className={cx('mb-4 flex gap-3', inHeader ? 'items-center lg:items-start' : 'items-start')}>
      <div className="min-w-0 flex-1">
        <h1 className={cx('text-xl font-extrabold lg:text-2xl', inHeader && 'sr-only lg:not-sr-only')}>{title}</h1>
        {subtitle && <p className="text-sm text-mute">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (value: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className={cx('flex items-center gap-3 py-1.5', disabled && 'opacity-50')}>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm leading-snug text-mute">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-[#57534e]')}
      >
        <span className={cx('absolute top-1 size-5 rounded-full bg-white shadow transition-[inset-inline-start]', checked ? 'start-6' : 'start-1')} />
      </button>
    </div>
  );
}

export function Segmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly { value: T; label: ReactNode; disabled?: boolean }[];
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex gap-1 rounded-xl bg-well p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-10 flex-1 rounded-lg px-2 text-sm font-bold leading-tight transition-colors disabled:opacity-40',
            o.value === value ? 'bg-raised text-ink shadow' : 'text-mute hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, tone = 'brand', className }: { value: number; tone?: 'brand' | 'gold' | 'danger'; className?: string }) {
  const pct = Math.max(0, Math.min(100, value * 100));
  return (
    <div className={cx('h-2 overflow-hidden rounded-full bg-black/35', className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={cx('h-full rounded-full transition-[width] duration-300', tone === 'gold' ? 'bg-gold' : tone === 'danger' ? 'bg-danger' : 'bg-brand')}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function Chip({ children, tone = 'plain', className }: { children: ReactNode; tone?: 'plain' | 'brand' | 'gold' | 'danger'; className?: string }) {
  const tones = {
    plain: 'bg-white/8 text-soft',
    brand: 'bg-brand/20 text-brand-hi',
    gold: 'bg-gold/18 text-gold',
    danger: 'bg-danger/25 text-[#ff9d98]',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold', tones[tone], className)}>{children}</span>;
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: 'brand' | 'gold' | 'danger' }) {
  return (
    <div className="rounded-xl bg-black/20 px-3 py-2 text-center">
      <div className={cx('num text-xl font-extrabold leading-tight', tone === 'brand' && 'text-brand-hi', tone === 'gold' && 'text-gold', tone === 'danger' && 'text-danger-hi')}>{value}</div>
      <div className="text-xs text-mute">{label}</div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <Icon size={40} className="text-mute" aria-hidden />
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="max-w-sm text-mute">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Spinner({ label = 'جارٍ التحميل' }: { label?: string }) {
  return (
    <div role="status" className="grid place-items-center gap-3 py-16 text-mute">
      <span className="size-9 animate-spin rounded-full border-4 border-white/12 border-t-brand" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- */

/** Centered dialog on desktop, bottom sheet on phones. */
export function Modal({
  open,
  onClose,
  title,
  children,
  dismissible = true,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  dismissible?: boolean;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') e.stopPropagation();
      }
      if (e.key === 'Tab' && panel.current) {
        const items = [...panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
        if (!items.length) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [open, dismissible]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex animate-fade items-end justify-center bg-black/65 sm:items-center sm:p-4" onPointerDown={(e) => e.target === e.currentTarget && dismissible && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        tabIndex={-1}
        className={cx(
          'sheet pb-safe max-h-[92dvh] w-full animate-rise overflow-y-auto rounded-t-2xl bg-panel p-5 shadow-2xl outline-none sm:rounded-2xl',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
        )}
      >
        {(title || dismissible) && (
          <header className="mb-3 flex items-center gap-2">
            <h2 id={titleId} className="flex-1 text-lg font-extrabold">{title}</h2>
            {dismissible && <IconButton icon={X} label="إغلاق" onClick={onClose} className="-m-2" />}
          </header>
        )}
        {children}
        <div className="h-2" />
      </div>
    </div>,
    document.body,
  );
}
