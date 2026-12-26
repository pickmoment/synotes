import { useEffect, useRef, useState } from 'react';
import { Radio, X } from 'lucide-react';
import { defaultSpread, parseSpread, percentage, type SpreadSettings } from './activation.ts';
import './spread.css';

const key = 'synotes.map.spread.v1';
export function useSpreadSettings() {
  const [settings, set] = useState(() => {
    try {
      return parseSpread(localStorage.getItem(key));
    } catch {
      return defaultSpread;
    }
  });
  const [temporary, mark] = useState(false);
  function change(next: SpreadSettings) {
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      mark(false);
    } catch {
      mark(true);
    }
  }
  return { settings, change, temporary };
}

export function SpreadControl({ settings, change, temporary }: ReturnType<typeof useSpreadSettings>) {
  const [open, toggle] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const { enabled, depth, decay, weighted, percentages } = settings;
  function close() {
    toggle(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      const target = e.target as Node;
      if (!trigger.current?.contains(target) && !panel.current?.contains(target)) toggle(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.isComposing) {
        e.stopPropagation();
        e.preventDefault();
        close();
      }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open]);
  return (
    <>
      <button
        ref={trigger}
        className="spread-trigger"
        aria-label="활성화 확산 설정"
        title={enabled ? '활성화 확산 · ' + depth + '단계' : '활성화 확산 설정'}
        aria-expanded={open}
        data-enabled={enabled}
        onClick={() => toggle(!open)}
      >
        <Radio />
        <span>확산</span>
      </button>
      {open && (
        <section className="spread-panel" ref={panel} aria-label="활성화 확산">
          <div className="row between">
            <h2>활성화 확산</h2>
            <button className="icon" aria-label="확산 설정 닫기" onClick={close}>
              <X />
            </button>
          </div>
          <p>
            노드를 가리키거나 선택하면 연결을 따라 주변 개념이 강조됩니다. 숫자는 시작 노드를 100%로 둔 상대
            강도입니다.
          </p>
          <label className="spread-enable">
            활성화 확산 사용
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => change({ ...settings, enabled: e.target.checked })}
            />
          </label>
          <fieldset disabled={!enabled}>
            <label>
              확산 단계 <strong>{depth}단계</strong>
              <input
                type="range"
                aria-label="확산 단계"
                min="1"
                max="5"
                value={depth}
                onChange={(e) => change({ ...settings, depth: e.target.valueAsNumber })}
              />
            </label>
            <label>
              단계별 감소율 <strong>{decay}%</strong>
              <input
                type="range"
                aria-label="단계별 감소율"
                min="10"
                max="80"
                step="10"
                value={decay}
                aria-valuetext={decay + '%'}
                onChange={(e) => change({ ...settings, decay: e.target.valueAsNumber })}
              />
            </label>
            <div className="spread-example" aria-label="한 번씩 연결된 경우의 단계별 강도">
              {Array.from({ length: depth + 1 }, (_, i) => {
                const strength = (1 - decay / 100) ** i;
                return (
                  <span key={i}>
                    <i
                      style={{
                        opacity: 0.16 + 0.84 * strength,
                        transform: 'scale(' + (0.55 + 0.45 * strength) + ')',
                      }}
                    />
                    {percentage(strength)}
                  </span>
                );
              })}
            </div>
            <label>
              <input
                type="checkbox"
                checked={weighted}
                onChange={(e) => change({ ...settings, weighted: e.target.checked })}
              />
              연결 빈도 반영
            </label>
            <p>
              위 예시는 한 번씩 연결된 경우입니다. 빈도를 반영하면 자주 함께 입력한 개념 사이에서 강도가 덜
              줄어듭니다.
            </p>
            <label>
              <input
                type="checkbox"
                checked={percentages}
                onChange={(e) => change({ ...settings, percentages: e.target.checked })}
              />
              노드에 강도 표시
            </label>
          </fieldset>
          <div className="row between">
            <small>{temporary ? '설정을 저장하지 못했어요' : '이 브라우저에 자동 저장'}</small>
            <button className="spread-reset" onClick={() => change(defaultSpread)}>
              기본값 복원
            </button>
          </div>
        </section>
      )}
    </>
  );
}
