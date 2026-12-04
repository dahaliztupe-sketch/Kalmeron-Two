/**
 * A real cap table: ownership percentages and a priced round, all derived.
 *
 * Same rule as the financial model: only the yellow input cells are typed
 * numbers, everything else is a formula. Share counts and percentages are the
 * first place a founder gets a wrong answer that costs them equity, so a typed
 * percentage here would be worse than no file at all.
 */
import ExcelJS from 'exceljs';
import { BRAND } from '@/src/lib/brand';

const INPUT_FILL = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFF2CC' } };
const BORDER = {
  top: { style: 'thin' as const },
  left: { style: 'thin' as const },
  bottom: { style: 'thin' as const },
  right: { style: 'thin' as const },
};

export async function buildCapTableXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND.orgName;
  wb.created = new Date(0);

  const ws = wb.addWorksheet('جدول الملكية', {
    views: [{ rightToLeft: true, showGridLines: false }],
  });

  ws.getColumn(1).width = 30;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 12;
  ws.getColumn(4).width = 16;

  ws.getCell('A1').value = 'جدول الملكية (Cap Table)';
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value =
    'عدّل الخلايا الملوّنة فقط: عدد أسهم كل مساهم، ثم بيانات الجولة. النسب والأسهم الجديدة معادلات.';
  ws.getCell('A2').font = { size: 10, italic: true };

  // ── Shareholders ────────────────────────────────────────────────────────
  ws.getCell('A4').value = 'المساهم';
  ws.getCell('B4').value = 'الأسهم';
  ws.getCell('C4').value = 'النسبة';
  ['A4', 'B4', 'C4'].forEach((a) => {
    ws.getCell(a).font = { bold: true };
    ws.getCell(a).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
  });

  const holders: { row: number; label: string; shares: number }[] = [
    { row: 5, label: 'المؤسس', shares: 6_000_000 },
    { row: 6, label: 'شريك مؤسس', shares: 2_000_000 },
    { row: 7, label: 'خيارات الموظفين (ESOP)', shares: 1_000_000 },
    { row: 8, label: 'مستثمر ملائكي', shares: 1_000_000 },
    { row: 9, label: 'احتياطي', shares: 0 },
  ];

  const first = holders[0].row;
  const last = holders[holders.length - 1].row;

  holders.forEach((h) => {
    ws.getCell(`A${h.row}`).value = h.label;
    const cell = ws.getCell(`B${h.row}`);
    cell.value = h.shares;
    cell.numFmt = '#,##0';
    cell.fill = INPUT_FILL;
    cell.border = BORDER;
    ws.getCell(`C${h.row}`).value = {
      formula: `IFERROR(B${h.row}/$B$11,0)`,
    };
    ws.getCell(`C${h.row}`).numFmt = '0.00%';
  });

  ws.getCell('A11').value = 'الإجمالي';
  ws.getCell('A11').font = { bold: true };
  ws.getCell('B11').value = { formula: `SUM(B${first}:B${last})` };
  ws.getCell('B11').numFmt = '#,##0';
  ws.getCell('B11').font = { bold: true };
  ws.getCell('C11').value = { formula: 'SUM(C5:C9)' };
  ws.getCell('C11').numFmt = '0.00%';
  ws.getCell('C11').font = { bold: true };

  // ── Priced round ────────────────────────────────────────────────────────
  ws.getCell('A13').value = 'الجولة';
  ws.getCell('A13').font = { bold: true, size: 12 };

  const roundRows: { row: number; label: string; value?: number; format: string }[] = [
    { row: 14, label: 'التقييم قبل الجولة (Pre-money)', value: 40_000_000, format: '#,##0 "ج.م"' },
    { row: 15, label: 'مبلغ الاستثمار', value: 10_000_000, format: '#,##0 "ج.م"' },
  ];

  roundRows.forEach((r) => {
    ws.getCell(`A${r.row}`).value = r.label;
    const cell = ws.getCell(`B${r.row}`);
    cell.value = r.value ?? 0;
    cell.numFmt = r.format;
    cell.fill = INPUT_FILL;
    cell.border = BORDER;
  });

  const derived: { row: number; label: string; formula: string; format: string }[] = [
    {
      row: 16,
      label: 'سعر السهم',
      formula: 'IFERROR(B14/B11,0)',
      format: '#,##0.00 "ج.م"',
    },
    {
      row: 17,
      label: 'الأسهم الجديدة للمستثمر',
      formula: 'IFERROR(ROUND(B15/B16,0),0)',
      format: '#,##0',
    },
    {
      row: 18,
      label: 'إجمالي الأسهم بعد الجولة',
      formula: 'B11+B17',
      format: '#,##0',
    },
    {
      row: 19,
      label: 'نسبة المستثمر بعد الجولة',
      formula: 'IFERROR(B17/B18,0)',
      format: '0.00%',
    },
    {
      row: 20,
      label: 'التقييم بعد الجولة (Post-money)',
      formula: 'B14+B15',
      format: '#,##0 "ج.م"',
    },
  ];

  derived.forEach((d) => {
    ws.getCell(`A${d.row}`).value = d.label;
    const cell = ws.getCell(`B${d.row}`);
    cell.value = { formula: d.formula };
    cell.numFmt = d.format;
    cell.font = { bold: true };
  });

  const note = ws.getCell('A22');
  note.value =
    'هذه أداة حسابية لا نصيحة قانونية أو ضريبية. جداول الملكية الحقيقية تتأثر بشروط الجولة ' +
    '(السقف، الخصم، الأسهم المحفوظة) وبعقود المؤسسين. راجع محاميًا قبل التوقيع.';
  note.font = { size: 9, italic: true };

  const footer = ws.getCell('A24');
  footer.value = `أُنشئ من مكتبة القوالب في ${BRAND.nameAr}.`;
  footer.font = { size: 9 };

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
