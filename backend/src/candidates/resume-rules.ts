/**
 * Reads a resume without AI. It relies on what most resumes have in common:
 * contact details at the top, headed sections, and a time span for each job.
 * What it does not recognize stays empty instead of being guessed.
 */
export interface ReadResume {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  summary: string;
  years: number;
  skills: string[];
  experience: { position: string; company: string; startDate: string; endDate: string; description: string }[];
  education: { degree: string; institution: string; endYear: string }[];
  certifications: string[];
}

type Section = 'top' | 'summary' | 'experience' | 'education' | 'skills' | 'certifications' | 'other';

const HEADINGS: [Section, RegExp][] = [
  ['summary', /^(professional |career )?(summary|profile|about( me)?|objective)$/i],
  ['experience', /^((work|professional|relevant|employment) )?(experience|history)$|^employment$|^career$/i],
  ['education', /^education( (and|&) .+)?$|^academic background$/i],
  ['skills', /^((technical|key|core|professional) )?(skills|competencies)( (and|&) .+)?$|^technologies$/i],
  ['certifications', /^(licenses (and|&) )?certifications?$|^certificates$/i],
  ['top', /^contact( details| information)?$/i],
  ['other', /^(projects|languages|interests|hobbies|references|publications|awards|volunteering|volunteer work|activities|honors.*)$/i],
];

const NOT_A_NAME =
  /\b(resume|curriculum|vitae|cv|contact|profile|summary|skills?|experience|education|page|address|phone|email|engineer|developer|manager|designer|analyst|lead|director|consultant|specialist|officer|assistant|coordinator|architect|scientist|nurse|teacher|accountant|intern|recruiter|writer|editor|administrator|technician|representative|university|college|school|institute|inc|ltd|gmbh|street|road|avenue)\b/i;
const NAME = /^\p{Lu}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*){1,3}$/u;

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const YEAR = '(?:19|20)\\d{2}';
const DATE = `(?:${MONTH},? ?${YEAR}|\\d{1,2}[/.]${YEAR}|${YEAR}-\\d{2}|\\b${YEAR}\\b)`;
const SPAN = new RegExp(`[(,|]?\\s*(${DATE})\\s*(?:-|–|—|to|until)\\s*(${DATE}|present|current|now|today|ongoing)\\)?`, 'i');

const DEGREE = /\b(b\.?\s?(sc|a|tech|eng|com|fa|ba)|m\.?\s?(sc|a|tech|eng|com|fa|ba|phil)|bachelor\S*|master\S*|ph\.?d|doctor\S*|diploma|associate|abitur|degree)\b/i;
const INSTITUTION = /universi|college|school|institut|academy|polytechnic|hochschule/i;

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const unique = (values: string[]) => [...new Map(values.map((v) => [v.toLowerCase(), v])).values()];

/** HANA LINDQVIST as Hana Lindqvist; other spellings stay as they are. */
const tidy = (name: string) =>
  name === name.toUpperCase()
    ? name.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase())
    : name;

/** March 2021, 03/2021 and 2021 as 2021-03, 2021-03 and 2021. */
function date(text: string): string {
  if (/^[a-z]+$/i.test(text)) return 'Present';
  const year = text.match(/\d{4}/)[0];
  const word = text.match(/^[a-z]{3}/i)?.[0].toLowerCase();
  const month = word
    ? 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(word) / 3 + 1
    : Number(text.match(/^(\d{1,2})[/.]/)?.[1] || text.match(/^\d{4}-(\d{2})/)?.[1]);
  return month ? `${year}-${String(month).padStart(2, '0')}` : year;
}

