import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/cn';

const LOOK = {
  primary: 'bg-forest text-white hover:bg-forest-dark',
  secondary: 'bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line-strong)] hover:bg-mist',
  quiet: 'text-forest hover:bg-tint',
  danger: 'bg-red text-white hover:brightness-90',
};
const SIZE = { md: 'h-10 px-4', sm: 'h-8 px-3', lg: 'h-12 px-6 text-base' };

interface Look { look?: keyof typeof LOOK; size?: keyof typeof SIZE; busy?: boolean; icon?: ReactNode }

const style = ({ look = 'primary', size = 'md' }: Look, className?: string) =>
  cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-semibold whitespace-nowrap transition-colors disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0',
    LOOK[look],
    SIZE[size],
    className,
  );

export function Button({ look, size, busy, icon, className, children, disabled, type = 'button', ...rest }: Look & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={style({ look, size }, className)} {...rest}>
      {busy ? <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export function ButtonLink({ look, size, icon, className, children, href, external }: Look & { href: string; className?: string; children: ReactNode; external?: boolean }) {
  const props = { className: style({ look, size }, className) };
  return external ? (
    <a href={href} target="_blank" rel="noreferrer" {...props}>{icon}{children}</a>
  ) : (
    <Link href={href} {...props}>{icon}{children}</Link>
  );
}

/** Icon only, so it always needs a name for screen readers. */
export function IconButton({ label, className, children, ...rest }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} className={cn('grid size-9 shrink-0 place-items-center rounded-md text-slate transition-colors hover:bg-mist hover:text-ink [&_svg]:size-[18px]', className)} {...rest}>
      {children}
    </button>
  );
}
