'use client';

import { ErrorState } from '@/components/shared/states';

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState message="No se pudo mostrar esta pantalla." onRetry={reset} className="h-full" />;
}
