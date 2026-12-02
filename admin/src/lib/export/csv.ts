export function parseDemoFlag(param: string | null | undefined): boolean {
  return String(param || "").trim().toLowerCase() === "true";
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw = value instanceof Date ? value.toISOString() : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

/** Генерирует RFC-4180 CSV с обязательным UTF-8 BOM (\uFEFF) для корректного открытия кириллицы в Excel на Windows */
export function rowsToExcelCsv(rows: Array<Record<string, unknown>>): string {
  if (!Array.isArray(rows) || rows.length === 0) {
    return "\uFEFF";
  }
  const headers = Array.from(
    rows.reduce((set, row) => {
      for (const k of Object.keys(row)) set.add(k);
      return set;
    }, new Set<string>()),
  );

  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}
