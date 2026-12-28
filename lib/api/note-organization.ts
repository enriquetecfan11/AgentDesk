import 'server-only';

import { HttpError, parseJson } from '@/lib/api/http';
import * as organisation from '@/lib/domain/note-organization';
import { HUMAN_VIEWER } from '@/lib/domain/note-access';
import {
  noteCategorySchema,
  noteFolderSchema,
  noteTagSchema,
  noteTemplateSchema,
} from '@/lib/validation';

/** The four structures behind one pair of routes. A person only. */
export function organisationKind(kind: string) {
  switch (kind) {
    case 'folders':
      return {
        create: async (request: Request) =>
          organisation.createFolder(HUMAN_VIEWER, await parseJson(request, noteFolderSchema)),
        update: async (request: Request, id: string) =>
          organisation.updateFolder(
            HUMAN_VIEWER,
            id,
            await parseJson(request, noteFolderSchema.partial()),
          ),
        remove: (id: string) => organisation.deleteFolder(HUMAN_VIEWER, id),
      };
    case 'categories':
      return {
        create: async (request: Request) =>
          organisation.createCategory(HUMAN_VIEWER, await parseJson(request, noteCategorySchema)),
        update: async (request: Request, id: string) =>
          organisation.updateCategory(
            HUMAN_VIEWER,
            id,
            await parseJson(request, noteCategorySchema.partial()),
          ),
        remove: (id: string) => organisation.deleteCategory(HUMAN_VIEWER, id),
      };
    case 'tags':
      return {
        create: async (request: Request) =>
          organisation.saveTag(HUMAN_VIEWER, null, await parseJson(request, noteTagSchema)),
        update: async (request: Request, id: string) =>
          organisation.saveTag(HUMAN_VIEWER, id, await parseJson(request, noteTagSchema.partial())),
        remove: (id: string) => organisation.deleteTag(HUMAN_VIEWER, id),
      };
    case 'templates':
      return {
        create: async (request: Request) =>
          organisation.createTemplate(HUMAN_VIEWER, await parseJson(request, noteTemplateSchema)),
        update: async (request: Request, id: string) =>
          organisation.updateTemplate(
            HUMAN_VIEWER,
            id,
            // Without the default, so a rename does not blank the body.
            await parseJson(
              request,
              noteTemplateSchema.partial().extend({
                contentMd: noteTemplateSchema.shape.contentMd.unwrap().optional(),
              }),
            ),
          ),
        remove: (id: string) => organisation.deleteTemplate(HUMAN_VIEWER, id),
      };
    default:
      throw new HttpError(404, 'No existe');
  }
}
