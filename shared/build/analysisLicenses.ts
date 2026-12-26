import { dirname, resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
const require = createRequire(import.meta.url);
export function analysisLicenses(): Plugin {
  return {
    name: 'synotes-analysis-licenses',
    generateBundle() {
      const garu = resolve(dirname(require.resolve('garu-ko')), '..');
      const notices = [
        'LICENSE',
        'NOTICE',
        'models/NOTICE.md',
        'models/bulk-provenance.json',
        ...readdirSync(resolve(garu, 'models/licenses')).map((name) => 'models/licenses/' + name),
      ];
      for (const file of notices) {
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/garu-ko/' + file,
          source: readFileSync(resolve(garu, file)),
        });
      }
      for (const name of ['compromise', 'efrt', 'suffix-thumb']) {
        const root = resolve(dirname(require.resolve(name)), name === 'compromise' ? '../..' : '..');
        this.emitFile({
          type: 'asset',
          fileName: 'licenses/' + name + '/LICENSE',
          source: readFileSync(resolve(root, 'LICENSE')),
        });
      }
    },
  };
}
