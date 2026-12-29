import Link from 'next/link';

import { EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';

export default function AppNotFound() {
  return (
    <EmptyState
      title="No encontrado"
      description="Puede que se haya eliminado o que el enlace no sea correcto."
      action={
        <Button asChild size="sm" variant="outline">
          <Link href="/">Ir a Inicio</Link>
        </Button>
      }
      className="h-full"
    />
  );
}
