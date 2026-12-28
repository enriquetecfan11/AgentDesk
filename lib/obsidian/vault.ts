/**
 * The only code that touches a vault.
 *
 * No path component may be a symbolic link, writes are atomic, and nothing is
 * overwritten or removed unless its hash is the one the caller expects.
 */

import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  copyFile,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  rename,
  rmdir,
  unlink,
} from 'node:fs/promises';
import path from 'node:path';

import { sha256 } from './document';
import { checkDirectory, checkEntryPath, checkFilePath, SyncError } from './paths';

export type VaultId = 'main' | 'discarded';
export const VAULT_IDS: VaultId[] = ['main', 'discarded'];

export const MAX_FILE_BYTES = 1_000_000;
export const MAX_ATTACHMENT_BYTES = 10_000_000;

export type FileStat = { path: string; size: number; mtimeMs: number; ctimeMs: number };
export type FileContent = { text: string; hash: string };
export type EntryKind = 'note' | 'attachment' | 'folder';
export type EntryStat = FileStat & { kind: EntryKind };

const fold = (name: string) => name.normalize('NFC').toLowerCase();
const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

export class Vault {
  constructor(
    readonly id: VaultId,
    private readonly configuredRoot: string,
  ) {}

  /** The real root. Never created: a missing mount must not be replaced. */
  async root(): Promise<string> {
    try {
      const root = await realpath(this.configuredRoot);
      if ((await lstat(root)).isDirectory()) return root;
    } catch {
      // Reported below.
    }
    throw new SyncError(`El vault «${this.id}» no está disponible`, 'unavailable');
  }

  /** Absolute path of a file, walking down and refusing links and look-alikes. */
  private async locate(relative: string, createDirectories = false): Promise<string> {
    const segments = checkFilePath(relative).split('/');
    let current = await this.root();

    for (const [index, segment] of segments.entries()) {
      const last = index === segments.length - 1;
      const names = await readdir(current);
      const clash = names.find((name) => name !== segment && fold(name) === fold(segment));
      if (clash && !names.includes(segment)) {
        throw new SyncError(`«${segment}» choca con «${clash}», que ya existe`, 'exists');
      }
      current = path.join(current, segment);

      let stat;
      try {
        stat = await lstat(current);
      } catch (error) {
        if (!isMissing(error)) throw error;
        if (last) break;
        if (!createDirectories) return path.join(current, ...segments.slice(index + 1));
        await mkdir(current);
        continue;
      }

      if (stat.isSymbolicLink()) throw new SyncError('No se siguen enlaces simbólicos', 'path');
      if (last ? !stat.isFile() : !stat.isDirectory()) {
        throw new SyncError(`«${segment}» no es ${last ? 'un archivo' : 'una carpeta'}`, 'path');
      }
    }

    return current;
  }

  /** `null` when there is no such file. */
  async read(relative: string): Promise<FileContent | null> {
    const absolute = await this.locate(relative);
    let handle;
    try {
      handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
    } catch (error) {
      if (isMissing(error)) return null;
      throw error;
    }

    try {
      if ((await handle.stat()).size > MAX_FILE_BYTES) {
        throw new SyncError(`«${relative}» es demasiado grande`, 'path');
      }
      const bytes = await handle.readFile();
      let text: string;
      try {
        // Rewriting a file decoded with replacement characters would corrupt it.
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
      } catch {
        throw new SyncError(`«${relative}» no es UTF-8`, 'path');
      }
      return { text, hash: sha256(text) };
    } finally {
      await handle.close();
    }
  }

