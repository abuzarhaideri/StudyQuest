/**
 * Complete RFC 4180 reader (character by character, so quoted line breaks work).
 * Throws on malformed input instead of guessing.
 */
export function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let index = 0;
  for (;;) {
    let field = '';
    if (csv[index] === '"') {
      index++;
      for (;;) {
        if (index >= csv.length) throw new Error('Unterminated quoted field');
        if (csv[index] === '"' && csv[index + 1] === '"') {
          field += '"';
          index += 2;
        } else if (csv[index] === '"') {
          index++;
          break;
        } else {
          field += csv[index++];
        }
      }
    } else {
      while (index < csv.length && !',\r\n'.includes(csv[index]!)) {
        if (csv[index] === '"') throw new Error('Quote inside an unquoted field');
        field += csv[index++];
      }
    }
    row.push(field);
    if (csv[index] === ',') {
      index++;
      continue;
    }
    rows.push(row);
    row = [];
    if (index >= csv.length) return rows;
    if (csv.slice(index, index + 2) !== '\r\n') throw new Error('Expected CRLF');
    index += 2;
  }
}

/** Removes the formula protection as documented in csvExport.ts. */
export function restoreText(cell: string): string {
  const startsLikeFormula =
    /^[\s']*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(cell.slice(1)) ||
    /^'*[\t\r\n]/.test(cell.slice(1));
  return cell.startsWith("'") && startsLikeFormula ? cell.slice(1) : cell;
}

/** Rows as objects keyed by the header, with formula protection removed. */
export function readRecords(csv: string): Record<string, string>[] {
  const [header, ...rows] = parseCsv(csv);
  return rows.map((row) => {
    if (row.length !== header!.length) throw new Error('Ragged row');
    return Object.fromEntries(header!.map((name, i) => [name, restoreText(row[i]!)]));
  });
}
