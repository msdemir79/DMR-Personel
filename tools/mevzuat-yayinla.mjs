// mevzuat/setler/*.json dosyalarını doğrular, mevzuat/index.json üretir ve imzalar.
// Kullanım: node tools/mevzuat-yayinla.mjs
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mevzuatSetiDogrula, mevzuatIndexDogrula } from '../lib/guncelleme.js';
import { mevzuatParametreHatalari } from '../lib/mevzuat.js';
import { imzala, jsonYaz, bugun } from './imza-yardimci.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const setKlasoru = path.join(KOK, 'mevzuat', 'setler');
const indexYolu = path.join(KOK, 'mevzuat', 'index.json');

if (!fs.existsSync(setKlasoru)) fs.mkdirSync(setKlasoru, { recursive: true });
const dosyalar = fs.readdirSync(setKlasoru).filter((f) => f.toLowerCase().endsWith('.json')).sort();
const setler = [];
const kodlar = new Set();
let hata = false;
for (const dosya of dosyalar) {
  const tam = path.join(setKlasoru, dosya);
  let veri;
  try { veri = JSON.parse(fs.readFileSync(tam, 'utf8')); }
  catch (e) { console.error(`HATA ${dosya}: geçerli JSON değil: ${e.message}`); hata = true; continue; }
  const kontrol = mevzuatSetiDogrula(veri);
  const paramHatalari = kontrol.length ? [] : mevzuatParametreHatalari(veri.parametreler);
  const hatalar = [...kontrol, ...paramHatalari];
  if (kodlar.has(veri.kod)) hatalar.push(`kod birden fazla dosyada kullanılmış: ${veri.kod}`);
  if (hatalar.length) { console.error(`HATA ${dosya}:\n - ${hatalar.join('\n - ')}`); hata = true; continue; }
  kodlar.add(veri.kod);
  const buf = fs.readFileSync(tam);
  setler.push({
    kod: veri.kod, ad: veri.ad,
    gecerlilik_baslangic: veri.gecerlilik_baslangic, gecerlilik_bitis: veri.gecerlilik_bitis,
    dosya: 'setler/' + dosya,
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    boyut: buf.length,
  });
}
if (hata) process.exit(1);
setler.sort((a, b) => a.gecerlilik_baslangic.localeCompare(b.gecerlilik_baslangic) || a.kod.localeCompare(b.kod));
const index = imzala({
  surum: 1,
  guncellenme_tarihi: bugun(),
  aciklama: 'DMR-Personel imzalı yasal parametre setleri. En güncel resmî sabitler bu dizinden alınır.',
  setler,
});
const kontroller = mevzuatIndexDogrula(index);
if (kontroller.length) { console.error('Dizin doğrulanamadı:\n - ' + kontroller.join('\n - ')); process.exit(1); }
jsonYaz(indexYolu, index);
console.log(`mevzuat/index.json imzalandı · ${setler.length} yasal set`);
for (const s of setler) console.log(` - ${s.kod}: ${s.ad} (${s.gecerlilik_baslangic} → ${s.gecerlilik_bitis})`);
if (!setler.length) console.log('Henüz yayınlanmış yasal set yok. mevzuat/setler klasörüne gerçek değerli JSON ekleyip yeniden çalıştırın.');
