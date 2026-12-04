/**
 * Salary bands with a real lookup, not a pretty grid.
 *
 * Two things a founder actually needs from a band sheet: the midpoint and the
 * spread of each band (both derived), and where a specific person sits inside
 * their band. The second is an INDEX/MATCH against the level, so renaming a
 * level or editing a range updates the answer instead of breaking a typed
 * number nobody notices.
 */
import ExcelJS from 'exceljs';
import { BRAND } from '@/src/lib/brand';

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

export async function buildCompensationBandsXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND.orgName;
  wb.created = new Date(0);

  const ws = wb.addWorksheet('هيكل الرواتب', {
    views: [{ rightToLeft: true, showGridLines: false }],
  });

  [26, 16, 16, 16, 14].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });

  ws.getCell('A1').value = 'هيكل رواتب (Compensation Bands)';
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.getCell('A2').value =
    'عدّل الخلايا الملوّنة فقط: الحد الأدنى والأعلى لكل مستوى، ثم المستوى والراتب في قسم الموظف. الوسط والاتساع والموقع داخل النطاق معادلات.';
  ws.getCell('A2').font = { size: 10, italic: true };

  const headers = ['المستوى', 'الحد الأدنى', 'الوسط', 'الحد الأعلى', 'اتساع النطاق'];
  headers.forEach((h, i) => {
    const cell = ws.getCell(3, i + 1);
    cell.value = h;
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
  });

  const levels: { row: number; name: string; min: number; max: number }[] = [
    { row: 4, name: 'مبتدئ', min: 8_000, max: 12_000 },
    { row: 5, name: 'متوسط', min: 12_000, max: 20_000 },
    { row: 6, name: 'خبير', min: 20_000, max: 32_000 },
    { row: 7, name: 'قائد فريق', min: 30_000, max: 45_000 },
    { row: 8, name: 'مدير', min: 40_000, max: 60_000 },
  ];

  levels.forEach((l) => {
    ws.getCell(`A${l.row}`).value = l.name;
    const minCell = ws.getCell(`B${l.row}`);
    minCell.value = l.min;
    minCell.numFmt = '#,##0';
    minCell.fill = INPUT_FILL;
    minCell.border = BORDER;

    const maxCell = ws.getCell(`D${l.row}`);
    maxCell.value = l.max;
    maxCell.numFmt = '#,##0';
    maxCell.fill = INPUT_FILL;
    maxCell.border = BORDER;

    const midCell = ws.getCell(`C${l.row}`);
    midCell.value = { formula: `(B${l.row}+D${l.row})/2` };
    midCell.numFmt = '#,##0';

    const spreadCell = ws.getCell(`E${l.row}`);
    spreadCell.value = { formula: `IFERROR((D${l.row}-B${l.row})/B${l.row},0)` };
    spreadCell.numFmt = '0%';
  });

  // ── Where does one person sit? ──────────────────────────────────────────
  ws.getCell('A10').value = 'موظف واحد';
  ws.getCell('A10').font = { bold: true, size: 12 };

  ws.getCell('A11').value = 'المستوى';
  const levelCell = ws.getCell('B11');
  levelCell.value = 'متوسط';
  levelCell.fill = INPUT_FILL;
  levelCell.border = BORDER;

  ws.getCell('A12').value = 'الراتب الحالي';
  const salaryCell = ws.getCell('B12');
  salaryCell.value = 16_000;
  salaryCell.numFmt = '#,##0';
  salaryCell.fill = INPUT_FILL;
  salaryCell.border = BORDER;

  const lookupMin = 'INDEX($B$4:$B$8,MATCH($B$11,$A$4:$A$8,0))';
  const lookupMax = 'INDEX($D$4:$D$8,MATCH($B$11,$A$4:$A$8,0))';

  const results: { row: number; label: string; formula: string; format: string }[] = [
    {
      row: 13,
      label: 'الحد الأدنى لمستواه',
      formula: `IFERROR(${lookupMin},"")`,
      format: '#,##0',
    },
    {
      row: 14,
      label: 'الحد الأعلى لمستواه',
      formula: `IFERROR(${lookupMax},"")`,
      format: '#,##0',
    },
    {
      row: 15,
      label: 'الموقع داخل النطاق',
      formula: `IFERROR(($B$12-${lookupMin})/(${lookupMax}-${lookupMin}),"")`,
      format: '0%',
    },
    {
      row: 16,
      label: 'الفارق عن وسط النطاق',
      formula: `IFERROR($B$12-(${lookupMin}+${lookupMax})/2,"")`,
      format: '#,##0 "ج.م"',
    },
  ];

  results.forEach((r) => {
    ws.getCell(`A${r.row}`).value = r.label;
    const cell = ws.getCell(`B${r.row}`);
    cell.value = { formula: r.formula };
    cell.numFmt = r.format;
    cell.font = { bold: true };
  });

  const note = ws.getCell('A18');
  note.value =
    'الموقع داخل النطاق: 0% يعني على الحد الأدنى، 100% على الحد الأعلى. ' +
    'الأرقام هنا مثال وليست توصية سوقية؛ استخدم بيانات رواتب حقيقية من سوقك قبل أي قرار.';
  note.font = { size: 9, italic: true };

  const footer = ws.getCell('A20');
  footer.value = `أُنشئ من مكتبة القوالب في ${BRAND.nameAr}.`;
  footer.font = { size: 9 };

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
