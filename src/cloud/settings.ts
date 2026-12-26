export type CloudIds = { drive: string; dropbox: string };
const storageKey = 'synotes.cloud.ids.v1';
export function defaultCloudIds(): CloudIds {
  return {
    drive: __DRIVE__ ? (import.meta.env?.VITE_GOOGLE_CLIENT_ID?.trim() ?? '') : '',
    dropbox: __DROPBOX__ ? (import.meta.env?.VITE_DROPBOX_APP_KEY?.trim() ?? '') : '',
  };
}

export function checkedIds(ids: CloudIds): CloudIds {
  const drive = ids.drive.trim(),
    dropbox = ids.dropbox.trim();
  if (drive && !/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(drive))
    throw Error(
      'Google 웹 애플리케이션의 클라이언트 ID를 확인해 주세요. .apps.googleusercontent.com으로 끝나야 합니다.',
    );
  if (dropbox && !/^[a-zA-Z0-9_-]{5,128}$/.test(dropbox))
    throw Error('Dropbox 앱 콘솔의 App key를 확인해 주세요.');
  return { drive, dropbox };
}

export function cloudIds(): CloudIds {
  const defaults = defaultCloudIds();
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return defaults;
    const ids = checkedIds({ ...defaults, ...JSON.parse(raw) });
    return { drive: __DRIVE__ ? ids.drive : '', dropbox: __DROPBOX__ ? ids.dropbox : '' };
  } catch {
    return defaults;
  }
}
export function storeCloudIds(input: CloudIds) {
  const ids = checkedIds(input);
  const defaults = defaultCloudIds();
  try {
    const overrides: Partial<CloudIds> = {};
    if (__DRIVE__ && ids.drive !== defaults.drive) overrides.drive = ids.drive;
    if (__DROPBOX__ && ids.dropbox !== defaults.dropbox) overrides.dropbox = ids.dropbox;
    if (Object.keys(overrides).length) localStorage.setItem(storageKey, JSON.stringify(overrides));
    else localStorage.removeItem(storageKey);
  } catch {
    throw Error('브라우저에서 연결 설정을 저장하지 못했습니다. 저장 공간과 사이트 권한을 확인하세요.');
  }
}
