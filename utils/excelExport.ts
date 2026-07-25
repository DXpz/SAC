/**
 * Helper para exportar datos a Excel (.xlsx).
 * Genera un archivo Excel nativo con anchos de columna apropiados
 * para evitar "###" en Excel/OnlyOffice cuando los valores no caben.
 *
 * Mantenemos `buildCsv`/`downloadCsv` para compatibilidad o fallback.
 */

import * as XLSX from 'xlsx';

export type ExcelCell = string | number | boolean | null | undefined;

export interface ExcelColumn<T> {
  header: string;
  /** Ancho aproximado de la columna en caracteres Excel. Si no se define, se calcula auto. */
  width?: number;
  /** Transforma el item en el valor de la celda. */
  value: (item: T) => ExcelCell;
}

/**
 * Construye una hoja de calculo a partir de items y columnas.
 */
function buildWorksheet<T>(items: T[], columns: ExcelColumn<T>[]): XLSX.WorkSheet {
  const headers = columns.map(c => c.header);
  const rows = items.map(item => columns.map(c => c.value(item) ?? ''));

  const aoa: (string | number | boolean)[][] = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Definir anchos de columna (wch = width in characters, ~ 1 unit = 1 char)
  const colWidths = columns.map(c => {
    if (c.width) return { wch: c.width };
    // Auto-fit: maximo entre header y las primeras 50 filas
    let max = c.header.length;
    const sample = rows.slice(0, 50);
    for (const row of sample) {
      const v = row[columns.indexOf(c)];
      if (v == null) continue;
      const len = String(v).length;
      if (len > max) max = len;
    }
    return { wch: Math.min(Math.max(max + 2, 10), 60) };
  });
  ws['!cols'] = colWidths;

  return ws;
}

/**
 * Genera el workbook (multi-hoja opcional, aqui solo 1).
 */
function buildWorkbook<T>(items: T[], columns: ExcelColumn<T>[], sheetName = 'Casos'): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheet(items, columns);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return wb;
}

/**
 * Genera un string CSV a partir de items y columnas, con BOM UTF-8.
 * (Fallback para compatibilidad; el helper principal usa XLSX.)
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
 * Helper de alto nivel: genera un XLSX y dispara la descarga.
 * Usa SheetJS (xlsx) para crear un archivo Excel nativo con anchos de
 * columna apropiados y formato de celdas correcto.
 */
export function exportToExcel<T>(filename: string, items: T[], columns: ExcelColumn<T>[], sheetName = 'Casos'): void {
  const wb = buildWorkbook(items, columns, sheetName);
  // bookType: 'xlsx' produce un .xlsx moderno (no legacy .xls)
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const base = filename.replace(/\.(csv|xlsx)$/i, '');
  link.download = `${base}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
