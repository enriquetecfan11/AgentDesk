'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const NONE = '__none__';

/** A compact select whose empty option means "no value". */
export function FilterSelect({
  label,
  empty,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  empty: string;
  value: string | null | undefined;
  options: { value: string; label: string }[];
  disabled?: boolean;
  onChange: (value: string | null) => void;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-2xs text-muted-foreground">{label}</span>
      <Select
        disabled={disabled}
        value={value || NONE}
        onValueChange={(next) => onChange(next === NONE ? null : next)}
      >
        <SelectTrigger className="h-control w-full text-xs" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE} className="text-xs">
            {empty}
          </SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="text-xs">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