export function readByRules(text: string): ReadResume {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const sections: Record<Section, string[]> = {
    top: [], summary: [], experience: [], education: [], skills: [], certifications: [], other: [],
  };
  let current: Section = 'top';
  const placed = lines.map((line) => {
    const heading = HEADINGS.find(([, pattern]) => pattern.test(line.replace(/\s*:$/, '')));
    if (heading) current = heading[0];
    else sections[current].push(line);
    return heading ? 'heading' : current;
  });

  // The name is the line near the top that reads like one, best the one the address repeats.
  const emails = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || [];
  const names = lines.slice(0, 60).filter((l) => NAME.test(l) && !NOT_A_NAME.test(l));
  const repeats = (name: string, email: string) =>
    fold(name).split(/[\s-]+/).some((part) => part.length > 2 && fold(email.split('@')[0]).includes(part));
  const name = names.find((n) => emails.some((e) => repeats(n, e))) || names.find((n) => lines.indexOf(n) < 5);
  const email = (name && emails.find((e) => repeats(name, e))) || emails[0];
  const phone = text.match(/(?:\+|\b00)\d[\d ().-]{7,18}\d|\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/)?.[0].trim();
  const location = sections.top
    .slice(0, 12)
    .flatMap((l) => l.split(/\s*[|•·;]\s*/))
    .map((part) => part.replace(/\s+\d{4,6}(-\d+)?$/, ''))
    .find((part) => /^\p{Lu}[\p{L} .'’-]+(, \p{Lu}[\p{L} .'’-]+){1,2}$/u.test(part) && !NOT_A_NAME.test(part));

  return {
    name: name && tidy(name),
    email,
    phone,
    location,
    summary: sections.summary.join(' ').slice(0, 1000),
    years: Number(text.match(/(\d{1,2})\+?\s*years?\s+(?:of\s+)?(?:\w+\s+){0,2}experience/i)?.[1] || 0),
    skills: skillsIn(sections.skills, name),
    experience: jobsIn(lines, placed),
    education: sections.education.flatMap(schoolIn),
    certifications: sections.certifications.filter((l) => l.length < 120),
  };
}

function skillsIn(lines: string[], name?: string): string[] {
  const found: string[] = [];
  for (const line of lines) {
    // In a resume with two columns, the other column may follow without a heading.
    if (line === name || SPAN.test(line)) break;
    const items = line.replace(/^[\p{L} &/]{2,30}:\s*/u, '').split(/\s*[,;|•·]\s*/);
    if (items.length === 1 && line.split(' ').length > 4) break;
    found.push(...items.map((i) => i.replace(/^[-–*]\s*|\.$/g, '').trim()));
  }
  return unique(found.filter((s) => s && s.length <= 40 && s.split(' ').length <= 5));
}

function jobsIn(lines: string[], placed: string[]) {
  const headed = placed.includes('experience');
  const inPlace = (i: number) => (headed ? placed[i] === 'experience' : !['education', 'heading', 'other'].includes(placed[i]));
  const spans = lines
    .map((line, i) => ({ i, span: inPlace(i) && line.match(SPAN) }))
    .filter((s): s is { i: number; span: RegExpMatchArray } => !!s.span)
    .map(({ i, span }) => {
      const rest = lines[i].replace(span[0], ' ').replace(/\s+/g, ' ').replace(/^[\s,|–—-]+|[\s,|–—-]+$/g, '');
      const own = /\p{L}{2}/u.test(rest);
      return { i, span, title: own ? rest : lines[i - 1] || '', head: own || i === 0 ? i : i - 1 };
    });
  return spans.map(({ i, span, title, head: _head }, index) => {
    const next = spans[index + 1]?.head ?? lines.length;
    const description: string[] = [];
    for (let k = i + 1; k < next && inPlace(k); k++) description.push(lines[k]);
    const [position, ...company] = title.split(/\s*(?:,| at | @ |\||–|—| - )\s*/);
    return {
      position: position || '',
      company: company.join(', '),
      startDate: date(span[1]),
      endDate: date(span[2]),
      description: description.join('\n').slice(0, 2000),
    };
  });
}

function schoolIn(line: string) {
  const parts = line.replace(/\(?\b(19|20)\d{2}\b\)?/g, '').split(/\s*(?:,|\||–|—| - )\s*/).map((p) => p.trim()).filter(Boolean);
  // In "Cambridge, MA" the last part is a state.
  const degree = parts.find((p) => DEGREE.test(p) && !/^[A-Z]{2}\b.{0,5}$/.test(p));
  const institution = parts.find((p) => p !== degree && INSTITUTION.test(p));
  if (!degree && !institution) return [];
  return [{ degree: degree || '', institution: institution || '', endYear: line.match(/\b(?:19|20)\d{2}\b/g)?.at(-1) || '' }];
}

export function splitName(name = ''): { firstName?: string; lastName?: string } {
  const [firstName, ...rest] = name.trim().split(/\s+/);
  return firstName ? { firstName, lastName: rest.join(' ') } : {};
}
