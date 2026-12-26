import { createHash } from 'node:crypto';
import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import type { Plugin } from 'vite';

export function precache(dropbox: boolean): Plugin {
  let outputDir: string;
  return {
    name: 'synotes-precache',
    apply: 'build',
    configResolved(config) {
      outputDir = resolve(config.root, config.build.outDir);
    },
    async writeBundle() {
      if (!dropbox) await rm(resolve(outputDir, 'oauth.html'), { force: true });
      const entries = await readdir(outputDir, { recursive: true, withFileTypes: true });
      const files = entries
        .filter((entry) => entry.isFile())
        .map((entry) => {
          return relative(outputDir, resolve(entry.parentPath, entry.name)).replaceAll('\\', '/');
        })
        .filter((path) => !/^(?:sw\.js$|oauth(?:\.html$|\/)|api(?:$|\/))/.test(path))
        .sort();

      const worker = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(worker);
      for (const file of files) {
        const digest = createHash('sha256')
          .update(await readFile(resolve(outputDir, file)))
          .digest();
        hash.update(file).update('\0').update(digest);
      }
      const version = hash.digest('hex').slice(0, 24);
      await writeFile(
        resolve(outputDir, 'sw.js'),
        [
          `const version = ${JSON.stringify(version)};`,
          `const files = ${JSON.stringify(files)};`,
          worker,
        ].join('\n'),
      );
    },
  };
}
