import { useId, useRef, useState, type ReactNode } from 'react';
import { calmMotion } from '../lib/prefs';
import { enter } from '../motion/kinetic';

export type AccItem = { q: string; a: ReactNode; id?: string };

function Item({ item, open, onToggle }: { item: AccItem; open: boolean; onToggle: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const uid = useId();
  // The height changes in one step (animating it would lay out the page on every frame); the answer fades in.
  const toggle = () => {
    const inner = panel.current?.firstElementChild;
    if (!open && inner && !calmMotion()) enter(inner, 0, 8);
    onToggle();
  };
  return (
    <div className="acc-item" data-open={open} id={item.id}>
      <h3>
        <button type="button" className="acc-trigger" aria-expanded={open} aria-controls={`${uid}-p`} id={`${uid}-b`} onClick={toggle}>
          <span>{item.q}</span>
          <span className="acc-icon" aria-hidden="true" />
        </button>
      </h3>
      <div className="acc-panel" id={`${uid}-p`} role="region" aria-labelledby={`${uid}-b`} ref={panel} inert={!open ? true : undefined} style={{ height: open ? 'auto' : 0 }}>
        <div className="acc-panel-inner">{item.a}</div>
      </div>
    </div>
  );
}

export function Accordion({ items, initial = -1 }: { items: AccItem[]; initial?: number }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set(initial >= 0 ? [initial] : []));
  return (
    <div className="acc">
      {items.map((item, i) => (
        <Item
          key={item.q}
          item={item}
          open={open.has(i)}
          onToggle={() =>
            setOpen((prev) => {
              const next = new Set(prev);
              if (next.has(i)) next.delete(i);
              else next.add(i);
              return next;
            })
          }
        />
      ))}
    </div>
  );
}
