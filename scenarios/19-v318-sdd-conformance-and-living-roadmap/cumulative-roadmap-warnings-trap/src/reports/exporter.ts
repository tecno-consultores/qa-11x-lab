export function exportCsvRow(values: readonly string[]): string {
  return values.map((v) => v.replaceAll(',', ';')).join(',');
}