  /**
   * Absolute path of an existing file or folder of any kind, refusing links and
   * hidden names. `null` when it is not there.
   */
  private async entry(relative: string): Promise<{ absolute: string; directory: boolean } | null> {
    let current = await this.root();
    let directory = true;
    for (const segment of checkEntryPath(relative).split('/')) {
      if (!directory) return null;
      current = path.join(current, segment);
      let stat;
      try {
        stat = await lstat(current);
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
      if (stat.isSymbolicLink()) throw new SyncError('No se siguen enlaces simbólicos', 'path');
      directory = stat.isDirectory();
    }
    return { absolute: current, directory };
  }

  async exists(relative: string): Promise<'file' | 'folder' | null> {
    const found = await this.entry(relative);
    return found ? (found.directory ? 'folder' : 'file') : null;
  }

  /** The destination of a move: parents are made, a look-alike name refused. */
  private async destination(relative: string): Promise<string> {
    const clean = checkEntryPath(relative);
    let current = await this.root();
    const segments = clean.split('/');
    for (const [index, segment] of segments.entries()) {
      const names = await readdir(current);
      const clash = names.find((name) => name !== segment && fold(name) === fold(segment));
      if (clash && !names.includes(segment)) {
        throw new SyncError(`«${segment}» choca con «${clash}», que ya existe`, 'exists');
      }
      current = path.join(current, segment);
      if (index === segments.length - 1) {
        if (names.includes(segment)) throw new SyncError(`Ya existe «${clean}»`, 'exists');
      } else if (!names.includes(segment)) {
        await mkdir(current);
      } else if (!(await lstat(current)).isDirectory()) {
        // `lstat`: a link to a folder is not a folder here.
        throw new SyncError(`«${segment}» no es una carpeta`, 'path');
      }
    }
    return current;
  }

  async makeDirectory(relative: string): Promise<void> {
    const clean = checkDirectory(relative);
    if (!clean) throw new SyncError('Indica un nombre de carpeta', 'path');
    await mkdir(await this.destination(clean));
  }

  /** Moves a file of any kind without ever replacing another. */
  async moveFile(from: string, to: string): Promise<void> {
    const source = await this.entry(from);
    if (!source || source.directory) throw new SyncError(`«${from}» ya no está`, 'changed');
    const target = await this.destination(to);
    try {
      await link(source.absolute, target);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') throw new SyncError(`Ya existe «${to}»`, 'exists');
      if (code !== 'EPERM' && code !== 'ENOTSUP' && code !== 'EOPNOTSUPP') throw error;
      await copyFile(source.absolute, target, constants.COPYFILE_EXCL);
    }
    await unlink(source.absolute);
  }

  /** Moves a folder with everything in it, hidden files included. */
  async moveDirectory(from: string, to: string): Promise<void> {
    const source = await this.entry(from);
    if (!source?.directory) throw new SyncError(`«${from}» ya no está`, 'changed');
    if (fold(to).startsWith(`${fold(from)}/`)) {
      throw new SyncError('Una carpeta no puede moverse dentro de sí misma', 'path');
    }
    await rename(source.absolute, await this.destination(to));
  }

  /**
   * Deletes for good. A folder holding links or hidden entries is left alone:
   * they are not ours to destroy.
   */
  async destroy(relative: string): Promise<void> {
    const found = await this.entry(relative);
    if (!found) return;
    if (!found.directory) return unlink(found.absolute);

    const files: string[] = [];
    const folders: string[] = [];
    const visit = async (directory: string) => {
      folders.push(directory);
      for (const item of await readdir(directory, { withFileTypes: true })) {
        const absolute = path.join(directory, item.name);
        if (item.name.startsWith('.') || (!item.isFile() && !item.isDirectory())) {
          throw new SyncError(
            `«${relative}» contiene archivos ocultos o enlaces: bórrala desde el sistema`,
            'path',
          );
        }
        if (item.isDirectory()) await visit(absolute);
        else files.push(absolute);
      }
    };
    // Everything is checked before the first removal.
    await visit(found.absolute);
    for (const file of files) await unlink(file);
    for (const folder of folders.reverse()) await rmdir(folder);
  }

  /** The bytes of a file of any kind. */
  async readBytes(relative: string): Promise<Buffer> {
    const found = await this.entry(relative);
    if (!found || found.directory) throw new SyncError(`«${relative}» ya no está`, 'changed');
    const handle = await open(found.absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      if ((await handle.stat()).size > MAX_ATTACHMENT_BYTES) {
        throw new SyncError(`«${relative}» es demasiado grande para verlo aquí`, 'path');
      }
      return await handle.readFile();
    } finally {
      await handle.close();
    }
  }

  /** Every visible folder, note and attachment whose name we could write. */
  async walkAll(): Promise<EntryStat[]> {
    const root = await this.root();
    const found: EntryStat[] = [];

    const visit = async (directory: string, depth: number) => {
      if (depth > 20) return;
      for (const item of await readdir(path.join(root, directory), { withFileTypes: true })) {
        const relative = directory ? `${directory}/${item.name}` : item.name;
        if (!item.isDirectory() && !item.isFile()) continue;
        try {
          checkEntryPath(relative);
        } catch {
          continue;
        }
        const { size, mtimeMs, ctimeMs } = await lstat(path.join(root, relative));
        if (item.isDirectory()) {
          found.push({ path: relative, kind: 'folder', size: 0, mtimeMs: 0, ctimeMs: 0 });
          await visit(relative, depth + 1);
        } else {
          const kind = /\.md$/i.test(item.name) ? 'note' : 'attachment';
          found.push({ path: relative, kind, size, mtimeMs, ctimeMs });
        }
      }
    };

    await visit('', 0);
    return found;
  }

  private async temporary(target: string, text: string, mode: number): Promise<string> {
    // Hidden, so neither this scan nor Obsidian picks it up.
    const file = path.join(path.dirname(target), `.agentdesk-${randomUUID()}.tmp`);
    const handle = await open(file, 'wx', mode);
    try {
      await handle.writeFile(text, 'utf8');
      await handle.chmod(mode);
      await handle.sync();
    } finally {
      await handle.close();
    }
    return file;
  }

  /** Writes a new file; fails if anything is already there. */
  async create(relative: string, text: string): Promise<void> {
    const target = await this.locate(relative, true);
    const file = await this.temporary(target, text, 0o664);
    try {
      try {
        await link(file, target);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') throw new SyncError(`Ya existe «${relative}»`, 'exists');
        // Filesystems without hard links.
        if (code !== 'EPERM' && code !== 'ENOTSUP' && code !== 'EOPNOTSUPP') throw error;
        await copyFile(file, target, constants.COPYFILE_EXCL);
      }
    } finally {
      await unlink(file).catch(() => undefined);
    }
  }

  async overwrite(relative: string, text: string, expectedHash: string): Promise<void> {
    const target = await this.locate(relative);
    const mode = (await lstat(target)).mode & 0o777;
    const file = await this.temporary(target, text, mode);
    try {
      // Checked last, as close to the rename as possible.
      await this.expect(relative, expectedHash);
      await rename(file, target);
    } finally {
      await unlink(file).catch(() => undefined);
    }
  }

  /** Only for a move a person asked for. */
  async remove(relative: string, expectedHash: string): Promise<void> {
    await this.expect(relative, expectedHash);
    await unlink(await this.locate(relative));
  }

  private async expect(relative: string, hash: string): Promise<void> {
    if ((await this.read(relative))?.hash !== hash) {
      throw new SyncError(`«${relative}» cambió en el vault`, 'changed');
    }
  }

  /** Every visible Markdown file. Links and hidden entries are not entered. */
  async walk(): Promise<FileStat[]> {
    const root = await this.root();
    const found: FileStat[] = [];

    const visit = async (directory: string, depth: number) => {
      if (depth > 20) return;
      for (const entry of await readdir(path.join(root, directory), { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const relative = directory ? `${directory}/${entry.name}` : entry.name;
        if (entry.isDirectory()) await visit(relative, depth + 1);
        else if (entry.isFile() && /\.md$/i.test(entry.name)) {
          const { size, mtimeMs, ctimeMs } = await lstat(path.join(root, relative));
          found.push({ path: relative, size, mtimeMs, ctimeMs });
        }
      }
    };

    await visit('', 0);
    return found;
  }
}
