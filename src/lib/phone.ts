// Mobile numbers in international (E.164) format. Nothing here stores or sends a number.
export const DEFAULT_COUNTRY_CODE = '+91';

export type PhoneNumber = { ok: true; e164: string } | { ok: false; field: 'code' | 'number'; error: string };

const bare = (s: string) => s.replace(/[\s().\-‐-―]/g, '');

export function readPhone(countryCode: string, input: string): PhoneNumber {
  let code = bare(countryCode).replace(/^\+?/, '+');
  let number = bare(input);
  if (!number) return { ok: false, field: 'number', error: 'Enter your mobile number.' };
  if (number.startsWith('+')) {
    // A full international number was pasted. It replaces the country code box.
    if (number.startsWith(code)) number = number.slice(code.length);
    else [code, number] = ['', number.slice(1)];
  } else if (!/^\+[1-9]\d{0,2}$/.test(code)) return { ok: false, field: 'code', error: 'Enter a country code like +91.' };
  if (!/^\d+$/.test(number)) return { ok: false, field: 'number', error: 'Use digits only for the mobile number.' };
  if (code === '+91') {
    number = number.replace(/^0(?=\d{10}$)/, '');
    if (!/^[6-9]\d{9}$/.test(number)) return { ok: false, field: 'number', error: 'Enter a 10-digit Indian mobile number that starts with 6, 7, 8 or 9.' };
  }
  const e164 = `${code || '+'}${number}`;
  return /^\+[1-9]\d{7,14}$/.test(e164) ? { ok: true, e164 } : { ok: false, field: 'number', error: 'That is not a complete international mobile number. Check the country code and the number.' };
}
