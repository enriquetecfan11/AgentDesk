import { Loader2, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * Empty, loading and error states (docs/DESIGN-SYSTEM.md).
 *
 * - `page`: a whole screen or pane.
 * - `panel`: the centred body of a titled block.
 * - `compact`: a row of a dense panel or list.
 * - `inline`: bare text; the caller decides the padding.
 */
export type StateVariant = 'page' | 'panel' | 'compact' | 'inline';

const SMALL: Record<Exclude<StateVariant, 'page'>, string> = {
  panel: 'justify-center px-gutter py-6 text-center',
  compact: 'px-gutter py-2',
  inline: '',
};

/** Nothing to show: says what is missing and, when there is one, the way out. */
export function EmptyState({
  variant = 'page',
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  variant?: StateVariant;
  icon?: LucideIcon;
  title: ReactNode;
  /** `page` only. */
  description?: ReactNode;
  /** `page` only. */
  action?: ReactNode;
  className?: string;
}) {
  if (variant !== 'page') {
    return (
      <p className={cn('text-xs text-muted-foreground', SMALL[variant], className)}>{title}</p>
    );
  }

  return (
    <div
      className={cn(
        'grid place-items-center px-6 py-14 text-center animate-in fade-in-0',
        className,
      )}
    >
      <div className="max-w-md space-y-2">
        {Icon && <Icon className="mx-auto size-5 text-muted-foreground" aria-hidden />}
        <h2 className="text-sm font-medium">{title}</h2>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
        {action && <div className="flex flex-wrap justify-center gap-2 pt-1">{action}</div>}
      </div>
    </div>
  );
}

/** The one way of saying that something is on its way. */
export function Loading({
  variant = 'inline',
  label = 'Cargando…',
  className,
}: {
  variant?: Exclude<StateVariant, 'page'>;
  label?: string;
  className?: string;
}) {
  return (
    <p
      role="status"
      className={cn(
        'flex items-center gap-1.5 text-xs text-muted-foreground',
        SMALL[variant],
        className,
      )}
    >
      <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
      {label}
    </p>
  );
}

export function ErrorState({
  variant = 'page',
  message,
  onRetry,
  className,
}: {
  variant?: StateVariant;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  if (variant !== 'page') {
    return (
      <p role="alert" className={cn('text-xs text-destructive', SMALL[variant], className)}>
        {message}
        {onRetry && (
          <button type="button" className="ml-1 underline underline-offset-2" onClick={onRetry}>
            Reintentar
          </button>
        )}
      </p>
    );
  }

  return (
    <div role="alert" className={cn('grid place-items-center px-6 py-10 text-center', className)}>
      <div className="max-w-md space-y-2">
        <TriangleAlert className="mx-auto size-5 text-destructive" aria-hidden />
        <p className="break-words text-sm text-destructive">{message}</p>
        {onRetry && (
          <Button size="sm" variant="outline" className="h-control text-xs" onClick={onRetry}>
            Reintentar
          </Button>
        )}
      </div>
    </div>
  );
}
