import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { FOCUS_AREA } from '../config/site';
import { areaMapsUrl, PLANNED_AREAS, searchAreas, type PlannedArea } from '../lib/locations';
import { Button, ButtonLink } from './Button';
import { Icon } from './Icon';

/**
 * Searchable list of planned areas (ARIA combobox with a listbox). The choice lives only in the open dashboard: it is
 * not stored, sent or put in the page address.
 */
export function AreaSelect({ selected, onSelect }: { selected: PlannedArea | null; onSelect: (a: PlannedArea | null) => void }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const blank = !text.trim();
  const found = searchAreas(text);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // On small screens the list can open behind the bottom tab bar (see scroll-margin in premium.css).
  useEffect(() => {
    if (open) list.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  // Scrolls the list only, never the page.
  useEffect(() => {
    const ul = list.current;
    const li = ul?.children[active] as HTMLElement | undefined;
    if (!open || !ul || !li) return;
    if (li.offsetTop < ul.scrollTop) ul.scrollTop = li.offsetTop;
    else if (li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop + li.offsetHeight - ul.clientHeight;
  }, [active, open]);

  const show = (at: number) => {
    setOpen(true);
    setActive(at);
  };
  const pick = (a: PlannedArea) => {
    onSelect(a);
    setText('');
    setOpen(false);
    setActive(-1);
    input.current?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      if (!found.length) return setOpen(true);
      if (!open || active < 0) return show(step > 0 ? 0 : found.length - 1);
      setActive((active + step + found.length) % found.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!open) show(blank ? -1 : 0);
      else if (found[active]) pick(found[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <section className="dash-card dash-wide area lg" data-open={open || undefined} data-reveal aria-labelledby={`${id}-h`}>
      <div className="dash-card-head">
        <h2 className="h3" id={`${id}-h`}>
          Planned focus area
        </h2>
        <span className="preview-tag">Not live yet</span>
      </div>
      <p className="muted" id={`${id}-about`}>
        Availability is not live yet. We are preparing the NEARVOLT EV network.
      </p>

      <div className="area-now" role="status">
        <Icon name="map-pin" />
        <p>
          <span className="muted small">Selected location</span>
          <strong>{selected ? `${selected.area}, ${selected.city}` : `No area selected. Showing ${FOCUS_AREA.name}.`}</strong>
        </p>
      </div>

      <div className="area-box" ref={box} onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
        <label className="afield" htmlFor={`${id}-q`}>
          <span>Search planned areas</span>
        </label>
        <div className="area-field afield">
          {/* No name, so the text can never be added to the page address. */}
          <input
            ref={input}
            id={`${id}-q`}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-activedescendant={open && found[active] ? `${id}-${active}` : undefined}
            aria-describedby={`${id}-about ${id}-hint`}
            autoComplete="off"
            spellCheck={false}
            maxLength={80}
            enterKeyHint="search"
            placeholder="Type an area name"
            value={text}
            onClick={() => !open && show(-1)}
            onChange={(e) => {
              setText(e.target.value);
              show(e.target.value.trim() ? 0 : -1);
            }}
            onKeyDown={onKeyDown}
          />
          <button
            type="button"
            className="area-toggle"
            tabIndex={-1}
            aria-label={open ? 'Hide planned areas' : 'Show all planned areas'}
            aria-expanded={open}
            aria-controls={`${id}-list`}
            onClick={() => {
              if (open) setOpen(false);
              else show(-1);
              input.current?.focus();
            }}
          >
            <Icon name="chevron-down" />
          </button>
        </div>
        <p className="fhelp" id={`${id}-hint`} role="status">
          {blank
            ? `Type an area name, or choose from ${PLANNED_AREAS.length} planned areas.`
            : found.length
              ? `${found.length} planned ${found.length === 1 ? 'area matches' : 'areas match'}.`
              : 'No planned area matches that name. Check the spelling, or clear the box to see every area.'}
        </p>
        <ul className="area-list" id={`${id}-list`} ref={list} tabIndex={-1} role="listbox" aria-label="Planned areas" hidden={!open || !found.length}>
          {found.map((a, i) => (
            <li
              key={`${a.city}/${a.area}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={a === selected}
              data-active={i === active || undefined}
              onMouseDown={(e) => e.preventDefault() /* keeps the text box in focus */}
              onClick={() => pick(a)}
            >
              <span>
                {a.area} <small>{a.city}</small>
              </span>
              {a === selected && <Icon name="check" />}
            </li>
          ))}
        </ul>
      </div>

      <div className="dash-actions">
        {selected && (
          <>
            <a className="btn btn-primary btn-sm" href={areaMapsUrl(selected)} target="_blank" rel="noopener noreferrer" aria-label={`Open ${selected.area}, ${selected.city} in Google Maps (opens in a new tab)`}>
              Open in Google Maps <Icon name="arrow-up-right" />
            </a>
            <Button
              type="button"
              variant="glass"
              size="sm"
              iconStart="x"
              onClick={() => {
                onSelect(null);
                input.current?.focus();
              }}
            >
              Clear selection
            </Button>
          </>
        )}
        <ButtonLink to="/#find" variant="glass" size="sm" iconStart="locate-fixed">
          Check my location
        </ButtonLink>
      </div>
    </section>
  );
}
