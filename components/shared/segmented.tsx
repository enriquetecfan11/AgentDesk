'use client';

import { cn } from '@/lib/utils';

/** A row of exclusive filters with their counts; scrolls sideways on a narrow screen. */
export function Segmented({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; count?: number }[];
  onChange: (value: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex shrink-0 gap-px overflow-x-auto rounded-md border border-border p-px"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'flex-1 whitespace-nowrap rounded-sm px-2 py-1.5 text-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:py-1',
            value === option.value
              ? 'bg-muted font-medium'
              : 'text-muted-foreground hover:bg-muted/60',
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="ml-1 tabular-nums opacity-70">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
