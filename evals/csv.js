// Small RFC 4180 CSV reader (no dependency): quoted fields, doubled quotes, and commas and newlines inside quotes.
// Also accepts a byte order mark and CRLF, LF or CR line ends, because the test set is edited in spreadsheets.

/** @returns {string[][]} one array of fields per record; blank lines are skipped
 *  @throws {Error} when a quoted field is never closed (the rest of the file would be swallowed silently) */
export function parseCsv(src) {
  const text = String(src ?? '').replace(/^﻿/, '');
  const records = [];
  let record = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let openedAt = 0;

  const endField = () => { record.push(field); field = ''; };
  const endRecord = () => {
    endField();
    if (record.length > 1 || record[0] !== '') records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '\n') line += 1;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (text[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = false;
    } else if (ch === '"' && field === '') { quoted = true; openedAt = line; }
    else if (ch === ',') endField();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') { i += 1; line += 1; }
      endRecord();
    } else field += ch;
  }
  if (quoted) throw new Error(`CSV: the quoted field opened on line ${openedAt} is never closed.`);
  if (field !== '' || record.length) endRecord();
  return records;
}

/** Records as objects keyed by the header row.
 *  @throws {Error} when a record has a different number of fields than the header */
export function parseCsvObjects(src) {
  const [header, ...records] = parseCsv(src);
  if (!header) return [];
  return records.map((r) => {
    if (r.length !== header.length) {
      throw new Error(`CSV: record "${r[0]}" has ${r.length} fields, the header has ${header.length}.`);
    }
    return Object.fromEntries(header.map((name, i) => [name, r[i]]));
  });
}
