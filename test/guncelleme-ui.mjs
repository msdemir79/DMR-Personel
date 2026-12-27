// Güncellemeler ekranının tarayıcı testi: sahte imzalı GitHub sunucusu, taze geçici DB.
// Kullanım: node test/guncelleme-ui.mjs [--gorsel]
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { kanonikJson } from '../lib/guncelleme.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GORSEL = process.argv.includes('--gorsel');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const yollar = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
const CHROME = yollar.find((p) => fs.existsSync(p));
if (!CHROME) { console.error('Chrome/Edge bulunamadı. CHROME_PATH ortam değişkenini ayarlayın.'); process.exit(2); }
if (typeof WebSocket === 'undefined') { console.error('Bu Node sürümünde WebSocket yok.'); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmr-guncelleme-ui-'));
const dataDir = path.join(tmp, 'data'); fs.mkdirSync(dataDir);
const updKok = path.join(tmp, 'update-kok'); fs.mkdirSync(updKok);
const chromeProfil = path.join(tmp, 'chrome'); fs.mkdirSync(chromeProfil);
const gorselDizin = path.join(KOK, 'docs', 'screenshots');
if (GORSEL) fs.mkdirSync(gorselDizin, { recursive: true });
const bekle = async (fn, ms = 12000, etiket = '') => { const bitis = Date.now() + ms; while (Date.now() < bitis) { try { const v = await fn(); if (v) return v; } catch { } await sleep(100); } throw new Error('Zaman aşımı: ' + etiket); };
let server, chrome, cdp, mock, hataVar = false;
const konsolHatalari = [], agHatalari = [], adimlar = [];
const adim = (s) => { adimlar.push(s); console.log('  ✓ ' + s); };
class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.dinleyici = new Map(); ws.addEventListener('message', (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return; } for (const f of this.dinleyici.get(m.method) || []) f(m.params || {}); }); }
  static async ac(url) { const ws = new WebSocket(url); await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('WebSocket bağlantı hatası')), { once: true }); }); return new CDP(ws); }
  on(method, fn) { if (!this.dinleyici.has(method)) this.dinleyici.set(method, []); this.dinleyici.get(method).push(fn); }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async js(ifade) { const r = await this.send('Runtime.evaluate', { expression: ifade, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('Sayfa hatası: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result?.value; }
  async ekranAdi(ad) { if (!GORSEL) return; const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(gorselDizin, ad), Buffer.from(data, 'base64')); }
}

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const acikYol = path.join(tmp, 'acik.pem'); fs.writeFileSync(acikYol, publicKey);
const imzala = (veri) => { const k = { ...veri, imza_algo: 'ed25519' }; delete k.imza; k.imza = crypto.sign(null, Buffer.from(kanonikJson(k), 'utf8'), crypto.createPrivateKey(privateKey)).toString('base64'); return k; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const param = { asgari_ucret_brut_1: 33000, agi_tutari: 0, sgk_isci_oran: 14, sgk_issizlik_oran: 1, sgk_tavan_1: 250000, sgk_isveren_oran: 20.75, isveren_issizlik_oran: 2, sgk_indirim_oran: 5, vergi_dilimi_1: 150000, vergi_dilimi_oran_1: 15, vergi_dilimi_2: 300000, vergi_dilimi_oran_2: 20, vergi_dilimi_3: 700000, vergi_dilimi_oran_3: 27, vergi_dilimi_oran_4: 35, vergi_dilimi_4: 5300000, vergi_dilimi_oran_5: 40, damga_oran: 0.759, bes_tavan_oran: 30, kidem_tavan: 60000 };
const set = { kod: '2026-2', ad: '2026 Temmuz–Aralık Test Seti', gecerlilik_baslangic: '2026-07-01', gecerlilik_bitis: '2026-12-31', yayim_tarihi: '2026-07-01', kaynak: 'Test resmî kaynağı', kaynak_url: 'https://example.gov.tr/test', aciklama: 'Arayüz testi için örnek yasal set.', parametreler: param };
const setBuf = Buffer.from(JSON.stringify(set, null, 2));
const index = imzala({ surum: 1, guncellenme_tarihi: '2026-12-28', aciklama: 'Test', setler: [{ kod: set.kod, ad: set.ad, gecerlilik_baslangic: set.gecerlilik_baslangic, gecerlilik_bitis: set.gecerlilik_bitis, dosya: 'setler/2026-2.json', sha256: sha(setBuf), boyut: setBuf.length }] });
const setupBuf = Buffer.alloc(180000, 0x44);
let manifest = null;
mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/guncellemeler/app.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(manifest)); }
  if (u.pathname === '/mevzuat/index.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(index)); }
  if (u.pathname === '/mevzuat/setler/2026-2.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(setBuf); }
  if (u.pathname === '/DMR-Personel-Setup-9.9.9.exe') {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': setupBuf.length });
    let off = 0; const parca = Math.ceil(setupBuf.length / 16);
    const yaz = () => { if (off >= setupBuf.length) return res.end(); res.write(setupBuf.subarray(off, off + parca)); off += parca; setTimeout(yaz, 180); };
    yaz(); return;
  }
  res.writeHead(404); res.end('yok');
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const mockPort = mock.address().port;
manifest = imzala({ surum: '9.9.9', yayin_tarihi: '2026-12-28', asgari_surum: '2.2.0', dosya: `http://127.0.0.1:${mockPort}/DMR-Personel-Setup-9.9.9.exe`, boyut: setupBuf.length, sha256: sha(setupBuf), notlar: 'Test güncellemesi: daha hızlı raporlar, düzeltmeler ve yeni güncelleme ekranı.' });

try {
  const port = 18000 + Math.floor(Math.random() * 200);
  const debugPort = 9500 + Math.floor(Math.random() * 200);
  const base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], { cwd: KOK, env: { ...process.env, PORT: String(port), DMR_DATA_DIR: dataDir, DMR_GUNCELLEME_URL: `http://127.0.0.1:${mockPort}/`, DMR_IMZA_ACIK_ANAHTARI: acikYol, DMR_OTOMATIK_GUNCELLEME: '0', DMR_GUNCELLEME_KOK: updKok }, stdio: ['ignore', 'pipe', 'pipe'] });
  let sunucuLog = ''; server.stdout.on('data', (d) => sunucuLog += d); server.stderr.on('data', (d) => sunucuLog += d);
  await bekle(async () => (await fetch(base + '/')).ok, 12000, 'sunucu açılışı');
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-features=Translate', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${chromeProfil}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  const hedef = await bekle(async () => { const l = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); return l.find((t) => t.type === 'page'); }, 15000, 'tarayıcı');
  cdp = await CDP.ac(hedef.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable'); await cdp.send('Page.enable'); await cdp.send('Log.enable'); await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  cdp.on('Runtime.exceptionThrown', (p) => konsolHatalari.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') konsolHatalari.push(p.args?.map((a) => a.value || a.description).join(' ')); });
  cdp.on('Log.entryAdded', (p) => { if (p.entry?.level === 'error') konsolHatalari.push(p.entry.text); });
  cdp.on('Network.responseReceived', (p) => { if (p.response?.status >= 400) agHatalari.push(`${p.response.status} ${p.response.url}`); });
  await cdp.send('Page.navigate', { url: base + '/' });
  await bekle(() => cdp.js("document.readyState==='complete' && !!document.querySelector('#loginForm')"), 10000, 'giriş');
  await cdp.js(`(() => { const f=document.querySelector('#loginForm'); f.querySelector('[name=kullanici_adi]').value='admin'; f.querySelector('[name=sifre]').value='admin'; f.querySelector('#btnGiris').click(); })()`);
  await bekle(() => cdp.js("!!S.bs && S.admin && !document.querySelector('#navGuncelleme').hidden"), 12000, 'giriş');
  await bekle(() => cdp.js("S.guncelleme && S.guncelleme.uygulama && S.guncelleme.uygulama.surum==='9.9.9' && (S.guncelleme.mevzuat?.yeniSetler||[]).length===1"), 12000, 'güncelleme durumu');
  const banner = await cdp.js("document.querySelector('#dashGuncelleme').textContent");
  if (!banner.includes('9.9.9') || !banner.includes('2026 Temmuz') || !banner.includes('Yasal Sabitleri GitHub')) throw new Error('Genel Bakış güncelleme/ilk kurulum bildirimi eksik: ' + banner);
  const rozet = await cdp.js("document.querySelector('#guncellemeRozet').hidden + ':' + document.querySelector('#guncellemeRozet').textContent");
  if (rozet.startsWith('true')) throw new Error('Güncelleme menü rozeti görünmüyor: ' + rozet);
  adim('Genel Bakış: uygulama + yasal set bildirimi ve menü rozeti göründü');

  await cdp.js("document.querySelector('.navItem[data-view=guncelleme]').click()");
  await bekle(() => cdp.js("S.view==='guncelleme' && document.querySelector('#guncellemeUygulamaKart').textContent.includes('v9.9.9') && !!document.querySelector('[data-guncelleme-indir]') && !!document.querySelector('[data-guncelleme-onizle]')"), 10000, 'güncellemeler ekranı');
  await cdp.ekranAdi('14-guncellemeler.png');
  adim('Güncellemeler ekranı: yeni uygulama sürümü ve yeni yasal set listelendi');

  await cdp.js("document.querySelector('[data-guncelleme-indir]').click()");
  await bekle(() => cdp.js("!!document.querySelector('#guncellemeUygulamaKart [role=progressbar]') || !!document.querySelector('[data-guncelleme-kur]')"), 5000, 'indirme ilerlemesi veya hazır düğmesi');
  const ilerlemeGoruldu = await cdp.js("!!document.querySelector('#guncellemeUygulamaKart [role=progressbar]')");
  await bekle(() => cdp.js("!!document.querySelector('[data-guncelleme-kur]') && S.guncelleme?.indirme?.durum==='hazir'"), 20000, 'güncelleme hazır');
  adim('Güncelleme indirildi, ilerleme çubuğu ve “Kur ve Yeniden Başlat” düğmesi hazır' + (ilerlemeGoruldu ? '' : ' (ilerleme anı yakalanamadı)'));

  await cdp.js("document.querySelector('[data-guncelleme-onizle]').click()");
  await bekle(() => cdp.js("!document.querySelector('#modalSar').hidden && document.querySelector('#modalGovde h2')?.textContent.includes('Yasal Parametre') && document.querySelectorAll('.farkTablo tbody tr').length>=16"), 12000, 'yasal set önizleme');
  await cdp.ekranAdi('15-yasal-set-onizleme.png');
  adim('Yasal set önizleme penceresi: kaynak, tarih aralığı ve fark tablosu açıldı');
  await cdp.js("document.querySelector('#modalGovde [data-kaydet]').click()");
  await bekle(() => cdp.js("S.donemMevzuat?.set?.kod==='2026-2' && (S.guncelleme?.mevzuat?.yeniSetler||[]).length===0 && document.querySelector('#guncellemeYerelKart').textContent.includes('2026-2')"), 15000, 'yasal set uygulanmış');
  if (!(await cdp.js("document.querySelector('#dashGuncelleme') && S.bs.eksikAyarlar.length===0"))) throw new Error('Uygulama sonrası resmî ayarlar hâlâ eksik');
  await cdp.ekranAdi('16-guncellemeler-uygulandi.png');
  adim('Yasal set yönetici onayıyla uygulandı, bildirim tüketildi ve yerel set listesi güncellendi');

  await cdp.js("document.querySelector('.navItem[data-view=dashboard]').click()");
  await bekle(() => cdp.js("S.view==='dashboard' && S.donemMevzuat?.set?.kod==='2026-2' && document.querySelector('#dashKpi').children.length===8 && document.querySelector('#dashGuncelleme').textContent.includes('9.9.9') && !document.querySelector('#dashGuncelleme').textContent.includes('Yeni yasal parametre seti')"), 10000, 'genel bakışa dönüş');
  const sonBanner = await cdp.js("document.querySelector('#dashGuncelleme').textContent");
  if (!sonBanner.includes('9.9.9') || sonBanner.includes('Yeni yasal parametre seti')) throw new Error('Genel Bakış güncelleme bildirimi beklenmeyen durumda: ' + sonBanner);
  adim('Genel bakışa dönüldü; bildirim durumu tazelendi');

  if (konsolHatalari.length) { console.error('Konsol hataları:\n ' + konsolHatalari.join('\n ')); hataVar = true; }
  if (agHatalari.length) { console.error('Ağ hataları:\n ' + agHatalari.join('\n ')); hataVar = true; }
  console.log(hataVar ? '\nGüncelleme arayüz testi BAŞARISIZ' : `\nGüncelleme arayüz testi başarılı (${adimlar.length} adım)`);
} catch (e) {
  console.error('Güncelleme arayüz testi BAŞARISIZ:', e.message);
  hataVar = true;
} finally {
  try { if (cdp) cdp.ws.close(); } catch { }
  try { if (chrome) chrome.kill(); } catch { }
  try { if (server) server.kill(); } catch { }
  try { if (mock) mock.close(); } catch { }
  await sleep(400);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { }
}
process.exit(hataVar ? 1 : 0);
