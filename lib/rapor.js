// DMR-Personel — CSV, Excel ve PDF rapor üreticileri.
// Kolon tanımı: { anahtar, baslik, genislik, tip: 'metin' | 'sayi' | 'para' }
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';

const FONT_NORMAL = fileURLToPath(new URL('../assets/fonts/DejaVuSans.ttf', import.meta.url));
const FONT_BOLD = fileURLToPath(new URL('../assets/fonts/DejaVuSans-Bold.ttf', import.meta.url));

const paraYaz = (n) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sayiYaz = (n) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

function hucreDegeri(satir, kolon) {
  const v = satir?.[kolon.anahtar];
  if (kolon.tip === 'para') return Number(v) || 0;
  if (kolon.tip === 'sayi') return Number(v) || 0;
  return v == null ? '' : String(v);
}

/** Türkçe Excel için noktalı virgülle ayrılmış, UTF-8 BOM'lu CSV. */
export function raporCsv({ baslik, altBaslik = '', kolonlar, satirlar, toplamSatiri = null }) {
  const kacis = (s) => { const t = String(s ?? ''); return /[";\r\n]/.test(t) ? '"' + t.replaceAll('"', '""') + '"' : t; };
  const metin = (v, kolon) => {
    if (kolon.tip === 'para') return paraYaz(v);
    if (kolon.tip === 'sayi') return sayiYaz(v);
    return v == null ? '' : String(v);
  };
  const satirYaz = (degerler) => degerler.map(kacis).join(';');
  const satirlarCsv = [satirYaz([baslik]), ...(altBaslik ? [satirYaz([altBaslik])] : []), '', satirYaz(kolonlar.map((k) => k.baslik))];
  for (const s of satirlar) satirlarCsv.push(satirYaz(kolonlar.map((k) => metin(hucreDegeri(s, k), k))));
  if (toplamSatiri) satirlarCsv.push(satirYaz(kolonlar.map((k) => metin(toplamSatiri[k.anahtar] ?? '', k))));
  return '\uFEFF' + satirlarCsv.join('\r\n') + '\r\n';
}

/** Biçimlendirilmiş tek sayfalı (gerekirse yatay) Excel çalışma kitabı. */
export async function raporXlsx({ baslik, altBaslik = '', sayfaAdi = 'Rapor', kolonlar, satirlar, toplamSatiri = null }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DMR-Personel'; wb.created = new Date(); wb.modified = new Date();
  const ws = wb.addWorksheet(String(sayfaAdi).slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 4, xSplit: 1 }],
    pageSetup: { paperSize: 9, orientation: kolonlar.length >= 7 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } },
  });
  const kolonSayisi = kolonlar.length;
  ws.mergeCells(1, 1, 1, kolonSayisi); ws.getCell(1, 1).value = baslik;
  ws.getCell(1, 1).font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FF0D2236' } };
  ws.getRow(1).height = 25;
  ws.mergeCells(2, 1, 2, kolonSayisi); ws.getCell(2, 1).value = altBaslik;
  ws.getCell(2, 1).font = { name: 'Calibri', size: 10, color: { argb: 'FF52647A' } };
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 6;
  const baslikSatiri = ws.getRow(4);
  kolonlar.forEach((k, i) => {
    const c = baslikSatiri.getCell(i + 1); c.value = k.baslik;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F5C78' } };
    c.alignment = { vertical: 'middle', horizontal: k.tip === 'para' || k.tip === 'sayi' ? 'right' : 'left', wrapText: true };
    c.border = { bottom: { style: 'thin', color: { argb: 'FF0B3F54' } } };
    ws.getColumn(i + 1).width = Math.max(4, Number(k.genislik) || 14);
  });
  baslikSatiri.height = 28;
  for (const [ri, s] of satirlar.entries()) {
    const row = ws.addRow(kolonlar.map((k) => hucreDegeri(s, k)));
    row.height = 19;
    row.eachCell({ includeEmpty: true }, (cell, ci) => {
      const k = kolonlar[ci - 1]; if (!k) return;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFD9E2EC' } } };
      cell.alignment = { vertical: 'middle', horizontal: k.tip === 'para' || k.tip === 'sayi' ? 'right' : 'left', wrapText: false };
      if (k.tip === 'para') cell.numFmt = '#,##0.00 "₺"';
      else if (k.tip === 'sayi') cell.numFmt = '#,##0.##';
      if (ri % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7FAFC' } };
    });
  }
  const sonVeriSatiri = 4 + satirlar.length;
  if (satirlar.length) ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: sonVeriSatiri, column: kolonSayisi } };
  if (toplamSatiri) {
    const row = ws.addRow(kolonlar.map((k) => { const v = toplamSatiri[k.anahtar]; return v === undefined || v === null ? '' : v; }));
    row.eachCell({ includeEmpty: true }, (cell, ci) => {
      const k = kolonlar[ci - 1]; if (!k) return;
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0D2236' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4F8' } };
      cell.border = { top: { style: 'thin', color: { argb: 'FF0F5C78' } } };
      cell.alignment = { vertical: 'middle', horizontal: k.tip === 'para' || k.tip === 'sayi' ? 'right' : 'left' };
      if (k.tip === 'para') cell.numFmt = '#,##0.00 "₺"';
      else if (k.tip === 'sayi') cell.numFmt = '#,##0.##';
    });
  }
  ws.headerFooter.oddFooter = { center: 'DMR-Personel · Sayfa &P / &N', right: new Date().toLocaleDateString('tr-TR') };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const varsayilanRenk = { baslik: '#0f2740', ana: '#0f5c78', cizgi: '#cbd5e1', metin: '#1e293b', soluk: '#64748b', acik: '#f1f5f9' };

