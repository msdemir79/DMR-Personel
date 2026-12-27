// DMR-Personel — isteğe bağlı arayüz duman testi.
// Gerçek veri klasörüne dokunmaz: taze ve geçici bir veritabanına örnek veriyi kendisi ekler.
// Kullanım: node test/ui-kontrol.mjs [--gorsel]
// Gerekli: Chrome/Edge ve Node 22+ (WebSocket). CHROME_PATH ile tarayıcı yolu verilebilir.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GORSEL = process.argv.includes('--gorsel');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bulunacakTarayicilar = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const CHROME = bulunacakTarayicilar.find((p) => fs.existsSync(p));
if (!CHROME) { console.error('Chrome/Edge bulunamadı. CHROME_PATH ortam değişkenini ayarlayın.'); process.exit(2); }
if (typeof WebSocket === 'undefined') { console.error('Bu Node sürümünde WebSocket yok (Node 22+ gerekli).'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dmr-ui-'));
const dataDir = path.join(tmp, 'data'); fs.mkdirSync(dataDir);
const chromeProfil = path.join(tmp, 'chrome'); fs.mkdirSync(chromeProfil);
const port = 17400 + Math.floor(Math.random() * 200);
const debugPort = 9300 + Math.floor(Math.random() * 200);
const base = `http://127.0.0.1:${port}`;
const gorselDizin = path.join(KOK, 'docs', 'screenshots');
if (GORSEL) fs.mkdirSync(gorselDizin, { recursive: true });
let server, chrome, cdp, hataVar = false;
const konsolHatalari = [], agHatalari = [], adimlar = [];
const adim = (s) => { adimlar.push(s); console.log('  ✓ ' + s); };
const bekle = async (fn, ms = 12000, etiket = '') => {
  const bitis = Date.now() + ms;
  while (Date.now() < bitis) {
    try { const v = await fn(); if (v) return v; } catch { /* yeniden dene */ }
    await sleep(100);
  }
  throw new Error(`Zaman aşımı: ${etiket}`);
};

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.dinleyici = new Map();
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.id) { const p = this.pending.get(m.id); if (!p) return; this.pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return; }
      for (const f of this.dinleyici.get(m.method) || []) f(m.params || {});
    });
  }
  static async ac(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.addEventListener('open', res, { once: true }); ws.addEventListener('error', () => rej(new Error('WebSocket bağlantı hatası')), { once: true }); });
    return new CDP(ws);
  }
  on(method, fn) { if (!this.dinleyici.has(method)) this.dinleyici.set(method, []); this.dinleyici.get(method).push(fn); }
  send(method, params = {}) { const id = ++this.id; return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async js(ifade) {
    const r = await this.send('Runtime.evaluate', { expression: ifade, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Sayfa hatası: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  }
  async ekranAdi(ad) {
    if (!GORSEL) return;
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(path.join(gorselDizin, ad), Buffer.from(data, 'base64'));
  }
}

try {
  // ---- sunucu ----
  server = spawn(process.execPath, ['server.js'], { cwd: KOK, env: { ...process.env, PORT: String(port), DMR_DATA_DIR: dataDir, DMR_GUNCELLEME_KAPALI: '1', DMR_OTOMATIK_GUNCELLEME: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let sunucuLog = ''; server.stdout.on('data', (d) => sunucuLog += d); server.stderr.on('data', (d) => sunucuLog += d);
  await bekle(async () => (await fetch(base + '/')).ok, 12000, 'sunucu açılışı');
  adim('Sunucu taze ve geçici veritabanıyla açıldı');
  const lr = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kullanici_adi: 'admin', sifre: 'admin' }) });
  if (!lr.ok) throw new Error('Geçici sunucuya admin girişi yapılamadı');
  const cerez = lr.headers.get('set-cookie').split(';')[0];
  const apiCagir = async (yol, method = 'GET', data) => {
    const r = await fetch(base + yol, { method, headers: { 'Content-Type': 'application/json', Cookie: cerez }, body: data === undefined ? undefined : JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${yol} -> ${r.status} ${JSON.stringify(j)}`);
    return j;
  };
  const ornekAyar = { asgari_ucret_brut_1: '30000', sgk_tavan_1: '250000', sgk_isci_oran: '14', sgk_issizlik_oran: '1', sgk_isveren_oran: '20.75', isveren_issizlik_oran: '2', sgk_indirim_oran: '5', damga_oran: '0.759', vergi_dilimi_1: '150000', vergi_dilimi_oran_1: '15', vergi_dilimi_2: '300000', vergi_dilimi_oran_2: '20', vergi_dilimi_3: '600000', vergi_dilimi_oran_3: '27', vergi_dilimi_oran_4: '35' };
  await apiCagir('/api/ayar', 'PUT', ornekAyar);
  const subeId = (await apiCagir('/api/bootstrap')).subeler[0].id;
  const dep = await apiCagir('/api/departman', 'POST', { kod: '01', adi: 'ÜRETİM', sube_id: subeId });
  const mes = await apiCagir('/api/meslek', 'POST', { adi: 'OPERATÖR' });
  const temel = { sube_id: subeId, departman_id: dep.id, meslek_id: mes.id, gunluk_calisma_saati: 8, haftalik_calisma_saati: 45, agi_dahil: 1, durum: 'calisan' };
  const p1 = await apiCagir('/api/personel', 'POST', { ...temel, sicil: 'P-001', tc_no: '12345678901', ad_soyad: 'ALI YILMAZ', cinsiyet: 'E', giris_tarihi: '2025-01-15', telefon: '0555 111 2233', net_maas: 45000, brut_maas: 45000 });
  const p2 = await apiCagir('/api/personel', 'POST', { ...temel, sicil: '', ad_soyad: 'AYSE KAYA', cinsiyet: 'K', giris_tarihi: '2025-02-01', net_maas: 30000, brut_maas: 30000 });
  const TY = 2026, TA = 11, gunSayisi = new Date(TY, TA, 0).getDate();
  const gunler = () => Array.from({ length: gunSayisi }, (_, i) => { const gun = i + 1; const gunHafta = new Date(TY, TA - 1, gun).getDay(); return { gun, durum: gunHafta === 0 || gunHafta === 6 ? 'T' : 'C', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0 }; });
  await apiCagir('/api/puantaj', 'PUT', { yil: TY, ay: TA, satirlar: [{ personel_id: p1.id, gunler: gunler() }, { personel_id: p2.id, gunler: gunler() }] });
  await apiCagir('/api/avans', 'POST', { personel_id: p1.id, yil: TY, ay: TA, tutar: 11000, tarih: '2026-11-03' });
  await apiCagir('/api/avans', 'POST', { personel_id: p2.id, yil: TY, ay: TA, tutar: 8000, tarih: '2026-11-02' });
  await apiCagir('/api/maas-hesapla', 'POST', { yil: TY, ay: TA, profil: 'net', sube_id: subeId });
  await apiCagir('/api/izin', 'POST', { personel_id: p1.id, tur: 'YILLIK', baslangic: '2026-12-14', bitis: '2026-12-15', ucretli: true, aciklama: 'Örnek yıllık izin talebi' });
  adim('Geçici veritabanına örnek parametreler, 2 personel, puantaj, avans, net bordro ve bekleyen izin talebi eklendi');

  // ---- tarayıcı ----
  chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-features=Translate', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${chromeProfil}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
  const hedef = await bekle(async () => { const l = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); return l.find((t) => t.type === 'page'); }, 15000, 'tarayıcı açılışı');
  cdp = await CDP.ac(hedef.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable'); await cdp.send('Page.enable'); await cdp.send('Log.enable'); await cdp.send('Network.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  cdp.on('Runtime.exceptionThrown', (p) => konsolHatalari.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') konsolHatalari.push(p.args?.map((a) => a.value || a.description).join(' ')); });
  cdp.on('Log.entryAdded', (p) => { if (p.entry?.level === 'error') konsolHatalari.push(p.entry.text); });
  cdp.on('Network.responseReceived', (p) => { if (p.response?.status >= 400) agHatalari.push(`${p.response.status} ${p.response.url}`); });
  await cdp.send('Page.navigate', { url: base + '/' });
  await bekle(() => cdp.js("document.readyState==='complete' && !!document.querySelector('#loginForm')"), 10000, 'giriş sayfası');
  await cdp.ekranAdi('01-giris.png');
  adim('Giriş ekranı yüklendi');

  // Giriş
  await cdp.js(`(() => { const f=document.querySelector('#loginForm'); f.querySelector('[name=kullanici_adi]').value='admin'; f.querySelector('[name=sifre]').value='admin'; f.querySelector('#btnGiris').click(); })()`);
  await bekle(() => cdp.js("!document.querySelector('#uygulama').hidden && document.querySelector('#dashKpi')?.children.length === 8 && S.bs && S.personeller"), 12000, 'giriş ve genel bakış');
  adim('Giriş yapıldı, genel bakış yüklendi');

  // Kasım 2026'ya geç (demo verisi bu dönemde)
  await cdp.js(`(() => { const a=document.querySelector('#selAy'); a.value='11'; a.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await bekle(() => cdp.js("S.ay===11 && document.querySelector('#durumYazisi').textContent.includes('Kasım 2026') && !document.querySelector('#durumYazisi').textContent.includes('Yükleniyor')"), 12000, 'Kasım dönemi');
  adim('Dönem seçici Kasım 2026’ya geçti');
  const kpiSayisi = await cdp.js("document.querySelectorAll('#dashKpi .kpiKart').length");
  if (kpiSayisi !== 8) throw new Error('KPI kartı sayısı beklenmedik: ' + kpiSayisi);
  await cdp.ekranAdi('02-genel-bakis.png');
  adim('Genel bakış: 8 KPI, iki bordro kartı');

  // Personel
  await cdp.js("document.querySelector('.navItem[data-view=personel]').click()");
  await bekle(() => cdp.js("S.view==='personel' && document.querySelectorAll('#tabloPersonel tbody tr[data-id]').length === 2"), 10000, 'personel tablosu');
  await cdp.ekranAdi('03-personel.png');
  adim('Personel ekranı: 2 kayıt listelendi');

  // Puantaj
  await cdp.js("document.querySelector('.navItem[data-view=puantaj]').click()");
  await bekle(() => cdp.js("S.view==='puantaj' && S.puantaj?.personeller?.length===2 && document.querySelectorAll('#tabloPuantaj td.gun').length===60"), 10000, 'puantaj tablosu');
  if (await cdp.js("document.querySelector('#btnPuantajKaydet').disabled") !== true) throw new Error('Temiz puantajda Kaydet düğmesi etkin olmamalı');
  await cdp.ekranAdi('04-puantaj.png');
  adim('Puantaj ekranı: 2 personel × 30 gün yüklendi');

  // Bordro — gayrı resmî
  await cdp.js("document.querySelector('.navItem[data-view=bordro]').click()");
  await bekle(() => cdp.js("S.view==='bordro' && S.profil==='net' && document.querySelectorAll('#tabloBordro tbody tr').length===2"), 10000, 'gayrı resmî bordro');
  await cdp.ekranAdi('05-bordro-gayri-resmi.png');
  adim('Gayrı resmî bordro ekranı: 2 satır');

  // Bordro — resmî hesapla
  await cdp.js("document.querySelector('#profilSeg [data-profil=resmi]').click()");
  await bekle(() => cdp.js("S.profil==='resmi' && S.bordroRows.length===0 && document.querySelector('#tabloBordro tbody td.bos')"), 10000, 'resmî bordro ilk yükleme');
  if (await cdp.js("document.querySelector('#btnMaas').disabled") === true) throw new Error('Örnek ayarlar tam olduğu hâlde Maaş Hesapla devre dışı');
  await cdp.js("document.querySelector('#btnMaas').click()");
  await bekle(() => cdp.js("S.profil==='resmi' && S.bordroRows.length===2 && S.bordroRows.every(r=>r.profil==='resmi') && document.querySelectorAll('#tabloBordro tbody tr').length===2"), 15000, 'resmî bordro hesabı');
  const resmiKontrol = await cdp.js("S.bordroRows.map(r=>({baz:r.baz_tutar,gv:r.gelir_vergisi,net:r.net_odenecek,sgk:r.sgk_isci,maliyet:r.isveren_maliyet}))");
  if (!resmiKontrol.every((r) => r.sgk > 0 && r.maliyet > r.baz)) throw new Error('Resmî bordro satırları beklenmedik: ' + JSON.stringify(resmiKontrol));
  await cdp.ekranAdi('06-bordro-resmi.png');
  adim('Resmî bordro: SGK, vergi ve işveren maliyetiyle 2 satır hesaplandı');

  // Personel detayı: ücret geçmişi + yan yana bordro karşılaştırması
  await cdp.js("document.querySelector('.navItem[data-view=personel]').click()");
  await bekle(() => cdp.js("S.view==='personel' && document.querySelectorAll('#tabloPersonel tbody tr[data-id]').length===2"), 10000, 'detay için personel listesi');
  await cdp.js("document.querySelector('#tabloPersonel tbody tr[data-id]').click()");
  await bekle(() => cdp.js("S.view==='detay' && document.querySelectorAll('#detayIcerik .karsilastirmaKart').length===2 && document.querySelectorAll('#detayIcerik .karsilastirmaKart .kNet').length===2 && document.querySelectorAll('#detayIcerik .tabloKucuk tbody tr').length>=2"), 15000, 'personel detayı');
  const detayKontrol = await cdp.js("({ baslik: document.querySelector('#detayIcerik .detayKimlik h2')?.textContent || '', ucretSatir: document.querySelectorAll('#detayIcerik table tbody tr').length, sekme: document.querySelector('#sayfaBaslik').textContent })");
  if (!detayKontrol.baslik.includes('ALI YILMAZ') || detayKontrol.sekme !== 'Personel Detayı') throw new Error('Personel detayı beklenmedik: ' + JSON.stringify(detayKontrol));
  await cdp.ekranAdi('09-personel-detayi.png');
  adim('Personel detayı: ücret geçmişi ve resmî/gayrı resmî bordro karşılaştırması yan yana');
  await cdp.js("document.querySelector('#btnDetayGeri').click()");
  await bekle(() => cdp.js("S.view==='personel' && document.querySelectorAll('#tabloPersonel tbody tr[data-id]').length===2"), 10000, 'detaydan dönüş');

  // Ayarlar
  await cdp.js("document.querySelector('.navItem[data-view=ayar]').click()");
  await bekle(() => cdp.js("S.view==='ayar' && document.querySelectorAll('#ayarFormu input').length >= 24 && document.querySelectorAll('#listeKullanici li').length>=1"), 10000, 'ayarlar ekranı');
  await cdp.ekranAdi('07-ayarlar.png');
  adim('Ayarlar ekranı: parametreler ve kullanıcı listesi yüklendi');

  // Yönetici izin onay ekranı
  await cdp.js("document.querySelector('.navItem[data-view=onay]').click()");
  await bekle(() => cdp.js("S.view==='onay' && S.admin && !document.querySelector('#navOnay').hidden && document.querySelectorAll('#tabloOnay .onaySec').length===1"), 12000, 'izin onay ekranı');
  const onayRozet = await cdp.js("({ hidden: document.querySelector('#onayRozet').hidden, text: document.querySelector('#onayRozet').textContent })");
  if (onayRozet.hidden || onayRozet.text !== '1') throw new Error('Onay rozeti beklenmedik: ' + JSON.stringify(onayRozet));
  await cdp.ekranAdi('10-izin-onaylari.png');
  await cdp.js("document.querySelector('#tabloOnay [data-izin-onay]').click()");
  await bekle(() => cdp.js("S.view==='onay' && S.onaySatirlar.length===0 && !!document.querySelector('#tabloOnay td.bos')"), 15000, 'izin onaylandı');
  const onayPuantaj = await cdp.js("(async()=>{const j=await (await fetch('/api/puantaj?yil=2026&ay=12&sube_id='+S.subeId)).json(); return Object.values(j.hucreler).some(h=>h[14]?.durum==='Y'&&h[15]?.durum==='Y');})()");
  if (!onayPuantaj) throw new Error('Onaylanan izin puantaja işlenmedi');
  adim('İzin onay ekranı: bekleyen talep onaylandı, puantaja işlendi ve rozet sıfırlandı');

  // İzinler ekranı: yeni bakiye sütunları, toplu izin ve izin devri pencereleri.
  await cdp.js("document.querySelector('.navItem[data-view=izin]').click()");
  await bekle(() => cdp.js("S.view==='izin' && document.querySelectorAll('#tabloIzinBakiye tbody tr').length===2 && !document.querySelector('#btnIzinDevri').hidden && document.querySelector('#bakiyeYil').textContent.includes('standart hak')"), 12000, 'izin ekranı');
  await cdp.ekranAdi('12-izinler.png');
  await cdp.js("document.querySelector('#btnTopluIzin2').click()");
  await bekle(() => cdp.js("!document.querySelector('#modalSar').hidden && document.querySelector('#modalGovde h2')?.textContent==='Toplu İzin Talebi' && document.querySelectorAll('#modalGovde select[name=personel_ids] option').length===2"), 5000, 'toplu izin penceresi');
  await cdp.js("document.querySelector('#modalGovde [data-kapat]').click()");
  await bekle(() => cdp.js("document.querySelector('#modalSar').hidden"), 3000, 'toplu izin penceresi kapandı');
  await cdp.js("document.querySelector('#btnIzinDevri').click()");
  await bekle(() => cdp.js("!document.querySelector('#modalSar').hidden && document.querySelector('#modalGovde h2')?.textContent==='İzin Devri / Aktarımı' && document.querySelectorAll('#modalGovde input[type=number]').length>=4"), 10000, 'izin devri penceresi');
  await cdp.ekranAdi('13-izin-devri.png');
  await cdp.js("document.querySelector('#modalGovde [data-kapat]').click()");
  await bekle(() => cdp.js("document.querySelector('#modalSar').hidden"), 3000, 'izin devri penceresi kapandı');
  adim('İzinler ekranı: devir/ek sütunları, toplu izin ve izin devri pencereleri açıldı');

  await cdp.js("document.querySelector('.navItem[data-view=ayar]').click()");
  await bekle(() => cdp.js("S.view==='ayar' && document.querySelectorAll('#ayarFormu input').length>=24"), 10000, 'ayar ekranına dönüş');

  // Kritik regresyon: kirli puantaj, dönem değiştirilirken eski döneme kaydedilmeli.
  await cdp.js("(() => { const a=document.querySelector('#selAy'); a.value='11'; a.dispatchEvent(new Event('change',{bubbles:true})); })()");
  await bekle(() => cdp.js("S.ay===11 && S.view==='ayar' && document.querySelector('#durumYazisi').textContent.includes('Kasım 2026')"), 10000, 'kasım tekrar');
  await cdp.js("document.querySelector('.navItem[data-view=puantaj]').click()");
  await bekle(() => cdp.js("S.view==='puantaj' && S.puantaj?.kirli?.size===0 && S.puantaj?.personeller?.[0] && document.querySelectorAll('#tabloPuantaj td.gun').length>0"), 10000, 'puantaj tekrar');
  await cdp.js("document.querySelector('#tabloPuantaj .secimKutu').click()");
  await bekle(() => cdp.js("S.puantaj.secili.size===1 && document.querySelector('#puantajOzet').textContent.includes('1 personel seçili')"), 5000, 'personel seçimi');
  await cdp.js("(() => { const td=document.querySelector('#tabloPuantaj td.gun'); const r=td.getBoundingClientRect(); td.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+8,clientY:r.top+8,button:2})); })()");
  await bekle(() => cdp.js("!document.querySelector('#sagMenu').hidden && document.querySelectorAll('#sagMenu [data-cm]').length>=7"), 5000, 'sağ tık menüsü');
  const menuKontrol = await cdp.js("({ text: document.querySelector('#sagMenu').textContent, disabled: document.querySelector('#sagMenu [data-cm=secili-geldi]').disabled })");
  if (menuKontrol.disabled || !menuKontrol.text.includes('Seçili personeli geldi yap') || !menuKontrol.text.includes('Tümünü temizle') || !menuKontrol.text.includes('Bu personeli temizle')) throw new Error('Sağ tık menüsü beklenmedik: ' + JSON.stringify(menuKontrol));
  await cdp.ekranAdi('11-sag-tik-menusu.png');
  await cdp.js("document.querySelector('#sagMenu [data-cm=kapat]').click()");
  await bekle(() => cdp.js("document.querySelector('#sagMenu').hidden"), 3000, 'sağ tık menüsü kapandı');
  adim('Puantaj: personel seçimi ve sağ tık menüsü (bu/seçili/tümü geldi-temizle) hazır');
  const once = await cdp.js("(() => { const p=S.puantaj.personeller[0].id; const td=document.querySelector(`#tabloPuantaj td.gun[data-p='${p}'][data-g='1']`); return {p, eski:td.textContent, id:p}; })()");
  // Tek tık zamanlayıcısı headless sekmede gecikebildiği için döngü işleyicisini doğrudan çağır.
  await cdp.js("(() => { const p=S.puantaj.personeller[0].id; donguDegistir(document.querySelector(`#tabloPuantaj td.gun[data-p='${p}'][data-g='1']`)); })()");
  const kirliDurum = await cdp.js("({ k: S.puantaj?.kirli?.size, disabled: document.querySelector('#btnPuantajKaydet')?.disabled })");
  if (kirliDurum.k !== 1 || kirliDurum.disabled !== false) throw new Error('Hücre değişikliği kirli işaret bırakmadı: ' + JSON.stringify(kirliDurum));
  await cdp.js("(() => { const a=document.querySelector('#selAy'); a.value='12'; a.dispatchEvent(new Event('change',{bubbles:true})); })()");
  await bekle(() => cdp.js("S.ay===12 && S.puantaj?.yil===2026 && S.puantaj?.ay===12 && !document.querySelector('#durumYazisi').textContent.includes('Yükleniyor') && document.querySelector('#durumYazisi').textContent.includes('Aralık 2026')"), 15000, 'Aralık ve kayıt');
  const kont = await cdp.js(`(async () => {
    const p=${once.p}; const get=async(y,a)=>(await (await fetch('/api/puantaj?yil='+y+'&ay='+a+'&sube_id='+S.subeId)).json()).hucreler[p]?.[1]?.durum || '';
    return { kasim:await get(2026,11), aralik:await get(2026,12) };
  })()`);
  if (kont.kasim === once.eski) throw new Error('Puantaj değişikliği Kasım’a kaydedilmedi: ' + JSON.stringify({ once, kont }));
  if (kont.aralik === kont.kasim) throw new Error('Puantaj değişikliği yanlışlıkla Aralık’a yazıldı: ' + JSON.stringify({ once, kont }));
  adim('Kirli puantaj dönem değişiminde doğru (eski) aya kaydedildi');
  await cdp.js("(() => { const a=document.querySelector('#selAy'); a.value='11'; a.dispatchEvent(new Event('change',{bubbles:true})); })()");
  await bekle(() => cdp.js("S.ay===11 && document.querySelector('#durumYazisi').textContent.includes('Kasım 2026')"), 10000, 'kasım geri dönüş');

  // Hızlı işlem: satırı temizle, ardından “İş günlerini doldur” ile hafta içi C / hafta sonu T doldur.
  await cdp.js("(() => { const id=S.puantaj.personeller[0].id; topluDurumUygula([id], 'temizle'); })()");
  const bosSatir = await cdp.js("(() => { const tr=document.querySelector('#tabloPuantaj tbody tr[data-p]'); return [...tr.querySelectorAll('td.gun')].every(td=>td.textContent===''); })()");
  if (!bosSatir) throw new Error('Toplu temizleme satırı boşaltmadı');
  await cdp.js("document.querySelector('#tabloPuantaj .secimKutu').click()");
  await bekle(() => cdp.js("S.puantaj.secili.size===1"), 3000, 'sağ tık için seçim');
  await cdp.js("(() => { const td=document.querySelector('#tabloPuantaj td.gun'); const r=td.getBoundingClientRect(); td.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+8,clientY:r.top+8,button:2})); })()");
  await bekle(() => cdp.js("!document.querySelector('#sagMenu').hidden && !!document.querySelector('#sagMenu [data-cm=secili-geldi]')"), 3000, 'seçili personel menüsü');
  await cdp.js("document.querySelector('#sagMenu [data-cm=secili-geldi]').click()");
  const seciliGeldi = await cdp.js("(() => { const tr=document.querySelector('#tabloPuantaj tbody tr[data-p]'); const tds=[...tr.querySelectorAll('td.gun')]; return { bos:tds.filter(td=>td.textContent==='').length, ilk:tds[0].textContent, ikinci:tds[1].textContent, kirli:S.puantaj.kirli.size }; })()");
  if (seciliGeldi.bos !== 0 || seciliGeldi.ilk !== 'T' || seciliGeldi.ikinci !== 'C' || seciliGeldi.kirli !== 1) throw new Error('Seçili personeli geldi yap beklenmedik: ' + JSON.stringify(seciliGeldi));
  adim('Sağ tık eylemi: seçili personelin tamamı geldi yapıldı (hafta içi C, hafta sonu T)');
  await cdp.js("veriCek().then(()=>true)");
  await bekle(() => cdp.js("S.view==='puantaj' && S.puantaj?.kirli?.size===0 && document.querySelectorAll('#tabloPuantaj td.gun').length===60"), 10000, 'sağ tık eylemi sonrası taze veri');
  await cdp.js("(() => { const id=S.puantaj.personeller[0].id; topluDurumUygula([id], 'temizle'); })()");
  await cdp.js("document.querySelector('#btnPuantajIsGunu').click()");
  await sleep(350);
  const doldurulmus = await cdp.js("(() => { const tr=document.querySelector('#tabloPuantaj tbody tr[data-p]'); const tds=[...tr.querySelectorAll('td.gun')]; const id=S.puantaj.personeller[0].id; return { bos:tds.filter(td=>td.textContent==='').length, ilk:tds[0].textContent, ikinci:tds[1].textContent, kirli:S.puantaj.kirli.has(id) }; })()");
  if (doldurulmus.bos !== 0 || doldurulmus.ilk !== 'T' || doldurulmus.ikinci !== 'C' || !doldurulmus.kirli) throw new Error('İş günlerini doldur beklenmedik: ' + JSON.stringify(doldurulmus));
  adim('Puantaj hızlı işlemleri: toplu temizle + “İş günlerini doldur” düğmesi (hafta içi C, hafta sonu T) çalıştı');
  await cdp.js("veriCek().then(()=>true)");
  await bekle(() => cdp.js("S.view==='puantaj' && S.puantaj?.kirli?.size===0 && document.querySelectorAll('#tabloPuantaj td.gun').length===60"), 10000, 'hızlı işlem sonrası taze veri');

  // XSS koruması: personel adına HTML/JS yazılsa bile metin olarak görünmeli.
  const xssAd = '<img src=x onerror="window.__dmrXss=1">';
  const xssKayit = await (await fetch(base + '/api/personel', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cerez }, body: JSON.stringify({ ad_soyad: xssAd, sube_id: 1, net_maas: 1 }) })).json();
  if (!xssKayit.id) throw new Error('XSS test personeli eklenemedi');
  await cdp.js("document.querySelector('.navItem[data-view=personel]').click()");
  await bekle(() => cdp.js("S.view==='personel' && S.personeller.some(p=>p.id===" + xssKayit.id + ") && document.querySelector('#tabloPersonel tbody')"), 10000, 'personel listesi XSS');
  await sleep(500);
  const xssDurum = await cdp.js("({xss: !!window.__dmrXss, img: !!document.querySelector('#tabloPersonel img'), metin: document.querySelector('#tabloPersonel tbody').textContent.includes('onerror')})");
  if (xssDurum.xss || xssDurum.img || !xssDurum.metin) throw new Error('XSS kaçışı başarısız: ' + JSON.stringify(xssDurum));
  await fetch(base + '/api/personel/' + xssKayit.id, { method: 'DELETE', headers: { Cookie: cerez } });
  adim('Zararlı personel adı HTML olarak çalışmadı, metin olarak kaçırıldı');

  // Mobil görünüm
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await cdp.js("document.querySelector('.navItem[data-view=dashboard]').click()");
  await bekle(() => cdp.js("S.view==='dashboard' && document.querySelector('#dashKpi')?.children.length===8"), 10000, 'mobil genel bakış');
  await sleep(350);
  const tasma = await cdp.js("document.documentElement.scrollWidth <= window.innerWidth + 1");
  if (!tasma) throw new Error('Mobil görünümde yatay taşma var');
  await cdp.ekranAdi('08-mobil-genel-bakis.png');
  adim('Mobil (390 px) genel bakış yatay taşmadan açıldı');

  if (konsolHatalari.length) throw new Error('Tarayıcı konsol hataları: ' + konsolHatalari.join(' | '));
  if (agHatalari.length) throw new Error('Başarısız ağ yanıtları: ' + agHatalari.join(' | '));
  console.log('\nUI duman testi: TÜM ADIMLAR BAŞARILI (' + adimlar.length + ' adım)');
  if (GORSEL) console.log('Ekran görüntüleri: ' + gorselDizin);
} catch (e) {
  hataVar = true; console.error('\nUI duman testi BAŞARISIZ: ' + e.message);
  if (konsolHatalari.length) console.error('Konsol: ' + konsolHatalari.join(' | '));
  if (agHatalari.length) console.error('Ağ: ' + agHatalari.join(' | '));
} finally {
  try { if (cdp) await Promise.race([cdp.send('Browser.close'), sleep(1000)]); } catch { /* kapanmış olabilir */ }
  await sleep(400);
  try { chrome?.kill(); } catch { /* yok */ }
  try { server?.kill(); } catch { /* yok */ }
  await sleep(400);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* kilitli olabilir */ }
}
process.exit(hataVar ? 1 : 0);
