import { defineConfig } from 'vite';
import type { Plugin, UserConfig } from 'vite';
import { precache } from './build/precache.ts';
import { analysisLicenses } from '../shared/build/analysisLicenses.ts';

function synotesConfig(mode: string): UserConfig {
  const flags = {
    drive: mode !== 'local-only' && mode !== 'dropbox',
    dropbox: mode !== 'local-only' && mode !== 'drive',
  };

  const checkProviders: Plugin = {
    name: 'synotes-provider-build-check',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue;
        for (const [path, module] of Object.entries(item.modules)) {
          const provider = path.match(/\/src\/cloud\/(drive|dropbox)\.[jt]s$/)?.[1];
          if (
            (provider === 'drive' || provider === 'dropbox') &&
            !flags[provider] &&
            module.renderedLength > 0
          ) {
            this.error(`${item.fileName} contains the disabled ${provider} provider`);
          }
        }
      }
    },
  };

  return {
    appType: 'mpa',
    base: './',
    // The model and WASM URLs are relative to Garu's original module in dev.
    optimizeDeps: { exclude: ['garu-ko'] },
    define: {
      __DRIVE__: JSON.stringify(flags.drive),
      __DROPBOX__: JSON.stringify(flags.dropbox),
    },
    plugins: [checkProviders, analysisLicenses(), precache(flags.dropbox)],
  };
}

export default defineConfig(({ mode }) => synotesConfig(mode));
