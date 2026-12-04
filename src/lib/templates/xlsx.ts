/**
 * A real, formula-driven 18-month financial model.
 *
 * The XLSX templates used to be a promise with nothing behind it. This builds
 * the one where a wrong number would actually hurt: the SaaS model. Every cell
 * below the assumptions is a formula, so changing one input recomputes the
 * whole year and a half — no hard-coded figures that silently drift.
 *
 * Only the SaaS model is built here. A cap table, a salary band sheet and a KPI
 * dashboard each need their own logic, and shipping them as empty grids with a
 * spreadsheet extension would be the same empty promise in a new format.
 */
import ExcelJS from 'exceljs';
import { BRAND } from '@/src/lib/brand';
import { buildCapTableXlsx } from '@/src/lib/templates/xlsx-captable';
import { buildCompensationBandsXlsx } from '@/src/lib/templates/xlsx-compensation';
import { buildKpiDashboardXlsx } from '@/src/lib/templates/xlsx-kpi';

const MONTHS = 18;

/** Column letter for month index (0-based): 0 -> B, 17 -> S. */
function monthColumn(i: number): string {
  return String.fromCharCode('B'.charCodeAt(0) + i);
}

export async function buildFinancialModelXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND.orgName;
  wb.created = new Date(0); // stable output: same input, same file

  const ws = wb.addWorksheet('النموذج', {
    views: [{ rightToLeft: true, showGridLines: false }],
  });

  ws.getColumn(1).width = 34;
  for (let i = 0; i < MONTHS; i++) ws.getColumn(2 + i).width = 11;

  const title = ws.getCell('A1');
  title.value = 'نموذج مالي لشركات SaaS — 18 شهر';
  title.font = { bold: true, size: 14 };

  ws.getCell('A2').value =
    'عدّل الخلايا الملوّنة فقط. كل الأرقام تحتها معادلات تتحدّث تلقائيًا. الأرقام بالجنيه المصري.';
  ws.getCell('A2').font = { size: 10, italic: true };

  const assumptions: { row: number; label: string; value: number; format: string }[] = [
    { row: 4, label: 'سعر الاشتراك الشهري', value: 500, format: '#,##0 "ج.م"' },
    { row: 5, label: 'عدد العملاء في الشهر الأول', value: 10, format: '#,##0' },
    { row: 6, label: 'نمو العملاء الشهري %', value: 0.15, format: '0%' },
    { row: 7, label: 'معدل التسرب الشهري %', value: 0.05, format: '0%' },
    { row: 8, label: 'التكلفة المتغيرة للعميل شهريًا', value: 60, format: '#,##0 "ج.م"' },
    { row: 9, label: 'التكاليف الثابتة الشهرية', value: 15000, format: '#,##0 "ج.م"' },
  ];

  ws.getCell('A3').value = 'الافتراضات';
  ws.getCell('A3').font = { bold: true, size: 12 };

  assumptions.forEach((a) => {
    ws.getCell(`A${a.row}`).value = a.label;
    const cell = ws.getCell(`B${a.row}`);
    cell.value = a.value;
    cell.numFmt = a.format;
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  // Header row: month numbers.
  const headerRow = 11;
  ws.getCell(`A${headerRow}`).value = 'الشهر';
  ws.getCell(`A${headerRow}`).font = { bold: true };
  for (let i = 0; i < MONTHS; i++) {
    const c = ws.getCell(`${monthColumn(i)}${headerRow}`);
    c.value = i + 1;
    c.font = { bold: true };
    c.alignment = { horizontal: 'center' };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
  }

  const rows = {
    customers: 12,
    revenue: 13,
    variable: 14,
    fixed: 15,
    profit: 16,
    cash: 17,
    breakEven: 19,
  };

  ws.getCell(`A${rows.customers}`).value = 'العملاء';
  ws.getCell(`A${rows.revenue}`).value = 'الإيراد الشهري';
  ws.getCell(`A${rows.variable}`).value = 'التكلفة المتغيرة';
  ws.getCell(`A${rows.fixed}`).value = 'التكاليف الثابتة';
  ws.getCell(`A${rows.profit}`).value = 'الربح الشهري';
  ws.getCell(`A${rows.cash}`).value = 'النقد التراكمي';

  for (let i = 0; i < MONTHS; i++) {
    const col = monthColumn(i);
    const prev = i === 0 ? null : monthColumn(i - 1);

    // Customers: start from the assumption, then grow net of churn.
    ws.getCell(`${col}${rows.customers}`).value =
      i === 0
        ? { formula: 'ROUND($B$5,0)' }
        : { formula: `ROUND(${prev}${rows.customers}*(1+$B$6-$B$7),0)` };

    ws.getCell(`${col}${rows.revenue}`).value = {
      formula: `${col}${rows.customers}*$B$4`,
    };
    ws.getCell(`${col}${rows.variable}`).value = {
      formula: `${col}${rows.customers}*$B$8`,
    };
    ws.getCell(`${col}${rows.fixed}`).value = { formula: '$B$9' };
    ws.getCell(`${col}${rows.profit}`).value = {
      formula: `${col}${rows.revenue}-${col}${rows.variable}-${col}${rows.fixed}`,
    };
    ws.getCell(`${col}${rows.cash}`).value =
      i === 0
        ? { formula: `${col}${rows.profit}` }
        : { formula: `${prev}${rows.cash}+${col}${rows.profit}` };

    [rows.revenue, rows.variable, rows.fixed, rows.profit, rows.cash].forEach((r) => {
      ws.getCell(`${col}${r}`).numFmt = '#,##0';
    });
    ws.getCell(`${col}${rows.customers}`).numFmt = '#,##0';
    ws.getCell(`${col}${rows.customers}`).alignment = { horizontal: 'center' };
  }

  ws.getCell(`A${rows.breakEven}`).value = 'نقطة التعادل (عدد العملاء)';
  ws.getCell(`B${rows.breakEven}`).value = {
    formula: 'ROUNDUP($B$9/($B$4-$B$8),0)',
  };
  ws.getCell(`B${rows.breakEven}`).numFmt = '#,##0';
  ws.getCell(`B${rows.breakEven}`).font = { bold: true };

  const note = ws.getCell(`A${rows.breakEven + 2}`);
  note.value =
    'نقطة التعادل = التكاليف الثابتة ÷ (سعر الاشتراك − التكلفة المتغيرة للعميل). ' +
    'النموذج لا يحسب الضرائب ولا تأخير التحصيل، وهو تقدير لا وعد.';
  note.font = { size: 9, italic: true };

  const footer = ws.getCell(`A${rows.breakEven + 4}`);
  footer.value = `أُنشئ من مكتبة القوالب في ${BRAND.nameAr}. عدّل الافتراضات وراجع النتيجة قبل أي استخدام.`;
  footer.font = { size: 9 };

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

/** One builder per template slug. A slug absent here has no file yet. */
export const XLSX_BUILDERS: Readonly<Record<string, () => Promise<Buffer>>> = {
  'financial-model-saas': buildFinancialModelXlsx,
  'cap-table': buildCapTableXlsx,
  'compensation-band': buildCompensationBandsXlsx,
  'kpi-dashboard': buildKpiDashboardXlsx,
};

/** Templates that get a real spreadsheet today. */
export const XLSX_TEMPLATE_SLUGS: readonly string[] = Object.keys(XLSX_BUILDERS);

export function xlsxFileName(slug: string): string {
  return `${slug}.xlsx`;
}
