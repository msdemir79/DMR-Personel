// İmzalı güncelleme bildirimi + yasal parametre seti akışının uçtan uca testi.
// Yerel sahte bir GitHub sunucusu ve taze geçici veritabanı kullanır; gerçek veriye/ağa dokunmaz.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { kanonikJson } from '../lib/guncelleme.js';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
const gecici = fs.mkdtempSync(path.join(os.tmpdir(), 'dmr-guncelleme-'));
const veriKlasoru = path.join(gecici, 'data');
const guncellemeKok = path.join(gecici, 'guncelleme-kok');
fs.mkdirSync(veriKlasoru, { recursive: true });
fs.mkdirSync(guncellemeKok, { recursive: true });
let hata = 0;
const kontrol = (ad, kosul, ek = '') => { if (!kosul) hata++; console.log(`${kosul ? 'GEÇTİ' : 'KALDI'}  ${ad}${ek ? ' → ' + ek : ''}`); };

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const acikYol = path.join(gecici, 'acik-anahtar.pem');
fs.writeFileSync(acikYol, publicKey);

function imzala(veri) {
  const kopya = { ...veri, imza_algo: 'ed25519' };
  delete kopya.imza;
  kopya.imza = crypto.sign(null, Buffer.from(kanonikJson(kopya), 'utf8'), crypto.createPrivateKey(privateKey)).toString('base64');
  return kopya;
}
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const parametreler1 = {
  asgari_ucret_brut_1: 30000, agi_tutari: 0, sgk_isci_oran: 14, sgk_issizlik_oran: 1, sgk_tavan_1: 200000,
  sgk_isveren_oran: 20.75, isveren_issizlik_oran: 2, sgk_indirim_oran: 5,
  vergi_dilimi_1: 150000, vergi_dilimi_oran_1: 15, vergi_dilimi_2: 300000, vergi_dilimi_oran_2: 20,
  vergi_dilimi_3: 700000, vergi_dilimi_oran_3: 27, vergi_dilimi_oran_4: 35,
  vergi_dilimi_4: 5300000, vergi_dilimi_oran_5: 40,
  damga_oran: 0.759, bes_tavan_oran: 30, kidem_tavan: 50000,
};
const parametreler2 = { ...parametreler1, asgari_ucret_brut_1: 33000, sgk_tavan_1: 250000, kidem_tavan: 60000 };
const setYap = (kod, ad, bas, bitis, parametreler) => ({
  kod, ad, gecerlilik_baslangic: bas, gecerlilik_bitis: bitis, yayim_tarihi: bas,
  kaynak: 'Test resmî kaynağı', kaynak_url: 'https://example.gov.tr/test', aciklama: 'Uçtan uca test seti', parametreler,
});
const set1 = setYap('2026-1', '2026 Ocak–Haziran Test', '2026-01-01', '2026-06-30', parametreler1);
const set2 = setYap('2026-2', '2026 Temmuz–Aralık Test', '2026-07-01', '2026-12-31', parametreler2);
const setBuf = (s) => Buffer.from(JSON.stringify(s, null, 2));
const setBufs = { 'setler/2026-1.json': setBuf(set1), 'setler/2026-2.json': setBuf(set2) };
const index = imzala({
  surum: 1, guncellenme_tarihi: '2026-12-28', aciklama: 'Test dizini',
  setler: [
    { kod: set1.kod, ad: set1.ad, gecerlilik_baslangic: set1.gecerlilik_baslangic, gecerlilik_bitis: set1.gecerlilik_bitis, dosya: 'setler/2026-1.json', sha256: sha(setBufs['setler/2026-1.json']), boyut: setBufs['setler/2026-1.json'].length },
    { kod: set2.kod, ad: set2.ad, gecerlilik_baslangic: set2.gecerlilik_baslangic, gecerlilik_bitis: set2.gecerlilik_bitis, dosya: 'setler/2026-2.json', sha256: sha(setBufs['setler/2026-2.json']), boyut: setBufs['setler/2026-2.json'].length },
  ],
});
const setupIcerik = Buffer.from('MZ-DMR-TEST-GUNCELLEME-' + 'x'.repeat(2048));
let appManifest = imzala({
  surum: '9.9.9', yayin_tarihi: '2026-12-28', asgari_surum: '2.2.0',
  dosya: 'http://127.0.0.1:0/DMR-Personel-Setup-9.9.9.exe', boyut: setupIcerik.length, sha256: sha(setupIcerik),
  notlar: 'Test güncelleme notları: imzalı bildirim ve SHA-256 denemesi.',
});
let tamperApp = false, tamperPack = false, tamperIndirme = false;
let mockPort = 0;
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  const gonder = (tur, veri, kod = 200) => { res.writeHead(kod, { 'Content-Type': tur }); res.end(veri); };
  if (u.pathname === '/guncellemeler/app.json') {
    const kopya = JSON.parse(JSON.stringify(appManifest));
    if (tamperApp) kopya.notlar += ' (imza bozuk)';
    return gonder('application/json', JSON.stringify(kopya));
  }
  if (u.pathname === '/mevzuat/index.json') return gonder('application/json', JSON.stringify(index));
  if (u.pathname.startsWith('/mevzuat/setler/')) {
    const buf = setBufs[u.pathname.slice('/mevzuat/'.length)];
    if (!buf) return gonder('text/plain', 'yok', 404);
    if (tamperPack) return gonder('text/plain', buf.toString('utf8').replace('33000', '99999'));
    return gonder('application/json', buf);
  }
  if (u.pathname === '/DMR-Personel-Setup-9.9.9.exe') return gonder('application/octet-stream', tamperIndirme ? Buffer.alloc(setupIcerik.length, 0x21) : setupIcerik);
  return gonder('text/plain', 'yok', 404);
});
await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
mockPort = mock.address().port;
appManifest.dosya = `http://127.0.0.1:${mockPort}/DMR-Personel-Setup-9.9.9.exe`;
// Not: imza yükünde dosya değiştiği için manifesti gerçek portla yeniden imzala.
appManifest = imzala({
  surum: '9.9.9', yayin_tarihi: '2026-12-28', asgari_surum: '2.2.0',
  dosya: appManifest.dosya, boyut: setupIcerik.length, sha256: sha(setupIcerik),
  notlar: 'Test güncelleme notları: imzalı bildirim ve SHA-256 denemesi.',
});

