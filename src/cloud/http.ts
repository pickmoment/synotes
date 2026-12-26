export const filename = 'synotes-backup.json';
export const missing = '이 계정에 저장된 백업이 없습니다.';
export const loginError = '인증에 실패했습니다. 다시 로그인해 주세요.';

export async function request(url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(90_000), ...init }).catch(() => {
    throw new Error('클라우드에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.');
  });
  if (response.ok) return response;
  if (response.status === 401) throw new Error(loginError);
  if (response.status === 403) throw new Error('계정의 파일 접근 권한과 저장 공간을 확인해 주세요.');
  if (response.status === 409) {
    const conflict = await response.json().catch(() => null);
    if (conflict?.error_summary?.startsWith('path/not_found')) throw new Error(missing);
  }
  throw new Error(`클라우드 요청에 실패했습니다. 잠시 후 다시 시도해 주세요. (HTTP ${response.status})`);
}
