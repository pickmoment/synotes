import { analysisLicenses } from '../shared/build/analysisLicenses.ts';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { defineConfig } from 'vite';

const require = createRequire(import.meta.url);

export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: { panel: 'index.html', map: 'map.html', background: 'src/background.ts' },
      output: { entryFileNames: '[name].js' },
    },
  },
  plugins: [
    analysisLicenses(),
    {
      name: 'bundle-extension-assets',
      generateBundle() {
        // Chrome injects classic scripts in the isolated world, without a module loader.
        for (const fileName of ['Readability.js', 'LICENSE.md']) {
          const source = readFileSync(require.resolve('@mozilla/readability/' + fileName));
          this.emitFile({ type: 'asset', fileName, source });
        }
      },
    },
  ],
});
