import { cloudIds } from './settings.ts';

export type Provider = {
  id: 'drive' | 'dropbox';
  name: string;
  configured: boolean;
  backup: (json: string) => Promise<void>;
  restore: () => Promise<string>;
};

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
  async function connect(appKey: string) {
    checkSettings(appKey);
    // Open before the module load and PKCE digest consume the user gesture.
    const popup = window.open('about:blank', '_blank', 'popup,width=560,height=700');
    if (!popup) throw new Error('Dropbox 로그인 팝업을 허용하고 다시 눌러 주세요.');
    try {
      popup.opener = null;
      return { popup, dropbox: await import('./dropbox.ts') };
    } catch {
      popup.close();
      throw new Error('Dropbox 연결 모듈을 불러올 수 없습니다. 새로고침 후 다시 시도해 주세요.');
    }
  }
  providers.push({
    id: 'dropbox',
    name: 'Dropbox',
    get configured() {
      return Boolean(cloudIds().dropbox);
    },
    async backup(json) {
      const appKey = cloudIds().dropbox;
      const { popup, dropbox } = await connect(appKey);
      return dropbox.backup(appKey, popup, json);
    },
    async restore() {
      const appKey = cloudIds().dropbox;
      const { popup, dropbox } = await connect(appKey);
      return dropbox.restore(appKey, popup);
    },
  });
}
