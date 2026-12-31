// Owner details for the Legal & credits page. Replace each null with the confirmed value; never guess one.
// A null entry is not shown on the site, and the whole block stays hidden until at least one value is confirmed.
import { site } from './site';

export const LEGAL: { label: string; value: string | null }[] = [
  { label: 'Legal owner / company name', value: null },
  { label: 'Official address', value: null },
  { label: 'Support email', value: site.contactEmail || null },
  { label: 'Copyright owner', value: null },
  { label: 'Data retention period', value: null },
  { label: 'Grievance contact', value: null },
];
