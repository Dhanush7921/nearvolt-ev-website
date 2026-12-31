/** The licence of the map data asks for this credit next to every map. */
export function MapCredit({ className = '' }: { className?: string }) {
  return (
    <p className={`map-credit ${className}`}>
      Map data ©{' '}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
        OpenStreetMap contributors
      </a>
    </p>
  );
}
