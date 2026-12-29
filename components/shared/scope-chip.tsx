import { X } from 'lucide-react';

/** A filter that arrived through a link, visible and removable. */
export function ScopeChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-border px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <span className="truncate">{label}</span>
      <X className="size-3 shrink-0" aria-hidden />
      <span className="sr-only">Quitar filtro</span>
    </button>
  );
}
