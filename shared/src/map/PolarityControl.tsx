import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Polarity } from '../index.ts';
import './polarity.css';

export function polarityShortcut(
  event: KeyboardEvent | ReactKeyboardEvent,
  select: (value: Polarity) => void,
) {
  if (
    event.defaultPrevented ||
    !event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    ('nativeEvent' in event ? event.nativeEvent : event).isComposing ||
    event.keyCode === 229
  )
    return;
  if (event.code !== 'Digit1' && event.code !== 'Digit2') return;
  event.preventDefault();
  select(event.code === 'Digit1' ? 'positive' : 'negative');
}

type Props = {
  value?: Polarity;
  select: (value: Polarity) => void;
  disabled?: boolean;
};

export function PolarityControl({ value, select, disabled }: Props) {
  return (
    <div
      className="polarity-control"
      role="group"
      aria-label="키워드 관계"
      onKeyDown={(e) => polarityShortcut(e, select)}
    >
      {(['positive', 'negative'] as const).map((sign, index) => {
        const label = index ? '반' : '정';
        const shortcut = 'Alt+' + (index + 1);
        return (
          <button
            type="button"
            key={sign}
            disabled={disabled}
            data-sign={sign}
            aria-pressed={value === sign}
            aria-keyshortcuts={shortcut}
            title={label + (index ? ' · 부정' : ' · 긍정') + ' (' + shortcut + ')'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => select(sign)}
          >
            {label}
            <kbd aria-hidden="true">{shortcut}</kbd>
          </button>
        );
      })}
    </div>
  );
}

export function RelationLabel({ polarity }: { polarity?: Polarity }) {
  if (!polarity) return null;
  return <span className={'relation-label ' + polarity}>{polarity === 'negative' ? '반' : '정'}</span>;
}
