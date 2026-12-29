'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/states';
import { ConfirmButton } from '@/components/notes/confirm-button';
import { FilterSelect } from '@/components/notes/filter-select';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import type { NoteOrganizationDTO, NoteTemplateDTO } from '@/lib/types';

const KINDS = {
  folders: { label: 'Carpetas', remove: 'Las notas se quedan sin carpeta.' },
  categories: { label: 'Categorías', remove: 'Sus notas y plantillas se quedan sin categoría.' },
  tags: { label: 'Etiquetas', remove: 'Se quitará de todas las notas, junto con sus alias.' },
  templates: { label: 'Plantillas', remove: 'Las notas ya creadas no cambian.' },
};
type Kind = keyof typeof KINDS;

type Form = {
  id: string | null;
  name: string;
  parentId: string | null;
  aliases: string;
  categoryId: string | null;
  contentMd: string;
};
const EMPTY: Form = {
  id: null,
  name: '',
  parentId: null,
  aliases: '',
  categoryId: null,
  contentMd: '',
};

/** Folders, categories, tags and templates. Only a person gets here. */
export function OrganizationDialog({
  open,
  onOpenChange,
  organization,
  onChanged,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organization: NoteOrganizationDTO;
  onChanged: () => Promise<void>;
}) {
  const [kind, setKind] = useState<Kind>('folders');
  const [form, setForm] = useState<Form>(EMPTY);
  const [busy, setBusy] = useState(false);
  const patch = (next: Partial<Form>) => setForm((current) => ({ ...current, ...next }));

  const items: { id: string; label: string }[] =
    kind === 'folders'
      ? organization.folders.map((folder) => ({ id: folder.id, label: folder.path }))
      : kind === 'tags'
        ? organization.tags.map((tag) => ({
            id: tag.id,
            label: tag.aliases.length ? `${tag.name} (${tag.aliases.join(', ')})` : tag.name,
          }))
        : organization[kind].map((item) => ({ id: item.id, label: item.name }));

  async function run(task: () => Promise<unknown>) {
    setBusy(true);
    try {
      await task();
      await onChanged();
      setForm(EMPTY);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = {
      name: form.name,
      ...(kind === 'folders' ? { parentId: form.parentId } : {}),
      ...(kind === 'tags'
        ? { aliases: form.aliases.split(',').map((alias) => alias.trim()).filter(Boolean) }
        : {}),
      ...(kind === 'templates'
        ? { categoryId: form.categoryId, contentMd: form.contentMd }
        : {}),
    };
    const url = `/api/notes/organization/${kind}`;
    void run(() => (form.id ? api.patch(`${url}/${form.id}`, body) : api.post(url, body)));
  }

  async function edit(id: string) {
    const folder = organization.folders.find((item) => item.id === id);
    const tag = organization.tags.find((item) => item.id === id);
    const category = organization.categories.find((item) => item.id === id);

    if (kind === 'folders' && folder) {
      setForm({ ...EMPTY, id, name: folder.name, parentId: folder.parentId });
    } else if (kind === 'tags' && tag) {
      setForm({ ...EMPTY, id, name: tag.name, aliases: tag.aliases.join(', ') });
    } else if (kind === 'categories' && category) {
      setForm({ ...EMPTY, id, name: category.name });
    } else if (kind === 'templates') {
      try {
        const { item } = await api.get<{ item: NoteTemplateDTO & { contentMd: string } }>(
          `/api/notes/organization/templates/${id}`,
        );
        setForm({
          ...EMPTY,
          id,
          name: item.name,
          categoryId: item.categoryId,
          contentMd: item.contentMd,
        });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'No se pudo cargar la plantilla');
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Organizar el conocimiento</DialogTitle>
          <DialogDescription>Los agentes pueden usar estas estructuras, no cambiarlas.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-1">
          {(Object.keys(KINDS) as Kind[]).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={kind === value ? 'secondary' : 'ghost'}
              className="h-control-sm text-xs"
              onClick={() => {
                setKind(value);
                setForm(EMPTY);
              }}
            >
              {KINDS[value].label}
            </Button>
          ))}
        </div>

        {items.length === 0 ? (
          <EmptyState variant="inline" title={<>Todavía no hay {KINDS[kind].label.toLowerCase()}.</>} />
        ) : (
          <ul className="max-h-48 overflow-y-auto">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-1 text-sm">
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-control-sm"
                  aria-label={`Editar ${item.label}`}
                  onClick={() => void edit(item.id)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <ConfirmButton
                  title={`¿Eliminar «${item.label}»?`}
                  description={KINDS[kind].remove}
                  action="Eliminar"
                  onConfirm={() =>
                    void run(() => api.del(`/api/notes/organization/${kind}/${item.id}`))
                  }
                >
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-control-sm text-muted-foreground hover:text-destructive"
                    aria-label={`Eliminar ${item.label}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </ConfirmButton>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submit} className="space-y-2 border-t border-border pt-3">
          <p className="text-xs font-medium">{form.id ? 'Editar' : 'Añadir'}</p>
          <Input
            value={form.name}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder="Nombre"
            aria-label="Nombre"
            required
            className="h-control text-xs"
          />
          {kind === 'folders' && (
            <FilterSelect
              label="Dentro de"
              empty="Raíz"
              value={form.parentId}
              options={organization.folders
                .filter((folder) => folder.id !== form.id)
                .map((folder) => ({ value: folder.id, label: folder.path }))}
              onChange={(parentId) => patch({ parentId })}
            />
          )}
          {kind === 'tags' && (
            <Input
              value={form.aliases}
              onChange={(event) => patch({ aliases: event.target.value })}
              placeholder="Alias separados por comas"
              aria-label="Alias"
              className="h-control text-xs"
            />
          )}
          {kind === 'templates' && (
            <>
              <FilterSelect
                label="Categoría"
                empty="Sin categoría"
                value={form.categoryId}
                options={organization.categories.map((category) => ({
                  value: category.id,
                  label: category.name,
                }))}
                onChange={(categoryId) => patch({ categoryId })}
              />
              <Textarea
                value={form.contentMd}
                onChange={(event) => patch({ contentMd: event.target.value })}
                rows={8}
                placeholder="Markdown. {{titulo}} y {{fecha}} se sustituyen al crear."
                aria-label="Contenido de la plantilla"
                className="font-mono text-xs"
              />
            </>
          )}
          <div className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={busy || !form.name.trim()}>
              {form.id ? 'Guardar' : 'Añadir'}
            </Button>
            {form.id && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setForm(EMPTY)}>
                Cancelar
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
