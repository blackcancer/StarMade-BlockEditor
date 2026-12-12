/** @fileoverview Desktop keyboard and pointer splitters for the two side panels. */
import { usePreference } from '../../hooks/usePreference.js';
import { useT } from '../../i18n/index.js';

/** Resize a panel within fixed bounds. CSS also caps widths on smaller desktops. */
export function Divider({ side }: { side: 'blocks' | 'properties' }) {
  const t = useT();
  const left = side === 'blocks';
  const min = left ? 220 : 350;
  const max = left ? 420 : 620;
  const initial = left ? 230 : 360;
  const [stored, save] = usePreference('be.width.' + side, String(initial));
  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  const width = clamp(Number(stored) || initial);
  const direction = left ? 1 : -1;
  return <div role="separator" aria-label={t.tools.resize + ' ' + t.mobile[side]} tabIndex={0}
    aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
    className="divider" ref={el => { el?.parentElement!.style.setProperty('--' + side, width + 'px'); }}
    onDoubleClick={() => save(String(initial))}
    onKeyDown={e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      save(String(clamp(width + direction * (e.key === 'ArrowLeft' ? -10 : 10))));
    }}
    onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
    onPointerMove={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const rect = e.currentTarget.parentElement!.getBoundingClientRect();
      save(String(clamp(Math.round(left ? e.clientX - rect.left : rect.right - e.clientX))));
    }} />;
}
