/**
 * A KPI dashboard whose numbers are derived from four inputs.
 *
 * Dashboards are where typed numbers go to die: someone pastes last month's
 * MRR into a cell and the chart is wrong for a year. Here the only typed values
 * are visitors, conversion rate, price and churn; new customers, active
 * customers, MRR, LTV and the LTV:CAC ratio are all formulas.
 */
import ExcelJS from 'exceljs';
import { BRAND } from '@/src/lib/brand';

const MONTHS = 12;
const INPUT_FILL = {
  type: 'pattern' as const,
  pattern: 'solid' as const,
  fgColor: { argb: 'FFFFF2CC' },
};
const BORDER = {
  top: { style: 'thin' as const },
  left: { style: 'thin' as const },
  bottom: { style: 'thin' as const },
  right: { style: 'thin' as const },
};

function col(i: number): string {
  return String.fromCharCode('B'.charCodeAt(0) + i);
}

export async function buildKpiDashboardXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND.orgName;
  wb.created = new Date(0);

  const ws = wb.addWorksheet('مؤشرات الأداء', {
    views: [{ rightToLeft: true, showGridLines: false }],
  });

  ws.getColumn(1).width = 30;
  for (let i = 0; i < MONTHS; i++) ws.getColumn(2 + i).width = 11;

  ws.getCell('A1').value = 'لوحة مؤشرات (KPI Dashboard) — 12 شهر';
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value =
    'عدّل الخلايا الملوّنة فقط: الزوّار شهريًا، معدل التحويل، سعر الاشتراك، معدل التسرب، وتكلفة اكتساب العميل. الباقي معادلات.';
  ws.getCell('A2').font = { size: 10, italic: true };

  const inputs: { row: number; label: string; value: number; format: string }[] = [
    { row: 4, label: 'معدل التحويل من زائر إلى عميل', value: 0.02, format: '0.00%' },
    { row: 5, label: 'سعر الاشتراك الشهري', value: 500, format: '#,##0 "ج.م"' },
    { row: 6, label: 'معدل التسرب الشهري', value: 0.05, format: '0%' },
    { row: 7, label: 'تكلفة اكتساب العميل (CAC)', value: 800, format: '#,##0 "ج.م"' },
  ];

  inputs.forEach((i) => {
    ws.getCell(`A${i.row}`).value = i.label;
    const cell = ws.getCell(`B${i.row}`);
    cell.value = i.value;
    cell.numFmt = i.format;
    cell.fill = INPUT_FILL;
    cell.border = BORDER;
    cell.font = { bold: true };
  });

  const headerRow = 10;
  ws.getCell(`A${headerRow}`).value = 'الشهر';
  ws.getCell(`A${headerRow}`).font = { bold: true };
  for (let i = 0; i < MONTHS; i++) {
    const c = ws.getCell(`${col(i)}${headerRow}`);
    c.value = i + 1;
    c.font = { bold: true };
    c.alignment = { horizontal: 'center' };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
  }

  const rows = {
    visitors: 11,
    newCustomers: 12,
    active: 13,
    mrr: 14,
    churned: 15,
    ltv: 16,
    ltvCac: 17,
  };

  ws.getCell(`A${rows.visitors}`).value = 'الزوّار';
  ws.getCell(`A${rows.newCustomers}`).value = 'عملاء جدد';
  ws.getCell(`A${rows.active}`).value = 'عملاء نشطون';
  ws.getCell(`A${rows.mrr}`).value = 'الإيراد الشهري (MRR)';
  ws.getCell(`A${rows.churned}`).value = 'عملاء فقدناهم';
  ws.getCell(`A${rows.ltv}`).value = 'قيمة العميل (LTV)';
  ws.getCell(`A${rows.ltvCac}`).value = 'LTV : CAC';

  // A simple, stated visitor curve the founder can overwrite: 1,000 growing 15% a month.
  for (let i = 0; i < MONTHS; i++) {
    const c = col(i);
    const prev = i === 0 ? null : col(i - 1);

    const visitors = ws.getCell(`${c}${rows.visitors}`);
    visitors.value = i === 0 ? 1_000 : { formula: `ROUND(${prev}${rows.visitors}*1.15,0)` };
    visitors.numFmt = '#,##0';
    visitors.fill = INPUT_FILL;
    visitors.border = BORDER;

    ws.getCell(`${c}${rows.newCustomers}`).value = {
      formula: `ROUND(${c}${rows.visitors}*$B$4,0)`,
    };
    ws.getCell(`${c}${rows.churned}`).value =
      i === 0
        ? { formula: '0' }
        : { formula: `ROUND(${prev}${rows.active}*$B$6,0)` };
    ws.getCell(`${c}${rows.active}`).value =
      i === 0
        ? { formula: `${c}${rows.newCustomers}-${c}${rows.churned}` }
        : { formula: `${prev}${rows.active}+${c}${rows.newCustomers}-${c}${rows.churned}` };
    ws.getCell(`${c}${rows.mrr}`).value = { formula: `${c}${rows.active}*$B$5` };
    ws.getCell(`${c}${rows.ltv}`).value = { formula: `IFERROR($B$5/$B$6,0)` };
    ws.getCell(`${c}${rows.ltvCac}`).value = { formula: `IFERROR(${c}${rows.ltv}/$B$7,0)` };

    [rows.newCustomers, rows.active].forEach((r) => {
      ws.getCell(`${c}${r}`).numFmt = '#,##0';
    });
    ws.getCell(`${c}${rows.mrr}`).numFmt = '#,##0';
    ws.getCell(`${c}${rows.ltv}`).numFmt = '#,##0';
    ws.getCell(`${c}${rows.ltvCac}`).numFmt = '0.0';
  }

  const note = ws.getCell(`A${rows.ltvCac + 2}`);
  note.value =
    'LTV هنا تقدير بسيط: سعر الاشتراك ÷ معدل التسرب. القيمة الحقيقية تحتاج هامش الربح وعمر العميل. ' +
    'قاعدة شائعة أن LTV:CAC يجب أن يكون 3 أو أكثر، وهي قاعدة إرشادية لا قانون.';
  note.font = { size: 9, italic: true };

  const footer = ws.getCell(`A${rows.ltvCac + 4}`);
  footer.value = `أُنشئ من مكتبة القوالب في ${BRAND.nameAr}.`;
  footer.font = { size: 9 };

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
