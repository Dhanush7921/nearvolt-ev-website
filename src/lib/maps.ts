// Google Maps address for a place the visitor typed. No Maps SDK, API key or request: Google sees the text only when the
// visitor opens the link.
export const MAX_DESTINATION = 200;

export type Destination = { ok: true; text: string; url: string } | { ok: false; error: string };

export const mapsUrl = (destination: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;

export function readDestination(input: string): Destination {
  const text = input.trim();
  if (!text) return { ok: false, error: 'Enter a destination.' };
  if (text.length > MAX_DESTINATION) return { ok: false, error: `That is too long. Use ${MAX_DESTINATION} characters or fewer.` };
  try {
    return { ok: true, text, url: mapsUrl(text) };
  } catch {
    return { ok: false, error: 'That text contains a character that cannot be searched. Please retype it.' }; // half of an emoji
  }
}
