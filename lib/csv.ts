export function parseCsv(source: string): Record<string, string>[] {
  const rows: string[][] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  const input = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (char === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"';
        index++;
      } else if (quoted || !field) {
        quoted = !quoted;
      } else {
        throw new Error("Invalid quoted CSV field");
      }
    } else if (char === "," && !quoted) {
      fields.push(field);
      field = "";
    } else if (char === "\n" && !quoted) {
      rows.push([...fields, field]);
      fields = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error("Unclosed quoted CSV field");
  if (field || fields.length) rows.push([...fields, field]);
  const [header, ...values] = rows;
  if (!header?.length) throw new Error("CSV is empty");
  const columns = header.map((value) => value.trim().toLowerCase());
  if (new Set(columns).size !== columns.length)
    throw new Error("CSV has duplicate columns");
  return values
    .filter((row) => row.some((value) => value.trim()))
    .map((row) => {
      if (row.length !== columns.length)
        throw new Error("Every CSV row must match the header");
      return Object.fromEntries(
        columns.map((column, index) => [column, row[index].trim()]),
      );
    });
}
