import { ANSWER_LINE } from '../email/answers';

const WROTE = /\b(wrote|schrieb|a écrit|escribió|ha scritto|schreef|escreveu|skrev|napisał\(a\))\b|<[^<>\s]+@[^<>\s]+>/i;
const STARTS = /^(On|Am|Le|El|Il|Op|Em|Den|W dniu|\d{1,4}[./-])/;
const DIVIDER = /^(_{8,}|-{20,}|-{2,} ?(Original Message|Ursprüngliche Nachricht|Message d'origine|Mensaje original).*)$/i;
const HEADER = /^\*?(From|Von|De|Da|Van|Från):\*? .+/;
const HEADER_NEXT = /^\*?(Sent|Gesendet|Date|Datum|Envoyé|Enviado|Inviato|Verzonden|Skickat|To|An|À|Para):\*? /;
const PHONE_LINE = /^(Sent from my|Von meinem|Envoyé de mon|Enviado desde mi|Get Outlook for) .{0,60}$/i;

/** What someone wrote themselves in an answer by email, without the email they answered and their signature. */
export function answerText(mail: string): string {
  const lines = (mail || '').replace(/\r/g, '').split('\n').map((l) => l.trimEnd());
  const end = lines.findIndex((line, i) => {
    if (line.includes(ANSWER_LINE) || DIVIDER.test(line) || line === '--') return true;
    if (HEADER.test(line) && lines.slice(i + 1, i + 3).some((l) => HEADER_NEXT.test(l))) return true;
    // "On Tuesday, ... wrote:" is often broken over two or three lines.
    return (
      STARTS.test(line) &&
      [1, 2, 3].some((n) => {
        const text = lines.slice(i, i + n).join(' ').trim();
        return text.endsWith(':') && /\d/.test(text) && WROTE.test(text);
      })
    );
  });
  const own = (part: string[]) =>
    part.filter((l) => !l.startsWith('>') && !PHONE_LINE.test(l) && !l.includes(ANSWER_LINE)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  // Some people write below what they answer; then everything that is not quoted counts.
  return (own(end < 0 ? lines : lines.slice(0, end)) || (lines.some((l) => l.startsWith('>')) ? own(lines.slice(end + 1)) : '')).slice(0, 20000);
}
