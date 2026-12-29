import { Loader2, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Nothing to show: says what is missing and, when there is one, the way out. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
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
export function Loading({ label = 'Cargando…', className }: { label?: string; className?: string }) {
  return (
    <p
      role="status"
      className={cn('flex items-center gap-1.5 text-xs text-muted-foreground', className)}
    >
      <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
      {label}
    </p>
  );
}

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('grid place-items-center px-6 py-10 text-center', className)}>
      <div className="max-w-md space-y-2">
        <TriangleAlert className="mx-auto size-5 text-destructive" aria-hidden />
        <p className="break-words text-sm text-destructive">{message}</p>
        {onRetry && (
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={onRetry}>
            Reintentar
          </Button>
        )}
      </div>
    </div>
  );
}
