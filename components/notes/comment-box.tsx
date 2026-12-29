'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

/** A person's note to the agent. */
export function CommentBox({
  onComment,
}: {
  onComment: (body: string) => Promise<boolean>;
}) {
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <div className="space-y-1.5">
      <Textarea
        value={comment}
        onChange={(event) => setComment(event.target.value)}
        rows={2}
        maxLength={4000}
        placeholder="Comentario para el agente"
        aria-label="Comentario de revisión"
        className="text-xs"
      />
      <Button
        size="sm"
        variant="outline"
        className="h-control-sm text-2xs"
        disabled={busy || !comment.trim()}
        onClick={async () => {
          setBusy(true);
          if (await onComment(comment.trim())) setComment('');
          setBusy(false);
        }}
      >
        Comentar
      </Button>
    </div>
  );
}
