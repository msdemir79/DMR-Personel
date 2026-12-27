// Rapor üreticileri: CSV/Excel/PDF çıktılarının temel doğrulaması (ağ/DB gerekmez).
import ExcelJS from 'exceljs';
import { raporCsv, raporXlsx, raporPdf } from '../lib/rapor.js';

let hata = 0;
const kontrol = (ad, kosul, ek = '') => { if (!kosul) hata++; console.log(`${kosul ? 'GEÇTİ' : 'KALDI'}  ${ad}${ek ? ' → ' + ek : ''}`); };
const kolonlar = [
  { anahtar: 'ad', baslik: 'Personel', genislik: 26 },
  { anahtar: 'gun', baslik: 'Gün', genislik: 8, tip: 'sayi' },
  { anahtar: 'net', baslik: 'Net Ödeme', genislik: 16, tip: 'para' },
];
const satirlar = [
  { ad: 'ALI YILMAZ', gun: 30, net: 25500 },
  { ad: 'AYSE KAYA', gun: 21, net: 158034.7 },
  { ad: 'ŞÜKRÜ ÇAĞLAYAN ÖZTÜRK', gun: 0, net: 0 },
];
const toplamSatiri = { ad: 'TOPLAM', gun: 51, net: 183534.7 };
const ortak = { baslik: 'Test Raporu', altBaslik: 'Kasım 2026 · Merkez · 3 personel', kolonlar, satirlar, toplamSatiri };

const csv = raporCsv(ortak);
kontrol('CSV UTF-8 BOM ile başlıyor', csv.charCodeAt(0) === 0xFEFF);
kontrol('CSV noktalı virgülle ayrılıyor ve Türkçe karakterleri koruyor', csv.includes('ALI YILMAZ;30;25.500,00') && csv.includes('ŞÜKRÜ ÇAĞLAYAN ÖZTÜRK'));
kontrol('CSV toplam satırı var', csv.trimEnd().split(/\r?\n/).at(-1) === 'TOPLAM;51;183.534,70');

const xbuf = await raporXlsx({ ...ortak, sayfaAdi: 'Test' });
const wb = new ExcelJS.Workbook(); await wb.xlsx.load(xbuf);
const ws = wb.getWorksheet('Test');
kontrol('Excel dosyası açılıyor ve sayfa adı doğru', !!ws);
kontrol('Excel başlık ve alt başlık yazılı', ws.getCell('A1').value === 'Test Raporu' && String(ws.getCell('A2').value).includes('Kasım 2026'));
kontrol('Excel başlık satırı 4. satırda', ws.getCell('A4').value === 'Personel' && ws.getCell('C4').value === 'Net Ödeme');
kontrol('Excel sayısal hücre sayı olarak yazılmış ve para biçimli', ws.getCell('C5').value === 25500 && String(ws.getCell('C5').numFmt).includes('₺'));
kontrol('Excel toplam satırı en sonda', ws.getCell(`A${4 + satirlar.length + 1}`).value === 'TOPLAM' && ws.getCell(`C${4 + satirlar.length + 1}`).value === 183534.7);
kontrol('Excel dondurulmuş başlık ve otomatik filtre var', ws.views[0].state === 'frozen' && (typeof ws.autoFilter === 'string' ? ws.autoFilter.startsWith('A4:') : ws.autoFilter?.from?.row === 4));

const pbuf = await raporPdf({ ...ortak, dipnot: 'Bu bir test dipnotudur: ıİşŞğĞüÜöÖçÇ.' });
kontrol('PDF geçerli bir PDF başlığıyla başlıyor', pbuf.subarray(0, 5).toString() === '%PDF-');
kontrol('PDF dosyası boş değil ve EOF ile bitiyor', pbuf.length > 5000 && pbuf.subarray(-20).toString().includes('%%EOF'));
const cok = await raporPdf({ baslik: 'Uzun Rapor', altBaslik: 'Sayfa sonu testi', kolonlar, satirlar: Array.from({ length: 120 }, (_, i) => ({ ad: `PERSONEL ${i + 1}`, gun: 30, net: 12345.67 })) });
const sayfaSayisi = (cok.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length;
kontrol('Uzun PDF tablosu birden fazla sayfaya bölünüyor', sayfaSayisi >= 3, `sayfa=${sayfaSayisi}`);
kontrol('PDF sıfır/geçersiz hücrelerde de çökmüyor', pbuf.includes(Buffer.from('%PDF')));

console.log(hata ? `\n${hata} rapor testi başarısız` : '\nTüm rapor testleri başarılı');
process.exit(hata ? 1 : 0);
