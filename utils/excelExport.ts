/**
 * Helper para exportar datos a Excel/CSV.
 * Genera un archivo CSV con BOM UTF-8 para que Excel respete acentos.
 */

export type ExcelCell = string | number | boolean | null | undefined;

export interface ExcelColumn<T> {
  header: string;
  /** Si width está definida, se aplica al ancho de la columna en el CSV (ancho de pixel aprox). */
  width?: number;
  /** Si está definida, transforma el item en el valor de la celda. */
  value: (item: T) => ExcelCell;
}

/**
 * Genera un string CSV a partir de items y columnas, con BOM UTF-8.
 * Las celdas con comas, comillas o saltos de linea se escapan correctamente.
 */
export function buildCsv<T>(items: T[], columns: ExcelColumn<T>[]): string {
  const BOM = '\uFEFF';
  const escape = (val: ExcelCell): string => {
    if (val === null || val === undefined) return '';
    const s = String(val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headerRow = columns.map(c => escape(c.header)).join(',');
  const dataRows = items.map(item =>
    columns.map(c => escape(c.value(item))).join(',')
  );

  return [BOM + headerRow, ...dataRows].join('\r\n');
}

/**
 * Dispara la descarga de un CSV en el navegador.
 */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Helper de alto nivel: genera el CSV y dispara la descarga.
 */
export function exportToExcel<T>(filename: string, items: T[], columns: ExcelColumn<T>[]): void {
  const csv = buildCsv(items, columns);
  downloadCsv(filename, csv);
}
