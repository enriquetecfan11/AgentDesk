'use client';

import { PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useMediaQuery } from '@/hooks/use-media-query';
import { useStored } from '@/hooks/use-stored';
import { cn } from '@/lib/utils';

/** True on screens wide enough for side panels. The server assumes it is. */
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia('(min-width: 1024px)');
      media.addEventListener('change', notify);
      return () => media.removeEventListener('change', notify);
    },
    () => window.matchMedia('(min-width: 1024px)').matches,
    () => true,
  );
}

const TOGGLE_EVENT = 'agentdesk:panel-toggle';

/** Folds or unfolds a panel (or opens its sheet) from a keyboard shortcut. */
export function togglePanel(id: string) {
  window.dispatchEvent(new CustomEvent(TOGGLE_EVENT, { detail: id }));
}

/**
 * A column that can be resized (drag or arrow keys) and folded away. Width and
 * state are remembered. On narrow screens it becomes a sheet the parent opens.
 */
export function Panel({
  id,
  label,
  side,
  initialWidth,
  min = 200,
  max = 480,
  foldBelow = 0,
  open,
  onOpenChange,
  onClose,
  reveal,
  className,
  children,
}: {
  id: string;
  label: string;
  side: 'left' | 'right';
  initialWidth: number;
  min?: number;
  max?: number;
  /** Without a remembered choice, starts folded on screens narrower than this. */
  foldBelow?: number;
  /** Only for narrow screens. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** For a panel the parent shows and hides: its button closes it instead of folding. */
  onClose?: () => void;
  /** Unfolds the panel every time this value changes. */
  reveal?: string;
  className?: string;
  children: ReactNode;
}) {
  const wide = useWideScreen();
  const [width, setWidth] = useStored(`agentdesk:panel:${id}:width`, initialWidth);
  const [choice, setFolded] = useStored<boolean | null>(`agentdesk:panel:${id}:folded`, null);
  const small = useMediaQuery(`(max-width: ${foldBelow - 1}px)`);
  const folded = !onClose && (choice ?? small);
  const clamp = (value: number) => Math.min(max, Math.max(min, value));

  useEffect(() => {
    if (reveal !== undefined) setFolded(false);
  }, [reveal, setFolded]);

  useEffect(() => {
    const toggle = (event: Event) => {
      if (onClose || (event as CustomEvent<string>).detail !== id) return;
      if (wide) setFolded(!folded);
      else onOpenChange(!open);
    };
    window.addEventListener(TOGGLE_EVENT, toggle);
    return () => window.removeEventListener(TOGGLE_EVENT, toggle);
  }, [id, wide, folded, open, onOpenChange, onClose, setFolded]);

  if (!wide) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side={side} className="w-[85vw] max-w-sm overflow-y-auto p-0 pt-10">
          <SheetTitle className="sr-only">{label}</SheetTitle>
          {children}
        </SheetContent>
      </Sheet>
    );
  }

  const Fold = side === 'left' ? PanelLeftClose : PanelRightClose;
  const Unfold = side === 'left' ? PanelLeftOpen : PanelRightOpen;
  const border = side === 'left' ? 'border-r' : 'border-l';

  if (folded) {
    return (
      <div className={cn('flex shrink-0 flex-col items-center border-border py-2', border)}>
        <Button
          variant="ghost"
          size="icon"
          className="size-control text-muted-foreground"
          onClick={() => setFolded(false)}
          aria-label={`Mostrar ${label}`}
          title={`Mostrar ${label}`}
        >
          <Unfold className="size-4" />
        </Button>
      </div>
    );
  }

  function drag(event: React.PointerEvent) {
    event.preventDefault();
    const start = event.clientX;
    const from = width;
    const move = (next: PointerEvent) =>
      setWidth(clamp(from + (side === 'left' ? 1 : -1) * (next.clientX - start)));
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }

  return (
    <div
      className={cn('relative flex min-h-0 shrink-0 flex-col border-border', border, className)}
      style={{ width }}
    >
      <div className={cn('flex px-1 pt-1', side === 'left' ? 'justify-end' : 'justify-start')}>
        <Button
          variant="ghost"
          size="icon"
          className="size-6 text-muted-foreground"
          onClick={onClose ?? (() => setFolded(true))}
          aria-label={`${onClose ? 'Cerrar' : 'Plegar'} ${label}`}
          title={`${onClose ? 'Cerrar' : 'Plegar'} ${label}`}
        >
          <Fold className="size-3.5" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Ancho de ${label}`}
        aria-valuenow={width}
        aria-valuemin={min}
        aria-valuemax={max}
        tabIndex={0}
        onPointerDown={drag}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0;
          if (step) setWidth(clamp(width + (side === 'left' ? step : -step)));
        }}
        className={cn(
          'absolute inset-y-0 w-1.5 cursor-col-resize touch-none hover:bg-border focus-visible:bg-ring focus-visible:outline-none',
          side === 'left' ? '-right-1 z-10' : '-left-1 z-10',
        )}
      />
    </div>
  );
}
