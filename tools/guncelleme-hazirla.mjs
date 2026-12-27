// Derlenmiş Windows setup dosyası için imzalı guncellemeler/app.json üretir.
// Kullanım: node tools/guncelleme-hazirla.mjs [setup-yolu]
// Notlar: guncellemeler/surum-notlari/<sürüm>.md (yoksa boş not).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { uygulamaManifestiDogrula } from '../lib/guncelleme.js';
import { imzala, jsonYaz, bugun } from './imza-yardimci.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const paket = JSON.parse(fs.readFileSync(path.join(KOK, 'package.json'), 'utf8'));
const surum = paket.version;
const setup = path.resolve(process.argv[2] || path.join(KOK, 'dist', `DMR-Personel-Setup-${surum}.exe`));
if (!fs.existsSync(setup)) { console.error('Setup dosyası bulunamadı: ' + setup); process.exit(1); }
const notDosyasi = path.join(KOK, 'guncellemeler', 'surum-notlari', `${surum}.md`);
const notlar = fs.existsSync(notDosyasi) ? fs.readFileSync(notDosyasi, 'utf8').trim() : '';
const buf = fs.readFileSync(setup);
const surumGuvenli = surum.replace(/[^0-9A-Za-z._-]/g, '');
const manifest = imzala({
  surum,
  yayin_tarihi: bugun(),
  asgari_surum: '2.2.0',
  dosya: `https://github.com/msdemir79/DMR-Personel/releases/download/v${surum}/DMR-Personel-Setup-${surumGuvenli}.exe`,
  boyut: buf.length,
  sha256: crypto.createHash('sha256').update(buf).digest('hex'),
  notlar,
});
const hatalar = uygulamaManifestiDogrula(manifest);
if (hatalar.length) { console.error('Güncelleme bildirimi geçersiz:\n - ' + hatalar.join('\n - ')); process.exit(1); }
jsonYaz(path.join(KOK, 'guncellemeler', 'app.json'), manifest);
console.log(`guncellemeler/app.json imzalandı · sürüm ${surum} · ${buf.length} bayt`);
console.log(`SHA-256: ${manifest.sha256}`);
console.log(`İndirme adresi: ${manifest.dosya}`);
