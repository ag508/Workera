export interface Place {
  city?: string;
  state?: string;
  /** Two letters, such as IN. */
  country?: string;
}

const COUNTRIES = new Map<string, string>([['uk', 'GB'], ['usa', 'US'], ['u.s.', 'US'], ['uae', 'AE']]);
const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
for (let a = 65; a <= 90; a++) {
  for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a, b);
    const name = names.of(code);
    if (name && !COUNTRIES.has(name.toLowerCase())) COUNTRIES.set(name.toLowerCase(), code);
  }
}
// Far more often the American state.
COUNTRIES.delete('georgia');
const US_STATES = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '),
);

/** Boards want city, region and country apart; a job has one line such as "Pune, Maharashtra, India". */
export function readPlace(location?: string | null, usualCountry?: string): Place {
  const parts = (location || '')
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^(remote|hybrid|anywhere|on-?site)$/i.test(p));
  let country: string | undefined;
  const last = parts[parts.length - 1];
  if (last && COUNTRIES.has(last.toLowerCase())) {
    country = COUNTRIES.get(last.toLowerCase());
    parts.pop();
  } else if (parts.length > 1 && US_STATES.has(last)) {
    country = 'US';
  }
  return { city: parts[0], state: parts[1], country: country || usualCountry || undefined };
}

export const countryName = (code?: string) => (code ? names.of(code) || code : undefined);
