// Uçtan uca testleri gerçek veri klasörüne dokunmadan, taze ve geçici bir veritabanında çalıştırır.
// Kullanım: npm run test:e2e   (veya doğrudan: node test/e2e-calistir.mjs)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const veriKlasoru = fs.mkdtempSync(path.join(os.tmpdir(), 'dmr-e2e-'));
const port = 17500 + Math.floor(Math.random() * 300);
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

const sunucu = spawn(process.execPath, ['server.js'], {
  cwd: KOK, env: { ...process.env, PORT: String(port), DMR_DATA_DIR: veriKlasoru, DMR_GUNCELLEME_KAPALI: '1', DMR_OTOMATIK_GUNCELLEME: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
});
let sunucuLog = ''; sunucu.stdout.on('data', (d) => sunucuLog += d); sunucu.stderr.on('data', (d) => sunucuLog += d);
let cikisKodu = 1;
try {
  let ayakta = false;
  for (let i = 0; i < 60; i++) {
    if (sunucu.exitCode !== null) break;
    try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) { ayakta = true; break; } } catch { /* açılmadı, bekle */ }
    await bekle(200);
  }
  if (!ayakta) throw new Error('Geçici sunucu açılamadı:\n' + sunucuLog);
  console.log(`Geçici veritabanı: ${veriKlasoru} · port ${port}`);
  const e2e = spawn(process.execPath, ['test/e2e.mjs'], { cwd: KOK, env: { ...process.env, PORT: String(port) }, stdio: 'inherit' });
  cikisKodu = await new Promise((resolve) => e2e.on('close', (kod) => resolve(kod ?? 1)));
} catch (e) {
  console.error(e.message);
  cikisKodu = 1;
} finally {
  sunucu.kill();
  await bekle(350);
  try { fs.rmSync(veriKlasoru, { recursive: true, force: true }); } catch { /* kilitliyse geçici klasörde kalır */ }
}
process.exit(cikisKodu);
