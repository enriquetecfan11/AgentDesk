/** A fictitious vault: folders, frontmatter, tags, wiki links and attachments. */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpZ9QAAAABJRU5ErkJggg==',
  'base64',
);

const AREAS = ['proyectos', 'diario', 'recursos', 'archive', 'inbox', 'quick'];

export const fixturePath = (index: number) =>
  `${AREAS[index % AREAS.length]}/tema-${index % 20}/Nota ${String(index).padStart(4, '0')}.md`;

export async function writeVault(root: string, count = 1000): Promise<void> {
  const made = new Set<string>();
  const put = async (relative: string, data: string | Buffer) => {
    const target = path.join(root, relative);
    const directory = path.dirname(target);
    if (!made.has(directory)) {
      await mkdir(directory, { recursive: true });
      made.add(directory);
    }
    await writeFile(target, data);
  };

  for (let index = 0; index < count; index += 1) {
    await put(
      fixturePath(index),
      [
        '---',
        `title: Nota ${index}`,
        `tags: [ficticia, grupo-${index % 7}]`,
        'plugin:',
        '  clave: valor   # no tocar',
        '---',
        '',
        `# Nota ${index}`,
        '',
        `Contenido ficticio número ${index} sobre ${index % 2 ? 'jardinería' : 'astronomía'} #area/${index % 5}`,
        `Sigue en [[Nota ${String((index + 1) % count).padStart(4, '0')}]].`,
        ...(index % 100 === 0 ? ['![[diagrama.png]]'] : []),
        '',
      ].join('\n'),
    );
  }
  await put('adjuntos/diagrama.png', PNG);
  await put('.obsidian/app.json', '{}');
  await put('.git/HEAD', 'ref: refs/heads/main\n');
}