function pdfHucreMetni(v, kolon, pdf) {
  if (kolon.tip === 'para') return paraYaz(v) + ' ₺';
  if (kolon.tip === 'sayi') return sayiYaz(v);
  const t = v == null ? '' : String(v);
  return t;
}

/** DejaVu Sans gömülü, sayfa sonunda tekrarlayan başlıklı PDF tablo raporu. */
export function raporPdf({ baslik, altBaslik = '', kolonlar, satirlar, toplamSatiri = null, dipnot = '' }) {
  return new Promise((resolve, reject) => {
    const yatay = kolonlar.length >= 7;
    const doc = new PDFDocument({ size: 'A4', layout: yatay ? 'landscape' : 'portrait', margin: 26, bufferPages: true, info: { Title: baslik, Author: 'DMR-Personel', Subject: altBaslik } });
    doc.registerFont('Normal', FONT_NORMAL); doc.registerFont('Bold', FONT_BOLD);
    const parcalar = []; doc.on('data', (c) => parcalar.push(c)); doc.on('end', () => resolve(Buffer.concat(parcalar))); doc.on('error', reject);
    const R = varsayilanRenk;
    const sayfaGenisligi = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const toplamAgirlik = kolonlar.reduce((t, k) => t + (Number(k.genislik) || 10), 0);
    const genislikler = kolonlar.map((k) => (Number(k.genislik) || 10) / toplamAgirlik * sayfaGenisligi);
    const sol = doc.page.margins.left, ustBosluk = doc.page.margins.top;
    const altLimit = doc.page.height - doc.page.margins.bottom - 14;
    const yaziBoyu = kolonlar.length > 12 ? 6.2 : 7.2;
    const baslikBoyu = kolonlar.length > 12 ? 5.6 : 6.4;
    let y = ustBosluk;

    const sayfaUst = (ilk) => {
      if (ilk) {
        doc.font('Bold').fontSize(16).fillColor(R.baslik).text(baslik, sol, y, { width: sayfaGenisligi });
        y += 21;
        if (altBaslik) { doc.font('Normal').fontSize(8.5).fillColor(R.soluk).text(altBaslik, sol, y, { width: sayfaGenisligi }); y += 15; }
      } else {
        doc.font('Bold').fontSize(9).fillColor(R.ana).text(baslik, sol, y, { width: sayfaGenisligi });
        doc.font('Normal').fontSize(7).fillColor(R.soluk).text(altBaslik, sol, y, { width: sayfaGenisligi, align: 'right' });
        y += 13;
      }
      // tablo başlığı
      let x = sol; const h = 18;
      doc.rect(sol, y, sayfaGenisligi, h).fill(R.ana);
      doc.font('Bold').fontSize(baslikBoyu);
      kolonlar.forEach((k, i) => {
        const hizala = k.tip === 'para' || k.tip === 'sayi' ? 'right' : 'left';
        doc.fillColor('#ffffff').text(k.baslik, x + 2.5, y + 4, { width: genislikler[i] - 5, height: h - 3, align: hizala, lineBreak: false, ellipsis: true });
        x += genislikler[i];
      });
      y += h;
    };

    const satirCiz = (s, toplamMi = false) => {
      doc.font(toplamMi ? 'Bold' : 'Normal').fontSize(yaziBoyu);
      const metinler = kolonlar.map((k) => pdfHucreMetni(hucreDegeri(s, k), k));
      const yukseklikler = metinler.map((t, i) => doc.heightOfString(t || ' ', { width: genislikler[i] - 5 }));
      const satirYuk = Math.max(13, ...yukseklikler) + 4;
      if (y + satirYuk > altLimit) { doc.addPage(); y = ustBosluk; sayfaUst(false); doc.font(toplamMi ? 'Bold' : 'Normal').fontSize(yaziBoyu); }
      if (toplamMi) doc.rect(sol, y, sayfaGenisligi, satirYuk).fill('#e6f4f8');
      let x = sol;
      kolonlar.forEach((k, i) => {
        const hizala = k.tip === 'para' || k.tip === 'sayi' ? 'right' : 'left';
        doc.fillColor(toplamMi ? R.baslik : R.metin).text(metinler[i] || '', x + 2.5, y + 2, { width: genislikler[i] - 5, height: satirYuk - 1, align: hizala });
        doc.moveTo(x, y + satirYuk).lineTo(x + genislikler[i], y + satirYuk).lineWidth(0.35).strokeColor(R.cizgi).stroke();
        x += genislikler[i];
      });
      doc.moveTo(sol, y).lineTo(sol + sayfaGenisligi, y).lineWidth(0.35).strokeColor(R.cizgi).stroke();
      y += satirYuk;
    };

    doc.info.Title = baslik;
    sayfaUst(true);
    if (!satirlar.length) {
      doc.font('Normal').fontSize(9).fillColor(R.soluk).text('Bu raporda gösterilecek kayıt yok.', sol + 4, y + 10);
      y += 26;
    } else for (const s of satirlar) satirCiz(s);
    if (toplamSatiri) satirCiz(toplamSatiri, true);
    if (dipnot) {
      if (y + 28 > altLimit) { doc.addPage(); y = ustBosluk; sayfaUst(false); }
      y += 8; doc.font('Normal').fontSize(6.8).fillColor(R.soluk).text(dipnot, sol, y, { width: sayfaGenisligi });
      y = doc.y;
    }
    // Alt bilgi: her sayfaya rapor adı, üretim tarihi, sayfa numarası.
    const aralik = doc.bufferedPageRange();
    for (let i = 0; i < aralik.count; i++) {
      const p = aralik.start + i;
      doc.switchToPage(p);
      const eskiAlt = doc.page.margins.bottom; doc.page.margins.bottom = 0;
      doc.font('Normal').fontSize(6.8).fillColor(R.soluk);
      doc.text('DMR-Personel · ' + baslik, sol, doc.page.height - 17, { width: sayfaGenisligi * 0.6, lineBreak: false });
      doc.text(`Sayfa ${i + 1} / ${aralik.count} · ${new Date().toLocaleDateString('tr-TR')}`, sol + sayfaGenisligi * 0.6, doc.page.height - 17, { width: sayfaGenisligi * 0.4, align: 'right', lineBreak: false });
      doc.page.margins.bottom = eskiAlt;
    }
    doc.end();
  });
}
