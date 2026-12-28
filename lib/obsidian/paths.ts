/**
 * Which paths inside a vault AgentDesk may name. Pure.
 *
 * Everything hidden is off limits, which covers `.git`, `.obsidian`, `.trash`
 * and dotfiles; only Markdown files are ever read or written.
 */

export class SyncError extends Error {
  constructor(
    message: string,
    readonly code: 'path' | 'exists' | 'changed' | 'unavailable' | 'state' = 'state',
  ) {
    super(message);
    this.name = 'SyncError';
  }
}

const MAX_SEGMENT_BYTES = 200;
const MAX_PATH = 500;

function segmentProblem(segment: string): string | null {
  if (segment === '') return 'hay un tramo vacío';
  if (segment.startsWith('.')) return 'no se admiten archivos ni carpetas ocultos';
  // Characters Obsidian or other filesystems refuse, and control characters.
  if (/[\\:*?"<>|\u0000-\u001f\u007f]/.test(segment)) return 'hay caracteres no permitidos';
  if (/[. ]$/.test(segment)) return 'un nombre no puede acabar en punto o espacio';
  if (Buffer.byteLength(segment, 'utf8') > MAX_SEGMENT_BYTES) return 'un nombre es demasiado largo';
  return null;
}

/** A directory relative to the vault; `''` is its root. */
export function checkDirectory(directory: string): string {
  // Not normalised: an existing file is addressed by its exact name.
  const clean = directory.replace(/\/+$/, '');
  if (clean === '') return '';
  if (clean.length > MAX_PATH) throw new SyncError('Ruta demasiado larga', 'path');

  for (const segment of clean.split('/')) {
    const problem = segmentProblem(segment);
    if (problem) throw new SyncError(`Ruta no válida: ${problem}`, 'path');
  }
  return clean;
}

/** A file or folder of any type, never the vault's root. */
export function checkEntryPath(path: string): string {
  const clean = checkDirectory(path);
  if (!clean) throw new SyncError('Falta la ruta', 'path');
  return clean;
}

export function checkFilePath(path: string): string {
  const clean = checkDirectory(path);
  if (!/[^/]\.md$/i.test(clean)) throw new SyncError('La ruta debe ser un archivo .md', 'path');
  return clean;
}
