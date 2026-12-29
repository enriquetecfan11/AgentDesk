import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// The custom tokens of tailwind.config.ts, so that a later class still wins over them.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['3xs', '2xs', 'ui'],
      spacing: ['control-sm', 'control', 'control-lg', 'control-xl', 'control-touch', 'gutter', 'card'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
