import { useEffect, useState } from 'react';
import { ExternalLink, Network } from 'lucide-react';

import type { Plan } from './selection.ts';

type Props = { ids: string[]; disabled: boolean; review?: boolean; plan?: Plan };

export function MapButton({ ids, disabled, review = false, plan }: Props) {
  const [error, setError] = useState(false);
  const [token] = useState(() => crypto.randomUUID());
  const comparing = !!plan;
  useEffect(() => {
    if (!comparing) return;
    const channel = new BroadcastChannel(token);
    return () => {
      channel.postMessage(null);
      channel.close();
    };
  }, [token, comparing]);
  useEffect(() => {
    if (!plan) return;
    const channel = new BroadcastChannel(token);
    channel.onmessage = ({ data }) => {
      if (data === 'ready') channel.postMessage(plan);
    };
    channel.postMessage(plan);
    return () => channel.close();
  }, [plan, token]);
  async function open() {
    setError(false);
    try {
      const hash = (plan ? 'compare/' + token + '/' : review ? 'review/' : '') + ids.join(',');
      await chrome.tabs.create({ url: chrome.runtime.getURL('map.html') + '#' + hash });
    } catch {
      setError(true);
    }
  }
  return (
    <>
      <button
        className={review ? 'review-map-button' : 'primary'}
        disabled={disabled || !ids.length}
        title={review ? '선택한 기록을 새 탭에서 보기' : '새 탭에서 지식 지도 열기'}
        onClick={open}
      >
        <Network />
        {plan ? '선별 전후 지도 비교' : '지도 보기'}
        <ExternalLink />
      </button>
      {error && <p role="alert">지도를 열지 못했습니다. 다시 시도해 주세요.</p>}
    </>
  );
}
