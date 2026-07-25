/**
 * Helper para exportar datos a Excel (.xlsx).
 * Genera un archivo Excel nativo con:
 *  - Anchos de columna apropiados (sin "###" en celdas largas)
 *  - Fechas como Date objects con formato de celda (no como texto)
 */

import * as XLSX from 'xlsx';

export type ExcelCell = string | number | boolean | Date | null | undefined;

export interface ExcelColumn<T> {
  header: string;
  /** Ancho aproximado de la columna en caracteres Excel. */
  width?: number;
  /** Si el header incluye "Fecha", el valor se intenta parsear como Date automaticamente. */
  isDate?: boolean;
  /** Formato de celda Excel (e.g. 'dd/mm/yyyy hh:mm', 'dd/mm/yyyy'). Default para fechas: 'dd/mm/yyyy hh:mm:ss' */
  dateFormat?: string;
  /** Transforma el item en el valor de la celda. */
  value: (item: T) => ExcelCell;
}

/**
 * Detecta si el header indica que la columna es de fecha.
 */
function detectDateColumn(header: string): boolean {
  const h = header.toLowerCase();
  return h.includes('fecha') || h.startsWith('date');
}

/**
 * Intenta parsear un string a Date. Soporta:
 *  - "24/07/2026, 14:00:14" / "24/07/2026 14:00:14" (DD/MM/YYYY)
 *  - "2026-07-27T22:58:45.008Z" (ISO 8601)
 *  - "2026-07-27 22:58:45"
 * Retorna el string original si no puede parsear.
 */
function tryParseDate(v: string): Date | string {
  if (!v || typeof v !== 'string') return v;

  // ISO 8601: 2026-07-27T22:58:45.008Z
  if (/^\d{4}-\d{2}-\d{2}T/.test(v)) {
    const d = new Date(v);
    if (!isNaN(d.getTime())) return d;
  }

  // DD/MM/YYYY, HH:MM:SS  o  DD/MM/YYYY HH:MM
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ ,]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (m) {
    const d = new Date(+m[3], +m[2] - 1, +m[1], +m[4] ? +m[4] : 0, +m[5] ? +m[5] : 0, +m[6] ? +m[6] : 0);
    if (!isNaN(d.getTime())) return d;
  }

  // YYYY-MM-DD HH:MM:SS
  const m2 = v.match(/^(\d{4})-(\d{2})-(\d{2})[ ]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (m2) {
    const d = new Date(+m2[1], +m2[2] - 1, +m2[3], +m2[4], +m2[5], +m2[6] ? +m2[6] : 0);
    if (!isNaN(d.getTime())) return d;
  }

  return v;
}

/**
 * Construye la hoja de calculo.
 */
function buildWorksheet<T>(items: T[], columns: ExcelColumn<T>[]): XLSX.WorkSheet {
  const headers = columns.map(c => c.header);

  // Pre-procesar filas: convertir strings de fecha a Date objects
  const rows = items.map(item =>
    columns.map(c => {
      const v = c.value(item);
      if (v == null) return '';
      const isDateCol = c.isDate ?? detectDateColumn(c.header);
      if (isDateCol && typeof v === 'string') {
        return tryParseDate(v);
      }
      return v;
    })
  );

  const aoa: (string | number | boolean | Date)[][] = [headers, ...rows];

  // cellDates: true => SheetJS detecta Date objects y los serializa como numeros de fecha
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });

  // Definir anchos de columna
  const colDefs: XLSX.ColInfo[] = columns.map(c => ({
    wch: c.width ?? autoWidth(c, rows),
  }));
  ws['!cols'] = colDefs;

  // Aplicar formato de fecha (z) a cada celda de columnas de fecha.
  // SheetJS no soporta `z` en ColInfo, hay que setearlo por celda.
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  for (let c = 0; c < columns.length; c++) {
    const col = columns[c];
    const isDateCol = col.isDate ?? detectDateColumn(col.header);
    if (!isDateCol) continue;
    const fmt = col.dateFormat ?? 'dd/mm/yyyy hh:mm:ss';
    for (let r = 1; r <= range.e.r; r++) {
      const addr = XLSX.utils.encode_cell({ c, r });
      const cell = ws[addr];
      if (cell && typeof cell.v !== 'undefined' && cell.v !== '') {
        cell.z = fmt;
        // Forzar tipo fecha si SheetJS no lo detectó
        if (typeof cell.v === 'number' || cell.v instanceof Date) {
          cell.t = 'd';
        }
      }
    }
  }

  return ws;
}

/**
 * Auto-calcula el ancho en base al contenido.
 */
function autoWidth<T>(c: ExcelColumn<T>, rows: unknown[][]): number {
  let max = c.header.length;
  const idx = (c as any).__idx;
  for (const row of rows) {
    const v = row[idx];
    if (v == null) continue;
    const len = String(v).length;
    if (len > max) max = len;
  }
  return Math.min(Math.max(max + 2, 10), 60);
}

function buildWorkbook<T>(items: T[], columns: ExcelColumn<T>[], sheetName = 'Casos'): XLSX.WorkBook {
  // Asignar indices a las columnas (para autoWidth)
  columns.forEach((c, i) => { (c as any).__idx = i; });
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheet(items, columns);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  return wb;
}

/**
 * CSV fallback (sin formato de fecha ni anchos). Solo para uso interno/testing.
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
 * Genera un .xlsx y dispara la descarga.
 * Las celdas de fecha se guardan como Date (formato dd/mm/yyyy hh:mm:ss) y los
 * anchos de columna se aplican explicitamente para evitar "###".
 */
export function exportToExcel<T>(filename: string, items: T[], columns: ExcelColumn<T>[], sheetName = 'Casos'): void {
  const wb = buildWorkbook(items, columns, sheetName);
  const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array', cellDates: true });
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