const portBul = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const port = await portBul();
const sunucu = spawn(process.execPath, ['server.js'], {
  cwd: KOK,
  env: { ...process.env, PORT: String(port), DMR_DATA_DIR: veriKlasoru, DMR_GUNCELLEME_URL: `http://127.0.0.1:${mockPort}/`, DMR_IMZA_ACIK_ANAHTARI: acikYol, DMR_OTOMATIK_GUNCELLEME: '0', DMR_GUNCELLEME_KOK: guncellemeKok },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let log = ''; sunucu.stdout.on('data', (d) => log += d); sunucu.stderr.on('data', (d) => log += d);
let cookie = '';
const istek = async (yol, opts = {}, ck = cookie) => {
  const r = await fetch(`http://127.0.0.1:${port}${yol}`, {
    ...opts, headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}), ...(opts.headers || {}) },
    body: opts.data !== undefined ? JSON.stringify(opts.data) : undefined,
  });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
try {
  let ayakta = false;
  for (let i = 0; i < 80; i++) { if (sunucu.exitCode !== null) break; try { if ((await fetch(`http://127.0.0.1:${port}/`)).ok) { ayakta = true; break; } } catch { } await bekle(200); }
  if (!ayakta) throw new Error('Test sunucusu açılamadı:\n' + log);
  // app manifestini portla imzala (dosya alanı gerçek porta dönük)
  tamperApp = false;
  const login = await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'admin', sifre: 'admin' } });
  kontrol('giriş', login.status === 200 && login.json.kullanici_adi === 'admin');

  let d = await istek('/api/guncelleme/durum');
  kontrol('imzalı güncelleme bildirimi okundu', d.status === 200 && d.json.aktif === true && d.json.uygulama?.surum === '9.9.9' && d.json.uygulama?.guncellemeVar === true, JSON.stringify(d.json.hata || ''));
  kontrol('imzalı yasal dizin okundu: 2 yeni set', d.json.mevzuat?.yeniSetler?.length === 2 && d.json.yerelMevzuat?.length === 0);

  const yetkisiz = await istek('/api/guncelleme/durum', {}, 'yok');
  kontrol('güncelleme uçları oturumsuz erişime kapalı', yetkisiz.status === 401);

  let p = await istek('/api/mevzuat/onizleme', { method: 'POST', data: { kod: '2026-1' } });
  kontrol('yasal set önizlemesi indi, imza ve SHA doğrulandı', p.status === 200 && p.json.set?.kod === '2026-1' && p.json.farklar?.length >= 16, JSON.stringify(p.json.hata || ''));
  kontrol('önizlemede alan etiketleri ve eski/yeni değerler var', p.json.farklar?.some((f) => f.anahtar === 'asgari_ucret_brut_1' && f.yeni === 30000 && f.etiket));

  tamperPack = true;
  p = await istek('/api/mevzuat/onizleme', { method: 'POST', data: { kod: '2026-2' } });
  kontrol('SHA-256 uyuşmayan yasal set reddedildi', p.status === 400 && /SHA-256/i.test(p.json.hata || ''), p.json.hata || '');
  tamperPack = false;

  let u = await istek('/api/mevzuat/uygula', { method: 'POST', data: { kod: '2026-1' } });
  kontrol('2026-1 yasal seti uygulandı', u.status === 200 && u.json.set?.aktif === true && Array.isArray(u.json.etkilenenBordro), JSON.stringify(u.json.hata || ''));
  let donem = await istek('/api/mevzuat/donem?yil=2026&ay=3');
  kontrol('Mart 2026 için yasal set etkin ve ayarlar tam', donem.status === 200 && donem.json.set?.kod === '2026-1' && donem.json.eksikAyarlar.length === 0 && donem.json.ayarHatalari.length === 0, JSON.stringify(donem.json));

  const yeniP = await istek('/api/personel', { method: 'POST', data: { sube_id: 1, ad_soyad: 'YASAL TEST', sicil: 'T-01', giris_tarihi: '2020-01-15', net_maas: 0, brut_maas: 30000, gunluk_calisma_saati: 8, haftalik_calisma_saati: 45, durum: 'calisan' } });
  kontrol('resmî bordro için personel eklendi', yeniP.status === 200 && yeniP.json.id > 0);
  const maas = await istek('/api/maas-hesapla', { method: 'POST', data: { yil: 2026, ay: 3, profil: 'resmi', sube_id: 1 } });
  kontrol('resmî bordro yasal setten hesaplandı', maas.status === 200 && maas.json.mevzuatKodu === '2026-1' && maas.json.adet === 1, JSON.stringify(maas.json));
  const bordro = await istek('/api/bordro?yil=2026&ay=3&profil=resmi&sube_id=1');
  kontrol('bordro satırında kullanılan mevzuat kodu saklandı', bordro.json.rows?.[0]?.mevzuat_kodu === '2026-1');

  tamperPack = true;
  p = await istek('/api/mevzuat/onizleme', { method: 'POST', data: { kod: '2026-2' } });
  tamperPack = false;
  kontrol('ikinci setin SHA-256 doğrulaması başarısız olunca uygulanabilir durum yok', p.status === 400);

  p = await istek('/api/mevzuat/onizleme', { method: 'POST', data: { kod: '2026-2' } });
  kontrol('ikinci set önizlemesi önceki setle karşılaştırılıyor', p.status === 200 && p.json.mevcutSetKodu === '2026-1' && p.json.farklar?.some((f) => f.anahtar === 'sgk_tavan_1' && f.eski === 200000 && f.yeni === 250000), JSON.stringify(p.json));
  u = await istek('/api/mevzuat/uygula', { method: 'POST', data: { kod: '2026-2' } });
  kontrol('2026-2 yasal seti uygulandı', u.status === 200 && u.json.set?.kod === '2026-2');
  const mart = await istek('/api/mevzuat/donem?yil=2026&ay=3');
  const agustos = await istek('/api/mevzuat/donem?yil=2026&ay=8');
  kontrol('etkin tarih seçimi: Mart 2026 → 2026-1, Ağustos 2026 → 2026-2', mart.json.set?.kod === '2026-1' && agustos.json.set?.kod === '2026-2');
  const liste = await istek('/api/mevzuat');
  kontrol('iki yasal set de yerel listede etkin', liste.json.setler?.length === 2 && liste.json.setler.every((s) => s.aktif));
  d = await istek('/api/guncelleme/durum');
  kontrol('yeni set bildirimi tüketildi', d.json.mevzuat?.yeniSetler?.length === 0, JSON.stringify(d.json.mevzuat?.yeniSetler));

  // Yetki: normal kullanıcı yasal set uygulayamaz.
  await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'normal', sifre: 'test1234', ad_soyad: 'Normal', yetki: 'kullanici' } });
  const lr = await fetch(`http://127.0.0.1:${port}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kullanici_adi: 'normal', sifre: 'test1234' }) });
  const normalCookie = (lr.headers.get('set-cookie') || '').split(';')[0];
  let r = await istek('/api/mevzuat/uygula', { method: 'POST', data: { kod: '2026-1' } }, normalCookie);
  kontrol('normal kullanıcı yasal set uygulayamaz (403)', r.status === 403, String(r.status));
  // admin çerezini geri yükle
  await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'admin', sifre: 'admin' } });

  tamperApp = true;
  let denetim = await istek('/api/guncelleme/denetle', { method: 'POST' });
  kontrol('imzası bozuk uygulama bildirimi reddedildi', denetim.status === 200 && /imza/i.test(denetim.json.hata || ''), denetim.json.hata || '');
  tamperApp = false;
  denetim = await istek('/api/guncelleme/denetle', { method: 'POST' });
  kontrol('imza düzelince denetim tekrar başarılı', denetim.status === 200 && !denetim.json.hata, denetim.json.hata || '');
  kontrol('güncelleme mevcut sürümden yeni', denetim.json.uygulama?.guncellemeVar === true && denetim.json.mevcutSurum === '2.2.0');

  tamperIndirme = true;
  let indir = await istek('/api/guncelleme/uygulama/indir', { method: 'POST' });
  kontrol('SHA-256 uyuşmayan güncelleme dosyası reddedildi', indir.status === 400 && /SHA-256/i.test(indir.json.hata || ''), indir.json.hata || '');
  tamperIndirme = false;
  indir = await istek('/api/guncelleme/uygulama/indir', { method: 'POST' });
  kontrol('güncelleme dosyası indi ve SHA-256 ile doğrulandı', indir.status === 200 && indir.json.indirme?.durum === 'hazir' && indir.json.indirme?.yuzde === 100, JSON.stringify(indir.json.hata || ''));
  const dosya = indir.json.indirme?.dosya || '';
  kontrol('indirilen kurulum güncelleme klasöründe ve özet doğru', dosya && fs.existsSync(dosya) && sha(fs.readFileSync(dosya)) === sha(setupIcerik));
  d = await istek('/api/guncelleme/durum');
  kontrol('durum uç noktası indirme hazır bilgisini veriyor', d.json.indirme?.durum === 'hazir' && d.json.indirme?.surum === '9.9.9');
  const kur = await istek('/api/guncelleme/uygulama/kur', { method: 'POST' });
  kontrol('geliştirme kopyasında kurulum başlatıcısı yoksa anlamlı 400', kur.status === 400 && /geliştirme|başlatıcı/i.test(kur.json.hata || ''), kur.json.hata || '');

  console.log(hata ? `\n${hata} güncelleme testi başarısız` : '\nTüm güncelleme/mevzuat testleri başarılı');
} catch (e) {
  console.error('Test hatası:', e.message);
  if (log) console.error('Sunucu logu:\n' + log);
  hata++;
} finally {
  sunucu.kill();
  await bekle(300);
  mock.close();
  await bekle(150);
  try { fs.rmSync(gecici, { recursive: true, force: true }); } catch { }
}
process.exit(hata ? 1 : 0);
