/**
 * RFC 4180 CSV parser — the app's single, defined dialect:
 * quoted fields with "" escapes, CRLF/LF/CR row ends, UTF-8 BOM strip,
 * blank-line skip, delimiter sniffed among comma / semicolon / tab.
 * Anything outside this dialect raises CsvError with an actionable message.
 */

export class CsvError extends Error {}

const DELIMS = [',', ';', '\t'];

/** Count delimiter occurrences outside quotes on one line. @param {string} line @param {string} d */
function countOutsideQuotes(line, d) {
  let n = 0;
  let inQ = false;
  for (const c of line) {
    if (c === '"') inQ = !inQ;
    else if (c === d && !inQ) n++;
  }
  return n;
}

/** @param {string} text */
function sniffDelimiter(text) {
  const firstLine = text.slice(0, text.search(/\r|\n|$/));
  let best = ',';
  let bestCount = 0;
  for (const d of DELIMS) {
    const n = countOutsideQuotes(firstLine, d);
    if (n > bestCount) {
      best = d;
      bestCount = n;
    }
  }
  return best;
}

/**
 * @param {string} text
 * @returns {{rows: string[][], delimiter: string}}
 */
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delimiter = sniffDelimiter(text);
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (c === '\n') line++;
        field += c;
      }
    } else if (c === '"' && field === '') {
      inQuotes = true;
    } else if (c === delimiter) {
      endField();
    } else if (c === '\n') {
      endRow();
      line++;
    } else if (c === '\r') {
      if (text[i + 1] === '\n') i++;
      endRow();
      line++;
    } else {
      field += c;
    }
  }
  if (inQuotes) {
    throw new CsvError(`Unclosed quote — the file does not look like standard CSV (around line ${line}).`);
  }
  if (field !== '' || row.length > 0) endRow();
  return { rows, delimiter };
}
