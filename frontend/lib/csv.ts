/** Reads a CSV as spreadsheets write it: quotes, commas or semicolons, any line ending. */
export function parseCsv(text: string): Record<string, string>[] {
  const input = text.replace(/^\uFEFF/, '');
  const firstLine = input.slice(0, input.search(/[\r\n]|$/));
  const separator = (firstLine.match(/;/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0) ? ';' : ',';
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') cell += input[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator || c === '\n') {
      rows[rows.length - 1].push(cell.trim());
      cell = '';
      if (c === '\n') rows.push([]);
    } else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell.trim());
  const [head, ...body] = rows.filter((r) => r.some(Boolean));
  return (body || []).map((r) => Object.fromEntries((head || []).map((h, i) => [h.toLowerCase().replace(/[^a-z]/g, ''), r[i] || ''])));
}

/** A leading = + - @ would run as a formula when a spreadsheet opens the file. */
const cell = (value: unknown) => {
  const text = Array.isArray(value) ? value.join('; ') : value === null || value === undefined ? '' : String(value);
  return `"${(/^[=+\-@\t\r]/.test(text) && !/^\+?[\d\s()-]+$/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
};
export const toCsv = (rows: Record<string, unknown>[]) => {
  const columns = Object.keys(rows[0] || {});
  return '\uFEFF' + [columns.map(cell), ...rows.map((r) => columns.map((c) => cell(r[c])))].map((r) => r.join(',')).join('\r\n');
};
