import { Fragment } from 'react';

/** Renders Arabic coach text with every {{notation}} token isolated left-to-right. */
export function CoachText({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/\{\{(.+?)\}\}/g);
  return (
    <span className={className}>
      {parts.map((part, i) =>
        i % 2 ? (
          <bdi key={i} dir="ltr" className="san rounded bg-black/25 px-1 text-[0.95em]">
            {part}
          </bdi>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </span>
  );
}

export function San({ children, className }: { children: string; className?: string }) {
  return (
    <bdi dir="ltr" className={`san ${className ?? ''}`}>
      {children}
    </bdi>
  );
}
