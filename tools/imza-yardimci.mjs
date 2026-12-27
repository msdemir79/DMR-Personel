// DMR-Personel yayın manifestlerini Ed25519 ile imzalar.
// Özel anahtar depoya konmaz: %USERPROFILE%\.dmr-personel\guncelleme-imzalama-anahtari.pem
// veya DMR_IMZA_ANAHTARI ortam değişkenindeki dosya kullanılır.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kanonikJson } from '../lib/guncelleme.js';

export function anahtarYolu() {
  return process.env.DMR_IMZA_ANAHTARI || path.join(os.homedir(), '.dmr-personel', 'guncelleme-imzalama-anahtari.pem');
}

export function imzala(veri) {
  const anahtar = fs.readFileSync(anahtarYolu(), 'utf8');
  const imzalanacak = { ...veri, imza_algo: 'ed25519' };
  delete imzalanacak.imza;
  const metin = Buffer.from(kanonikJson(imzalanacak), 'utf8');
  imzalanacak.imza = crypto.sign(null, metin, crypto.createPrivateKey(anahtar)).toString('base64');
  return imzalanacak;
}

export function jsonYaz(yol, veri) {
  fs.mkdirSync(path.dirname(yol), { recursive: true });
  fs.writeFileSync(yol, JSON.stringify(veri, null, 2) + '\n', 'utf8');
}

export function bugun() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
