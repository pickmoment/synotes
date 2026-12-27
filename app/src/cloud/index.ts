import { cloudIds } from './settings.ts';
import type { DropboxOperation } from './dropbox.ts';

export type Provider = {
  name: string;
  configured: boolean;
} & (
  | { id: 'drive'; backup: (json: string) => Promise<void>; restore: () => Promise<string> }
  | { id: 'dropbox'; start: (operation: DropboxOperation) => Promise<void> }
);

export const providers: Provider[] = [];

function checkSettings(key: string) {
  if (!key) throw new Error('클라우드 연결 설정이 필요합니다.');
  if (!window.isSecureContext) throw new Error('HTTPS 또는 localhost에서 로그인해 주세요.');
}

if (__DRIVE__) {
  let drive: typeof import('./drive.ts') | undefined;
  providers.push({
    id: 'drive',
    name: 'Google Drive',
    get configured() {
      return Boolean(cloudIds().drive);
    },
    async backup(json) {
      const clientId = cloudIds().drive;
      checkSettings(clientId);
      drive ??= await import('./drive.ts');
      return drive.backup(clientId, json);
    },
    async restore() {
      const clientId = cloudIds().drive;
      checkSettings(clientId);
      drive ??= await import('./drive.ts');
      return drive.restore(clientId);
    },
  });
}

if (__DROPBOX__) {
  providers.push({
    id: 'dropbox',
    name: 'Dropbox',
    get configured() {
      return Boolean(cloudIds().dropbox);
    },
    async start(operation) {
      const appKey = cloudIds().dropbox;
      checkSettings(appKey);
      const dropbox = await import('./dropbox.ts');
      return dropbox.start(appKey, operation);
    },
  });
}

export async function completeDropbox(callback: URLSearchParams, backup: () => string) {
  if (__DROPBOX__) {
    const dropbox = await import('./dropbox.ts');
    return dropbox.complete(cloudIds().dropbox, callback, backup);
  }
  throw new Error('이 빌드에서는 Dropbox를 사용할 수 없습니다.');
}
