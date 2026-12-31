import { useId, useRef, useState, type FormEvent } from 'react';
import { readDestination, type Destination } from '../lib/maps';
import { Button } from './Button';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Search for any place and open it in Google Maps. The text stays in this panel: it is not stored, sent or put in the address. */
export function DestinationSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Search a destination">
      <SearchForm />
    </Modal>
  );
}

// A separate component, so closing the panel also forgets what was typed.
function SearchForm() {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<Destination | null>(null);
  const error = result && !result.ok ? result.error : null;

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const next = readDestination(text);
    setResult(next);
    if (!next.ok) input.current?.focus();
  };

  return (
    <div className="dest">
      <p className="muted" id={`${id}-about`}>
        Find a place and open it in Google Maps. This is destination navigation only, not a search for chargers or hosts.
      </p>
      {/* The input has no name, so it can never be added to the page address. */}
      <form className="dest-form" role="search" aria-label="Destination search" method="post" onSubmit={onSubmit} noValidate>
        <label className="afield" htmlFor={`${id}-q`}>
          <span>Destination</span>
          <input
            ref={input}
            id={`${id}-q`}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="For example, RK Beach, Visakhapatnam"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResult(null);
            }}
            aria-invalid={!!error}
            aria-describedby={`${id}-about${error ? ` ${id}-error` : ''}`}
          />
        </label>
        <Button type="submit" size="sm" iconStart="search">
          Search
        </Button>
        {error && (
          <p className="ferr" id={`${id}-error`} role="alert">
            {error}
          </p>
        )}
      </form>
      <div role="status">
        {result?.ok && (
          <section className="dest-card" aria-label="Search result">
            <Icon name="map-pin" />
            <div>
              <h3>Destination found</h3>
              <p className="dest-text">{result.text}</p>
              <p className="muted small">Destination navigation only. Google Maps shows the matching place. This is not a live charger or host.</p>
              <a className="btn btn-primary btn-sm" href={result.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${result.text} in Google Maps (opens in a new tab)`}>
                Open in Google Maps <Icon name="arrow-up-right" />
              </a>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
