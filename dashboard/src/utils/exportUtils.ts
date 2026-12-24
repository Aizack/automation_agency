import * as XLSX from 'xlsx';

/**
 * Utilidad de exportación de datos a formato Microsoft Excel (.xlsx) y CSV compatible.
 * Diseñado específicamente para que al abrirse en Microsoft Excel en Windows (Colombia / Latinoamérica)
 * se abra directamente como una tabla con cada columna en su celda respectiva y anchos automáticos.
 */

export interface ExportColumn<T> {
  header: string;
  accessor: (item: T) => string | number | null | undefined;
}

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

/**
 * Convierte una fecha ISO o string a clave 'YYYY-MM' y nombre amigable 'Noviembre 2026'
 */
export const extractYearMonth = (dateValue: any): { key: string; label: string } => {
  if (!dateValue) return { key: 'sin_fecha', label: 'Sin Fecha' };
  try {
    const d = new Date(dateValue);
    if (isNaN(d.getTime())) return { key: 'sin_fecha', label: 'Sin Fecha' };
    const year = d.getFullYear();
    const month = d.getMonth();
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;
    const label = `${MONTH_NAMES_ES[month]} ${year}`;
    return { key, label };
  } catch {
    return { key: 'sin_fecha', label: 'Sin Fecha' };
  }
};

/**
 * Obtiene la lista única de meses disponibles ordenados descendentemente (el más reciente primero)
 */
export const getAvailableMonths = <T>(items: T[], dateAccessor: (item: T) => any): { key: string; label: string; count: number }[] => {
  const map = new Map<string, { key: string; label: string; count: number }>();

  items.forEach(it => {
    const rawDate = dateAccessor(it);
    const { key, label } = extractYearMonth(rawDate);
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { key, label, count: 1 });
    }
  });

  return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
};

/**
 * Exporta un dataset estructurado directamente a Microsoft Excel (.xlsx) nativo.
 * Se abre en Microsoft Excel inmediatamente con formato de tabla y columnas separadas.
 */
export const exportDataToExcel = <T>(
  filename: string,
  columns: ExportColumn<T>[],
  data: T[],
  monthFilter?: string,
  dateAccessor?: (item: T) => any
) => {
  let filteredData = data;
  if (monthFilter && monthFilter !== 'all' && dateAccessor) {
    filteredData = data.filter(it => {
      const { key } = extractYearMonth(dateAccessor(it));
      return key === monthFilter;
    });
  }

  const headers = columns.map(c => c.header);
  const rows = filteredData.map(item => {
    return columns.map(col => {
      const val = col.accessor(item);
      if (val === null || val === undefined) return '';
      return val;
    });
  });

  const wsData = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);

  // Auto-ajustar ancho de cada columna según el contenido más largo
  const colWidths = headers.map((h, i) => {
    let maxLen = h.length;
    rows.forEach(r => {
      const cellLen = String(r[i] ?? '').length;
      if (cellLen > maxLen) maxLen = cellLen;
    });
    return { wch: Math.min(Math.max(maxLen + 3, 12), 50) };
  });
  ws['!cols'] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Reporte');

  const cleanFilename = filename.toLowerCase().endsWith('.xlsx')
    ? filename
    : filename.replace(/\.csv$/i, '') + '.xlsx';

  XLSX.writeFile(wb, cleanFilename);
};

/**
 * Exporta múltiples hojas estructuradas a un mismo libro Excel (.xlsx) para reportes contables y Exógena DIAN.
 */
export const exportMultiSheetExcel = (
  filename: string,
  sheets: Array<{ name: string; headers: string[]; rows: Array<Array<string | number>> }>
) => {
  const wb = XLSX.utils.book_new();
  sheets.forEach((s, idx) => {
    const ws = XLSX.utils.aoa_to_sheet([s.headers, ...s.rows]);
    ws['!cols'] = s.headers.map((h, colIdx) => {
      let maxLen = h.length;
      s.rows.forEach((r) => {
        const len = String(r[colIdx] ?? '').length;
        if (len > maxLen) maxLen = len;
      });
      return { wch: Math.min(Math.max(maxLen + 3, 12), 48) };
    });
    const safeName = (s.name || `Hoja_${idx + 1}`).replace(/[\\/*?:[\]]/g, '').slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });
  const cleanFilename = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, cleanFilename);
};

/**
 * Exporta un dataset a formato CSV optimizado para Microsoft Excel en español (Colombia / Latam)
 * Incluye BOM UTF-8 (\uFEFF) y directiva sep=; para que Excel separe las columnas en celdas automáticamente.
 */
export const exportDataToCSV = <T>(
  filename: string,
  columns: ExportColumn<T>[],
  data: T[],
  monthFilter?: string,
  dateAccessor?: (item: T) => any
) => {
  // Si se solicita extensión .xlsx, usar el exportador nativo de Excel
  if (filename.toLowerCase().endsWith('.xlsx')) {
    exportDataToExcel(filename, columns, data, monthFilter, dateAccessor);
    return;
  }

  let filteredData = data;
  if (monthFilter && monthFilter !== 'all' && dateAccessor) {
    filteredData = data.filter(it => {
      const { key } = extractYearMonth(dateAccessor(it));
      return key === monthFilter;
    });
  }

  // En Excel en español el delimitador estándar es el punto y coma ';'
  const delimiter = ';';
  const headers = columns.map(c => `"${c.header.replace(/"/g, '""')}"`).join(delimiter);

  const rows = filteredData.map(item => {
    return columns.map(col => {
      const val = col.accessor(item);
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    }).join(delimiter);
  });

  // 'sep=;\r\n' instruye explícitamente a Microsoft Excel a dividir por punto y coma sin importar la configuración regional
  const csvContent = '\uFEFFsep=;\r\n' + [headers, ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.setAttribute('href', url);
  const cleanFilename = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  link.setAttribute('download', cleanFilename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const formatCurrencyNumber = (val: any): string => {
  const num = typeof val === 'string' ? parseFloat(val) : Number(val);
  if (isNaN(num)) return '$ 0';
  return `$ ${num.toLocaleString('es-CO')}`;
};
