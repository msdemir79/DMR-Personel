import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { spawn } from 'node:child_process';
import { openDb, verifyPassword, hashPassword, ayarlar, AYAR_SIRASI, AYAR_GRUPLARI, AYAR_ETIKETLERI } from './db/index.js';
import { hesapla, gunOzeti, eksikAyarlar, ayarHatalari, kidemIhbar, IZIN_KODLARI, IZIN_TUR_KODU, PROFILLER, ZORUNLU_AYARLAR } from './lib/payroll.js';
import { raporCsv, raporXlsx, raporPdf } from './lib/rapor.js';
import { etkinAyarlar, etkinAyarlarTarih, mevzuatSetiOzet, mevzuatParametreHatalari, mevzuatAyarBirlestir } from './lib/mevzuat.js';
import { VARSAYILAN_GUNCELLEME_TEMEL_URL, urlBirlestir, imzaDogrula, semverKarsilastir,
  uygulamaManifestiDogrula, mevzuatIndexDogrula, mevzuatSetiDogrula } from './lib/guncelleme.js';

const DATA_YOLU = process.env.DMR_DATA_DIR || path.join(import.meta.dirname, 'data');
const db = openDb(DATA_YOLU);
const PAKET_BILGISI = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'package.json'), 'utf8'));
const UYGULAMA_SURUMU = PAKET_BILGISI.version;
const app = express();
const oturumlar = new Map(); // token -> { id, ad, kullanici_adi, yetki, sonErisim }
const PORT = process.env.PORT || 1510;
const HOST = process.env.DMR_HOST || '0.0.0.0';
const OTURUM_SURESI_MS = 12 * 60 * 60 * 1000; // 12 saat hareketsizlik
const COOKIE_SECURE = process.env.DMR_COOKIE_SECURE === '1';
const GUNCELLEME_AKTIF = process.env.DMR_GUNCELLEME_KAPALI !== '1';
const GUNCELLEME_TEMEL_URL = (process.env.DMR_GUNCELLEME_URL || VARSAYILAN_GUNCELLEME_TEMEL_URL).replace(/\/+$/, '') + '/';
const MEVZUAT_TEMEL_URL = GUNCELLEME_TEMEL_URL + 'mevzuat/';
const GUNCELLEME_KOK = process.env.DMR_GUNCELLEME_KOK || path.dirname(DATA_YOLU);
const GUNCELLEME_KLASOR = path.join(GUNCELLEME_KOK, 'updates');
const GUNCELLEME_FLAG = path.join(GUNCELLEME_KOK, 'update.flag');
const simdiIso = () => new Date().toISOString();
const bugunIso = () => simdiIso().slice(0, 10);
const gecerliTarih = (t) => (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(new Date(t).getTime()) ? t : '');
const paraYaz = (n) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function ucretGecmisiEkle(personelId, { net, brut, tarih, kaynak, aciklama = '' }) {
  db.prepare(`insert into ucret_gecmisi (personel_id, gecerlilik_tarihi, net_maas, brut_maas, kaynak, aciklama, olusturma_tarihi)
    values (?,?,?,?,?,?,?)`).run(personelId, gecerliTarih(tarih) || bugunIso(), Number(net) || 0, Number(brut) || 0, kaynak || '', aciklama || '', simdiIso());
}

/* ---------- güncelleme ve yasal parametreler ---------- */
const GUNCELLEME = {
  kontrolZamani: 0,
  kontrolEdiliyor: false,
  hata: '',
  uygulama: null,
  mevzuat: null,
  indirme: { durum: 'bos', surum: '', yuzde: 0, indirilen: 0, toplam: 0, hata: '', dosya: '' },
};
let guncellemeDenetimSozu = null;
let guncellemeIndirmeSozu = null;
let guncellemeBaslatiliyor = false;
let acikAnahtarOnbellek = '';

function acikAnahtar() {
  if (!acikAnahtarOnbellek) {
    const yol = process.env.DMR_IMZA_ACIK_ANAHTARI || path.join(import.meta.dirname, 'assets', 'guncelleme-acik-anahtar.pem');
    acikAnahtarOnbellek = fs.readFileSync(yol, 'utf8');
  }
  return acikAnahtarOnbellek;
}

function imzaKontrolEt(veri, tur) {
  if (!veri || typeof veri !== 'object' || typeof veri.imza !== 'string' || veri.imza_algo !== 'ed25519') {
    throw new Error(`${tur} imzası eksik veya biçimi geçersiz.`);
  }
  if (!imzaDogrula(veri, veri.imza, acikAnahtar())) throw new Error(`${tur} dijital imzası doğrulanamadı.`);
}

async function uzakJsonGetir(url) {
  const yanit = await fetch(url, {
    headers: { 'Cache-Control': 'no-cache', 'User-Agent': `DMR-Personel/${UYGULAMA_SURUMU}` },
    signal: AbortSignal.timeout(12000),
  });
  if (!yanit.ok) throw new Error(`HTTP ${yanit.status}: ${url}`);
  try { return await yanit.json(); } catch { throw new Error(`Geçersiz JSON: ${url}`); }
}

function mevzuatYerelOzetleri() {
  return db.prepare('select * from mevzuat_setleri order by gecerlilik_baslangic desc, id desc').all().map(mevzuatSetiOzet);
}

function mevzuatYeniSetler(setler) {
  const yerel = new Map(db.prepare('select kod, sha256 from mevzuat_setleri').all().map((r) => [r.kod, r.sha256 || '']));
  return (setler || []).filter((s) => {
    const eskiSha = yerel.get(s.kod);
    return eskiSha === undefined || eskiSha !== (s.sha256 || '');
  }).map((s) => ({
    kod: s.kod, ad: s.ad, gecerlilik_baslangic: s.gecerlilik_baslangic,
    gecerlilik_bitis: s.gecerlilik_bitis, sha256: s.sha256, boyut: s.boyut, dosya: s.dosya,
  }));
}

function mevzuatUzakDurumuYenile() {
  if (GUNCELLEME.mevzuat) GUNCELLEME.mevzuat.yeniSetler = mevzuatYeniSetler(GUNCELLEME.mevzuat.setler || []);
}

function guncellemeDurumCevabi() {
  const u = GUNCELLEME.uygulama;
  const guncellemeVar = !!u && semverKarsilastir(u.surum, UYGULAMA_SURUMU) > 0;
  return {
    aktif: GUNCELLEME_AKTIF,
    mevcutSurum: UYGULAMA_SURUMU,
    sonKontrol: GUNCELLEME.kontrolZamani ? new Date(GUNCELLEME.kontrolZamani).toISOString() : '',
    kontrolEdiliyor: GUNCELLEME.kontrolEdiliyor,
    hata: GUNCELLEME.hata,
    uygulama: u ? {
      surum: u.surum, guncellemeVar, yayin_tarihi: u.yayin_tarihi, notlar: u.notlar || '',
      dosya: u.dosya, boyut: u.boyut, sha256: u.sha256, asgari_surum: u.asgari_surum || '',
    } : null,
    indirme: GUNCELLEME.indirme,
    mevzuat: GUNCELLEME.mevzuat,
    yerelMevzuat: mevzuatYerelOzetleri(),
    guncellemeYolu: process.env.DMR_GUNCELLEME_URL || 'GitHub',
  };
}

async function guncellemeDenetle() {
  if (!GUNCELLEME_AKTIF) return guncellemeDurumCevabi();
  if (guncellemeDenetimSozu) return guncellemeDenetimSozu;
  guncellemeDenetimSozu = (async () => {
    GUNCELLEME.kontrolEdiliyor = true;
    const hatalar = [];
    const [uygSonuc, mevzuatSonuc] = await Promise.allSettled([
      uzakJsonGetir(GUNCELLEME_TEMEL_URL + 'guncellemeler/app.json').then((m) => {
        imzaKontrolEt(m, 'Uygulama güncelleme bildirimi');
        const h = uygulamaManifestiDogrula(m);
        if (h.length) throw new Error('Uygulama güncelleme bildirimi geçersiz: ' + h.join(' '));
        GUNCELLEME.uygulama = m;
      }),
      uzakJsonGetir(MEVZUAT_TEMEL_URL + 'index.json').then((idx) => {
        imzaKontrolEt(idx, 'Yasal parametre dizini');
        const h = mevzuatIndexDogrula(idx);
        if (h.length) throw new Error('Yasal parametre dizini geçersiz: ' + h.join(' '));
        GUNCELLEME.mevzuat = {
          guncellenme_tarihi: idx.guncellenme_tarihi || '',
          sonuc: idx.sonuc || '',
          setler: idx.setler || [],
          yeniSetler: mevzuatYeniSetler(idx.setler || []),
        };
      }),
    ]);
    if (uygSonuc.status === 'rejected') hatalar.push('Uygulama: ' + uygSonuc.reason.message);
    if (mevzuatSonuc.status === 'rejected') hatalar.push('Yasal parametreler: ' + mevzuatSonuc.reason.message);
    GUNCELLEME.hata = hatalar.join(' · ');
    GUNCELLEME.kontrolZamani = Date.now();
    if (GUNCELLEME.uygulama && GUNCELLEME.indirme.durum === 'hazir' && GUNCELLEME.indirme.surum !== GUNCELLEME.uygulama.surum) {
      GUNCELLEME.indirme = { durum: 'bos', surum: '', yuzde: 0, indirilen: 0, toplam: 0, hata: '', dosya: '' };
    }
    GUNCELLEME.kontrolEdiliyor = false;
    guncellemeDenetimSozu = null;
    return guncellemeDurumCevabi();
  })().catch((e) => {
    GUNCELLEME.kontrolEdiliyor = false;
    GUNCELLEME.hata = e.message;
    guncellemeDenetimSozu = null;
    return guncellemeDurumCevabi();
  });
  return guncellemeDenetimSozu;
}

async function uygulamaGuncellemesiniIndir() {
  if (!GUNCELLEME_AKTIF) throw new Error('Güncelleme denetimi bu kurulumda kapalı.');
  if (guncellemeIndirmeSozu) return guncellemeIndirmeSozu;
  const u = GUNCELLEME.uygulama;
  if (!u || semverKarsilastir(u.surum, UYGULAMA_SURUMU) <= 0) throw new Error('İndirilecek yeni bir uygulama sürümü yok.');
  if (GUNCELLEME.indirme.durum === 'hazir' && GUNCELLEME.indirme.surum === u.surum && GUNCELLEME.indirme.dosya && fs.existsSync(GUNCELLEME.indirme.dosya)) return GUNCELLEME.indirme;
  guncellemeIndirmeSozu = (async () => {
    fs.mkdirSync(GUNCELLEME_KLASOR, { recursive: true });
    const surumGuvenli = String(u.surum).replace(/[^0-9A-Za-z._-]/g, '');
    const hedef = path.join(GUNCELLEME_KLASOR, `DMR-Personel-Setup-${surumGuvenli}.exe`);
    const parca = hedef + '.part';
    GUNCELLEME.indirme = { durum: 'indiriliyor', surum: u.surum, yuzde: 0, indirilen: 0, toplam: Number(u.boyut) || 0, hata: '', dosya: '' };
    let dosya;
    try {
      const yanit = await fetch(u.dosya, { headers: { 'User-Agent': `DMR-Personel/${UYGULAMA_SURUMU}` }, signal: AbortSignal.timeout(180000) });
      if (!yanit.ok || !yanit.body) throw new Error(`İndirme başarısız: HTTP ${yanit.status}`);
      const toplam = Number(yanit.headers.get('content-length')) || Number(u.boyut) || 0;
      GUNCELLEME.indirme.toplam = toplam;
      dosya = await fs.promises.open(parca, 'w');
      const ozet = crypto.createHash('sha256');
      let indirilen = 0;
      for await (const parcaVeri of Readable.fromWeb(yanit.body)) {
        const b = Buffer.isBuffer(parcaVeri) ? parcaVeri : Buffer.from(parcaVeri);
        ozet.update(b); await dosya.write(b); indirilen += b.length;
        GUNCELLEME.indirme.indirilen = indirilen;
        GUNCELLEME.indirme.yuzde = toplam ? Math.min(99, Math.round((indirilen / toplam) * 100)) : 0;
      }
      await dosya.close(); dosya = null;
      if (indirilen !== Number(u.boyut)) throw new Error(`Dosya boyutu beklenenle uyuşmuyor (${indirilen} / ${u.boyut}).`);
      if (ozet.digest('hex') !== String(u.sha256).toLowerCase()) throw new Error('İndirilen dosyanın SHA-256 özeti doğrulanamadı.');
      try { await fs.promises.rm(hedef, { force: true }); } catch { }
      await fs.promises.rename(parca, hedef);
      GUNCELLEME.indirme = { durum: 'hazir', surum: u.surum, yuzde: 100, indirilen, toplam: indirilen, hata: '', dosya: hedef };
      return GUNCELLEME.indirme;
    } catch (e) {
      try { if (dosya) await dosya.close(); } catch { }
      try { await fs.promises.rm(parca, { force: true }); } catch { }
      GUNCELLEME.indirme = { durum: 'hata', surum: u.surum, yuzde: 0, indirilen: 0, toplam: 0, hata: e.message, dosya: '' };
      throw e;
    } finally { guncellemeIndirmeSozu = null; }
  })();
  return guncellemeIndirmeSozu;
}

async function uzakMevzuatSetiIndir(entry) {
  const url = urlBirlestir(MEVZUAT_TEMEL_URL, entry.dosya);
  const yanit = await fetch(url, { headers: { 'Cache-Control': 'no-cache', 'User-Agent': `DMR-Personel/${UYGULAMA_SURUMU}` }, signal: AbortSignal.timeout(20000) });
  if (!yanit.ok) throw new Error(`Yasal set indirilemedi: HTTP ${yanit.status}`);
  const buf = Buffer.from(await yanit.arrayBuffer());
  if (buf.length !== entry.boyut) throw new Error('Yasal set dosya boyutu dizinle uyuşmuyor.');
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (sha !== String(entry.sha256).toLowerCase()) throw new Error('Yasal set SHA-256 doğrulaması başarısız.');
  let set;
  try { set = JSON.parse(buf.toString('utf8')); } catch { throw new Error('Yasal set dosyası geçerli JSON değil.'); }
  const hatalar = mevzuatSetiDogrula(set, entry.kod);
  if (hatalar.length) throw new Error('Yasal set geçersiz: ' + hatalar.join(' '));
  if (set.gecerlilik_baslangic !== entry.gecerlilik_baslangic || set.gecerlilik_bitis !== entry.gecerlilik_bitis) throw new Error('Yasal set tarihleri dizin kaydıyla uyuşmuyor.');
  const ph = mevzuatParametreHatalari(set.parametreler);
  if (ph.length) throw new Error('Yasal parametreler geçersiz: ' + ph.join(' '));
  return { set, url, sha256: sha };
}

function yerelIstek(req) {
  const ip = String(req.ip || req.socket?.remoteAddress || '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1' || ip === '::ffff:::1';
}

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  next();
});
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(import.meta.dirname, 'public')));

function token(req) {
  const m = /sid=([^;]+)/.exec(req.headers.cookie || '');
  return m && m[1];
}
function oturumlariKapat(kullaniciId, haricToken = null) {
  for (const [t, k] of oturumlar) if (k.id === kullaniciId && t !== haricToken) oturumlar.delete(t);
}
function suresiDolanlariTemizle() {
  const simdi = Date.now();
  for (const [t, k] of oturumlar) if (simdi - k.sonErisim > OTURUM_SURESI_MS) oturumlar.delete(t);
}
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') && req.path !== '/api/login') {
    const sid = token(req);
    const k = sid && oturumlar.get(sid);
    if (!k) return res.status(401).json({ hata: 'oturum gerekli' });
    if (Date.now() - k.sonErisim > OTURUM_SURESI_MS) {
      oturumlar.delete(sid);
      return res.status(401).json({ hata: 'oturum süresi doldu, yeniden giriş yapın' });
    }
    // Kullanıcı her istekte veritabanından taze okunur: silinen kullanıcı ve değişen rol anında etkili olur.
    const u = db.prepare('select id, ad_soyad, kullanici_adi, yetki from kullanici where id=?').get(k.id);
    if (!u) {
      oturumlar.delete(sid);
      return res.status(401).json({ hata: 'oturum gerekli' });
    }
    k.ad = u.ad_soyad; k.kullanici_adi = u.kullanici_adi; k.yetki = u.yetki; k.sonErisim = Date.now();
    req.kullanici = { id: u.id, ad: u.ad_soyad, kullanici_adi: u.kullanici_adi, yetki: u.yetki };
    req.oturumToken = sid;
  }
  next();
});

app.post('/api/login', (req, res) => {
  suresiDolanlariTemizle();
  const u = db.prepare('select * from kullanici where kullanici_adi = ?').get(req.body.kullanici_adi || '');
  if (!u || !verifyPassword(req.body.sifre || '', u.sifre_hash)) return res.status(401).json({ hata: 'kullanıcı veya parola hatalı' });
  const t = crypto.randomBytes(24).toString('hex');
  oturumlar.set(t, { id: u.id, ad: u.ad_soyad, kullanici_adi: u.kullanici_adi, yetki: u.yetki, sonErisim: Date.now() });
  res.setHeader('Set-Cookie', `sid=${t}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(OTURUM_SURESI_MS / 1000)}${COOKIE_SECURE ? '; Secure' : ''}`);
  res.json(oturumlar.get(t));
});
app.post('/api/logout', (req, res) => { oturumlar.delete(req.oturumToken); res.json({ ok: true }); });
app.post('/api/sifre', (req, res) => {
  const { mevcut, sifre } = req.body;
  const u = db.prepare('select * from kullanici where id=?').get(req.kullanici.id);
  if (!u || !verifyPassword(mevcut || '', u.sifre_hash)) return res.status(401).json({ hata: 'mevcut parola hatalı' });
  if (!sifre || sifre.length < 4) return res.status(400).json({ hata: 'parola en az 4 karakter' });
  const { stored } = hashPassword(sifre);
  db.prepare('update kullanici set sifre_hash = ? where id = ?').run(stored, req.kullanici.id);
  oturumlariKapat(req.kullanici.id, req.oturumToken);
  res.json({ ok: true });
});
app.get('/api/me', (req, res) => res.json(req.kullanici));

const sadeceAdmin = (req, res, next) => (req.kullanici.yetki === 'admin' ? next() : res.status(403).json({ hata: 'bu işlem için yönetici yetkisi gerekir' }));

app.get('/api/kullanicilar', sadeceAdmin, (req, res) =>
  res.json(db.prepare('select id, kullanici_adi, ad_soyad, yetki from kullanici order by kullanici_adi').all()));
app.post('/api/kullanici', sadeceAdmin, (req, res) => {
  const { kullanici_adi, sifre, ad_soyad, yetki } = req.body;
  if (!kullanici_adi || !sifre) return res.status(400).json({ hata: 'Kullanıcı adı ve parola zorunlu' });
  if (String(sifre).length < 4) return res.status(400).json({ hata: 'Parola en az 4 karakter' });
  const { stored } = hashPassword(String(sifre));
  try {
    const r = db.prepare('insert into kullanici (kullanici_adi, sifre_hash, ad_soyad, yetki) values (?,?,?,?)')
      .run(String(kullanici_adi).trim(), stored, ad_soyad || '', yetki === 'admin' ? 'admin' : 'kullanici');
    res.json({ id: Number(r.lastInsertRowid) });
  } catch (e) { return res.status(400).json({ hata: 'Bu kullanıcı adı zaten kayıtlı.' }); }
});
app.put('/api/kullanici/:id', sadeceAdmin, (req, res) => {
  const k = db.prepare('select * from kullanici where id=?').get(req.params.id);
  if (!k) return res.status(404).json({ hata: 'Kullanıcı bulunamadı.' });
  const { sifre, ad_soyad, yetki } = req.body;
  const yeniYetki = yetki === 'admin' ? 'admin' : 'kullanici';
  if (k.yetki === 'admin' && yeniYetki !== 'admin' && db.prepare("select count(*) c from kullanici where yetki='admin'").get().c <= 1)
    return res.status(400).json({ hata: 'Sistemdeki son yönetici hesabının yetkisi alınamaz.' });
  if (sifre) {
    if (String(sifre).length < 4) return res.status(400).json({ hata: 'Parola en az 4 karakter' });
    db.prepare('update kullanici set sifre_hash=? where id=?').run(hashPassword(String(sifre)).stored, k.id);
    oturumlariKapat(k.id);
  }
  db.prepare('update kullanici set ad_soyad=?, yetki=? where id=?').run(ad_soyad ?? k.ad_soyad, yeniYetki, k.id);
  res.json({ ok: true });
});
app.delete('/api/kullanici/:id', sadeceAdmin, (req, res) => {
  const k = db.prepare('select * from kullanici where id=?').get(req.params.id);
  if (!k) return res.status(404).json({ hata: 'Kullanıcı bulunamadı.' });
  if (k.id === req.kullanici.id) return res.status(400).json({ hata: 'Kendi hesabınızı silemezsiniz.' });
  if (k.yetki === 'admin' && db.prepare("select count(*) c from kullanici where yetki='admin'").get().c <= 1)
    return res.status(400).json({ hata: 'Sistemdeki son yönetici hesabı silinemez.' });
  db.prepare('delete from kullanici where id=?').run(k.id);
  oturumlariKapat(k.id);
  res.json({ ok: true });
});

app.get('/api/bootstrap', (req, res) => {
  const kayitli = Object.fromEntries(db.prepare('select * from ayar').all().map((r) => [r.anahtar, r]));
  const ayar = ayarlar(db);
  res.json({
    firma: db.prepare('select * from firma limit 1').get(),
    subeler: db.prepare('select * from sube where aktif=1 order by adi').all(),
    departmanlar: db.prepare('select * from departman order by kod, adi').all(),
    meslekler: db.prepare('select * from meslek order by adi').all(),
    ayar,
    ayarList: AYAR_SIRASI.map(({ anahtar, grup }) => ({ anahtar, grup, deger: kayitli[anahtar]?.deger ?? '', etiket: kayitli[anahtar]?.etiket || anahtar })),
    ayarGruplari: AYAR_GRUPLARI.map((g) => ({ ad: g.ad })),
    izinKodlari: IZIN_KODLARI,
    profiller: PROFILLER,
    zorunluAyarlar: ZORUNLU_AYARLAR,
    eksikAyarlar: eksikAyarlar(ayar),
    admin: req.kullanici.yetki === 'admin',
    surum: UYGULAMA_SURUMU,
    guncellemeAktif: GUNCELLEME_AKTIF,
  });
});

app.post('/api/sube', sadeceAdmin, (req, res) => {
  const adi = String(req.body.adi || '').trim();
  if (!adi) return res.status(400).json({ hata: 'Şube adı zorunlu' });
  const firma = db.prepare('select id from firma limit 1').get();
  const r = db.prepare('insert into sube (firma_id, adi, telefon, sgk_sicil_no) values (?,?,?,?)')
    .run(firma?.id ?? 1, adi, req.body.telefon || '', req.body.sgk_sicil_no || '');
  res.json({ id: Number(r.lastInsertRowid), subeler: db.prepare('select * from sube where aktif=1 order by adi').all() });
});

app.put('/api/sube', sadeceAdmin, (req, res) => {
  const { id, adi, telefon, sgk_sicil_no, firma_adi } = req.body;
  db.prepare('update sube set adi=?, telefon=?, sgk_sicil_no=? where id=?').run(adi || '', telefon || '', sgk_sicil_no || '', id);
  if (firma_adi) db.prepare('update firma set adi=? where id=1').run(firma_adi);
  res.json({
    firma: db.prepare('select * from firma limit 1').get(),
    subeler: db.prepare('select * from sube where aktif=1 order by adi').all(),
  });
});

app.get('/api/personeller', (req, res) => {
  // durum parametresi hiç verilmezse aktif çalışanlar; boş string verilirse tüm personel döner.
  const durum = req.query.durum === undefined ? 'calisan' : String(req.query.durum);
  const rows = db.prepare(`select p.*, d.adi departman_adi, d.kod departman_kod, m.adi meslek_adi
    from personel p left join departman d on d.id=p.departman_id left join meslek m on m.id=p.meslek_id
    where (?='' or p.durum=?) and (?=0 or p.sube_id=?) order by d.kod, p.ad_soyad`).all(durum, durum, req.query.sube_id || 0, req.query.sube_id || 0);
  res.json(rows);
});
app.get('/api/personel/:id', (req, res) => res.json(db.prepare('select * from personel where id=?').get(req.params.id)));

const PERSONEL_ALANLARI = ['sube_id', 'departman_id', 'meslek_id', 'sicil', 'tc_no', 'ad_soyad', 'cinsiyet', 'dogum_tarihi',
  'medeni_durum', 'cocuk_sayisi', 'engelli_durumu', 'emekli', 'giris_tarihi', 'cikis_tarihi', 'telefon', 'adres',
  'banka_adi', 'iban', 'net_maas', 'brut_maas', 'gunluk_calisma_saati', 'haftalik_calisma_saati', 'asgari_ucretli',
  'bes_var', 'agi_dahil', 'not_text', 'durum'];

const FK_ALANLARI = ['sube_id', 'departman_id', 'meslek_id'];
const SAYI_ALANLARI = ['cocuk_sayisi', 'engelli_durumu', 'emekli', 'asgari_ucretli', 'bes_var', 'agi_dahil',
  'net_maas', 'brut_maas', 'gunluk_calisma_saati', 'haftalik_calisma_saati'];

// Tarayıcı boş seçimi '' gönderir; '' Foreign Key hatası verir → NULL, sayı alanlarında 0 olur.
function personelKaydi(b) {
  const d = {};
  for (const k of PERSONEL_ALANLARI) {
    if (!(k in b)) continue;
    const v = b[k];
    if (FK_ALANLARI.includes(k)) d[k] = v === '' || v == null || !+v ? null : +v;
    else if (SAYI_ALANLARI.includes(k)) d[k] = Number(v) || 0;
    else d[k] = v == null ? '' : String(v);
  }
  return d;
}
const hataYaniti = (res, e, mesaj) => (String(e.message).includes('FOREIGN KEY')
  ? res.status(400).json({ hata: mesaj }) : res.status(400).json({ hata: e.message }));

app.post('/api/personel', (req, res) => {
  const b = req.body;
  if (!b.ad_soyad) return res.status(400).json({ hata: 'Ad Soyad zorunlu' });
  const d = personelKaydi(b);
  const cols = Object.keys(d);
  try {
    const r = db.prepare(`insert into personel (${cols.join(',')}) values (${cols.map(() => '?').join(',')})`).run(...cols.map((k) => d[k]));
    const id = Number(r.lastInsertRowid);
    if ((Number(d.net_maas) || 0) !== 0 || (Number(d.brut_maas) || 0) !== 0) {
      ucretGecmisiEkle(id, { net: d.net_maas || 0, brut: d.brut_maas || 0, tarih: gecerliTarih(b.ucret_gecerlilik_tarihi) || d.giris_tarihi || bugunIso(), kaynak: 'İşe giriş', aciklama: 'İlk ücret kaydı' });
    }
    res.json({ id });
  } catch (e) { hataYaniti(res, e, 'Seçilen şube/departman/meslek kaydı bulunamadı.'); }
});
app.put('/api/personel/:id', (req, res) => {
  const eski = db.prepare('select * from personel where id=?').get(req.params.id);
  if (!eski) return res.status(404).json({ hata: 'Personel bulunamadı.' });
  const d = personelKaydi(req.body);
  const cols = Object.keys(d);
  if (!cols.length) return res.json({ ok: true });
  try { db.prepare(`update personel set ${cols.map((c) => c + '=?').join(',')} where id=?`).run(...cols.map((c) => d[c]), req.params.id); }
  catch (e) { return hataYaniti(res, e, 'Seçilen şube/departman/meslek kaydı bulunamadı.'); }
  // Ücret alanları değiştiyse geçmişe yeni bir kayıt ekle; diğer alan düzenlemeleri geçmişi kirletmez.
  const yeniNet = 'net_maas' in d ? d.net_maas : (Number(eski.net_maas) || 0);
  const yeniBrut = 'brut_maas' in d ? d.brut_maas : (Number(eski.brut_maas) || 0);
  const eskiNet = Number(eski.net_maas) || 0, eskiBrut = Number(eski.brut_maas) || 0;
  if (Math.abs((Number(yeniNet) || 0) - eskiNet) > 0.001 || Math.abs((Number(yeniBrut) || 0) - eskiBrut) > 0.001) {
    const degisim = [];
    if (Math.abs((Number(yeniNet) || 0) - eskiNet) > 0.001) degisim.push(`Net: ${paraYaz(eskiNet)} ₺ → ${paraYaz(yeniNet)} ₺`);
    if (Math.abs((Number(yeniBrut) || 0) - eskiBrut) > 0.001) degisim.push(`Brüt: ${paraYaz(eskiBrut)} ₺ → ${paraYaz(yeniBrut)} ₺`);
    ucretGecmisiEkle(eski.id, { net: yeniNet, brut: yeniBrut, tarih: gecerliTarih(req.body.ucret_gecerlilik_tarihi) || bugunIso(), kaynak: 'Personel kartı', aciklama: degisim.join(' · ') });
  }
  res.json({ ok: true });
});
app.delete('/api/personel/:id', (req, res) => {
  const p = db.prepare('select id, ad_soyad from personel where id=?').get(req.params.id);
  if (!p) return res.status(404).json({ hata: 'Personel bulunamadı.' });
  // Alt kayıtlar ON DELETE CASCADE: kontrol edilmezse bordro/puantaj sessizce yok olur.
  const say = (t) => db.prepare(`select count(*) c from ${t} where personel_id=?`).get(p.id).c;
  const ilgili = [['bordro', say('bordro')], ['puantaj', say('puantaj_gun')], ['izin', say('izin')],
    ['ek ödeme', say('ek_odeme')], ['kesinti', say('kesinti')], ['avans', say('avans')]].filter(([, n]) => n > 0);
  if (ilgili.length) return res.status(400).json({ hata: `${p.ad_soyad} için ${ilgili.map(([ad, n]) => `${n} ${ad}`).join(', ')} kaydı var; önce o dönem kayıtlarını silin.` });
  db.prepare('delete from personel where id=?').run(p.id);
  res.json({ ok: true });
});

app.get('/api/personel/:id/ucret-gecmisi', (req, res) => {
  const p = db.prepare('select id, ad_soyad, net_maas, brut_maas from personel where id=?').get(req.params.id);
  if (!p) return res.status(404).json({ hata: 'Personel bulunamadı.' });
  const rows = db.prepare(`select * from ucret_gecmisi where personel_id=? order by gecerlilik_tarihi desc, id desc`).all(p.id);
  res.json({ personel: p, satirlar: rows });
});
app.post('/api/personel/:id/ucret-gecmisi', (req, res) => {
  const p = db.prepare('select id from personel where id=?').get(req.params.id);
  if (!p) return res.status(404).json({ hata: 'Personel bulunamadı.' });
  const net = Number(req.body.net_maas) || 0, brut = Number(req.body.brut_maas) || 0;
  if (net < 0 || brut < 0) return res.status(400).json({ hata: 'Ücret tutarları negatif olamaz.' });
  if (net === 0 && brut === 0) return res.status(400).json({ hata: 'Net veya brüt maaş girilmelidir.' });
  ucretGecmisiEkle(p.id, { net, brut, tarih: gecerliTarih(req.body.gecerlilik_tarihi) || bugunIso(), kaynak: 'Manuel kayıt', aciklama: req.body.aciklama || '' });
  res.json({ ok: true });
});
app.get('/api/personel/:id/karsilastir', (req, res) => {
  const p = db.prepare('select id from personel where id=?').get(req.params.id);
  if (!p) return res.status(404).json({ hata: 'Personel bulunamadı.' });
  const yil = Number(req.query.yil) || new Date().getFullYear();
  const ay = Number(req.query.ay) || (new Date().getMonth() + 1);
  const rows = db.prepare('select * from bordro where personel_id=? and yil=? and ay=?').all(p.id, yil, ay);
  res.json({ yil, ay, resmi: rows.find((r) => r.profil === 'resmi') || null, net: rows.find((r) => r.profil === 'net') || null });
});

app.get('/api/departman', (req, res) => res.json(db.prepare('select * from departman order by kod, adi').all()));
app.post('/api/departman', sadeceAdmin, (req, res) => {
  if (!req.body.adi) return res.status(400).json({ hata: 'Departman adı zorunlu' });
  const r = db.prepare('insert into departman (sube_id,kod,adi) values (?,?,?)').run(req.body.sube_id || null, req.body.kod || '', req.body.adi);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/departman/:id', sadeceAdmin, (req, res) => {
  if (!req.body.adi) return res.status(400).json({ hata: 'Departman adı zorunlu' });
  const r = db.prepare('update departman set kod=?, adi=? where id=?').run(req.body.kod || '', req.body.adi, req.params.id);
  if (!r.changes) return res.status(404).json({ hata: 'Departman bulunamadı.' });
  res.json({ ok: true });
});
app.delete('/api/departman/:id', sadeceAdmin, (req, res) => {
  try { db.prepare('delete from departman where id=?').run(req.params.id); }
  catch (e) { return res.status(400).json({ hata: 'Bu departmanda personel var, silinemez.' }); }
  res.json({ ok: true });
});
app.get('/api/meslek', (req, res) => res.json(db.prepare('select * from meslek order by adi').all()));
app.post('/api/meslek', sadeceAdmin, (req, res) => {
  if (!req.body.adi) return res.status(400).json({ hata: 'Meslek adı zorunlu' });
  const r = db.prepare('insert into meslek (kod,adi) values (?,?)').run(req.body.kod || '', req.body.adi);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/meslek/:id', sadeceAdmin, (req, res) => {
  if (!req.body.adi) return res.status(400).json({ hata: 'Meslek adı zorunlu' });
  const r = db.prepare('update meslek set kod=?, adi=? where id=?').run(req.body.kod || '', req.body.adi, req.params.id);
  if (!r.changes) return res.status(404).json({ hata: 'Meslek bulunamadı.' });
  res.json({ ok: true });
});
app.delete('/api/meslek/:id', sadeceAdmin, (req, res) => {
  try { db.prepare('delete from meslek where id=?').run(req.params.id); }
  catch (e) { return res.status(400).json({ hata: 'Bu meslekte personel var, silinemez.' }); }
  res.json({ ok: true });
});

const donemBasi = (yil, ay) => `${yil}-${String(ay).padStart(2, '0')}-01`;
const donemSonu = (yil, ay) => `${yil}-${pad2(ay)}-${pad2(new Date(yil, ay, 0).getDate())}`;
// Dönem filtresi: ay içinde ayrılan personel o ayın puantaj/bordrosunda görünmeye devam eder.
// Ayrıca henüz işe girmemiş (giriş tarihi dönem sonundan sonra olan) personel hesaba katılmaz.
const DONEM_KOSULU = `and (ifnull(p.giris_tarihi,'') = '' or p.giris_tarihi <= ?)
  and (p.durum='calisan' or (ifnull(p.cikis_tarihi,'') <> '' and p.cikis_tarihi >= ?))`;

app.get('/api/puantaj', (req, res) => {
  const { yil, ay, sube_id } = req.query;
  const personeller = db.prepare(`select p.id, p.ad_soyad, p.sicil, p.tc_no, p.cinsiyet, p.giris_tarihi, p.cikis_tarihi, p.net_maas, p.durum,
      p.gunluk_calisma_saati, d.adi departman_adi, d.kod departman_kod from personel p left join departman d on d.id=p.departman_id
      where (?=0 or p.sube_id=?) ${DONEM_KOSULU} order by d.kod, p.ad_soyad`).all(sube_id || 0, sube_id || 0, donemSonu(yil, ay), donemBasi(yil, ay));
  const hucreler = db.prepare(`select * from puantaj_gun where yil=? and ay=? and personel_id in (${personeller.map(() => '?').join(',') || 'null'})`)
    .all(yil, ay, ...personeller.map((p) => p.id));
  const harita = {};
  for (const h of hucreler) (harita[h.personel_id] ||= {})[h.gun] = h;
  res.json({ personeller, hucreler: harita });
});

app.put('/api/puantaj', (req, res) => {
  const { yil, ay } = req.body;
  const del = db.prepare('delete from puantaj_gun where personel_id=? and yil=? and ay=?');
  const ins = db.prepare(`insert into puantaj_gun (personel_id,yil,ay,gun,durum,eksik_saat,fm1_saat,fm2_saat,bayram_saat,aciklama)
    values (?,?,?,?,?,?,?,?,?,?)`);
  db.exec('begin');
  try {
    for (const satir of req.body.satirlar) {
      del.run(satir.personel_id, yil, ay);
      for (const g of satir.gunler || []) {
        if (!g.durum && !g.eksik_saat && !g.fm1_saat && !g.fm2_saat && !g.bayram_saat) continue;
        ins.run(satir.personel_id, yil, ay, g.gun, g.durum || null, g.eksik_saat || 0, g.fm1_saat || 0, g.fm2_saat || 0, g.bayram_saat || 0, g.aciklama || '');
      }
    }
    db.exec('commit');
  } catch (e) { db.exec('rollback'); return res.status(400).json({ hata: e.message }); }
  res.json({ ok: true });
});

app.get('/api/ekodeme', (req, res) => res.json(db.prepare(`select e.*, p.ad_soyad from ek_odeme e join personel p on p.id=e.personel_id
  where e.yil=? and e.ay=? order by p.ad_soyad`).all(req.query.yil, req.query.ay)));
app.post('/api/ekodeme', (req, res) => { db.prepare('insert into ek_odeme (personel_id,yil,ay,ad,tutar) values (?,?,?,?,?)').run(req.body.personel_id, req.body.yil, req.body.ay, req.body.ad || 'Ek ödeme', req.body.tutar); res.json({ ok: true }); });
app.get('/api/kesinti', (req, res) => res.json(db.prepare(`select k.*, p.ad_soyad from kesinti k join personel p on p.id=k.personel_id
  where k.yil=? and k.ay=? order by p.ad_soyad`).all(req.query.yil, req.query.ay)));
app.post('/api/kesinti', (req, res) => { db.prepare('insert into kesinti (personel_id,yil,ay,ad,tutar) values (?,?,?,?,?)').run(req.body.personel_id, req.body.yil, req.body.ay, req.body.ad || 'Kesinti', req.body.tutar); res.json({ ok: true }); });
app.get('/api/avans', (req, res) => res.json(db.prepare(`select a.*, p.ad_soyad from avans a join personel p on p.id=a.personel_id
  where a.yil=? and a.ay=? order by p.ad_soyad`).all(req.query.yil, req.query.ay)));
app.post('/api/avans', (req, res) => { db.prepare('insert into avans (personel_id,yil,ay,tutar,tarih) values (?,?,?,?,?)').run(req.body.personel_id, req.body.yil, req.body.ay, req.body.tutar, req.body.tarih || ''); res.json({ ok: true }); });
const silSatir = (t) => (req, res) => { db.prepare(`delete from ${t} where id=?`).run(req.params.id); res.json({ ok: true }); };
app.delete('/api/ekodeme/:id', silSatir('ek_odeme'));
app.delete('/api/kesinti/:id', silSatir('kesinti'));
app.delete('/api/avans/:id', silSatir('avans'));

app.get('/api/bordro', (req, res) => {
  const { yil, ay, profil, sube_id } = req.query;
  const rows = db.prepare(`select b.*, p.ad_soyad, p.sicil, p.tc_no, p.iban, p.net_maas, p.brut_maas, p.giris_tarihi, p.cikis_tarihi,
      p.gunluk_calisma_saati, p.cinsiyet,
      d.kod departman_kod, d.adi departman_adi, m.adi meslek_adi
    from bordro b join personel p on p.id=b.personel_id
    left join departman d on d.id=p.departman_id left join meslek m on m.id=p.meslek_id
    where b.yil=? and b.ay=? and b.profil=? and (?=0 or p.sube_id=?) order by d.kod, p.ad_soyad`).all(yil, ay, profil || 'net', sube_id || 0, sube_id || 0);
  const toplamlar = rows.reduce((t, r) => {
    const ekle = (k, v) => { t[k] = (t[k] || 0) + (Number(v) || 0); };
    ekle('bes', r.bes_tutari); ekle('bordro', r.profil === 'net' ? 0 : r.net_odenecek);
    ekle('elden', r.elden_odenecek); ekle('hakedis', r.hakedis); ekle('ekOdeme', r.ek_odeme_toplam);
    ekle('kesinti', r.kesinti_toplam); ekle('avans', r.avans_toplam); ekle('net', r.net_odenecek);
    ekle('banka', r.banka_odenecek); ekle('sgkIsci', r.sgk_isci); ekle('issizlik', r.issizlik);
    ekle('gelirVergisi', r.gelir_vergisi); ekle('damga', r.damga_vergisi); ekle('agi', r.agi_tutari);
    ekle('isverenMaliyet', r.isveren_maliyet); ekle('gelirVergisiIstisna', r.gelir_vergisi_istisnasi);
    ekle('damgaIstisna', r.damga_vergisi_istisnasi);
    return t;
  }, {});
  for (const k of ['bes', 'bordro', 'elden', 'hakedis', 'ekOdeme', 'kesinti', 'avans', 'net', 'banka', 'sgkIsci', 'issizlik', 'gelirVergisi', 'damga', 'agi', 'isverenMaliyet', 'gelirVergisiIstisna', 'damgaIstisna']) {
    toplamlar[k] = Math.round((toplamlar[k] || 0) * 100) / 100;
  }
  res.json({ rows, toplamlar });
});

app.post('/api/maas-hesapla', (req, res) => {
  const { yil, ay, sube_id = 0 } = req.body;
  const profil = req.body.profil === 'resmi' ? 'resmi' : 'net';
  const { ayar, set: mevzuatSeti } = etkinAyarlar(db, yil, ay);
  if (profil === 'resmi') {
    const eksik = eksikAyarlar(ayar);
    if (eksik.length) return res.status(400).json({ hata: 'Ayarlar eksik, resmî bordro hesaplanamaz: ' + eksik.map((k) => AYAR_ETIKETLERI[k] || k).join(', ') });
    const hatalar = ayarHatalari(ayar);
    if (hatalar.length) return res.status(400).json({ hata: 'Ayarlar hatalı, resmî bordro hesaplanamaz: ' + hatalar.join(' ') });
  }
  const personeller = db.prepare(`select p.*, d.adi departman_adi, d.kod departman_kod from personel p left join departman d on d.id=p.departman_id
    where (?=0 or p.sube_id=?) ${DONEM_KOSULU} order by d.kod, p.ad_soyad`).all(sube_id, sube_id, donemSonu(yil, ay), donemBasi(yil, ay));
  const al = db.prepare('select * from puantaj_gun where personel_id=? and yil=? and ay=?');
  const ekT = db.prepare('select coalesce(sum(tutar),0) t from ek_odeme where personel_id=? and yil=? and ay=?');
  const ksT = db.prepare('select coalesce(sum(tutar),0) t from kesinti where personel_id=? and yil=? and ay=?');
  const avT = db.prepare('select coalesce(sum(tutar),0) t from avans where personel_id=? and yil=? and ay=?');
  const kumB = db.prepare(`select coalesce(sum(gv_matrahi),0) t from bordro
    where personel_id=? and profil='resmi' and yil=? and ay<?`);
  const kumA = db.prepare(`select coalesce(sum(asgari_gv_matrahi),0) t from bordro
    where personel_id=? and profil='resmi' and yil=? and ay<?`);
  const onceki = db.prepare('select * from bordro where personel_id=? and yil=? and ay=? and profil=?');
  const BORDRO_ALAN = ['baz_tutar', 'calisilan_gun', 'puantaj_gunu', 'eksik_gun', 'eksik_saat', 'fm1_saat', 'fm2_saat', 'bayram_saat',
    'gunluk_tutar', 'saatlik_tutar', 'eksik_gun_tutari', 'eksik_saat_tutari', 'mesai_tutari', 'hakedis', 'ek_odeme_toplam',
    'kesinti_toplam', 'avans_toplam', 'sgk_isci', 'issizlik', 'gelir_vergisi', 'damga_vergisi', 'bes_tutari', 'agi_tutari',
    'net_odenecek', 'elden_odenecek', 'banka_odenecek', 'brut_sgk_matrahi', 'prim_gun',
    'gv_matrahi', 'asgari_gv_matrahi', 'gelir_vergisi_istisnasi', 'damga_vergisi_istisnasi',
    'isveren_sgk', 'isveren_issizlik', 'isveren_maliyet', 'kilitli', 'hesap_tarihi', 'mevzuat_kodu'];
  const ins = db.prepare(`insert into bordro (personel_id,yil,ay,profil,${BORDRO_ALAN.join(',')})
    values (${Array(4 + BORDRO_ALAN.length).fill('?').join(',')})
    on conflict(personel_id,yil,ay,profil) do update set ${BORDRO_ALAN.map((c) => c + '=excluded.' + c).join(',')}`);
  const up = (b) => ins.run(b.personel_id, b.yil, b.ay, b.profil, ...BORDRO_ALAN.map((c) => b[c] ?? 0));

  let adet = 0, kilitliAtlanan = 0;
  db.exec('begin');
  try {
    for (const p of personeller) {
      const mevcut = onceki.get(p.id, yil, ay, profil);
      if (mevcut && mevcut.kilitli) { kilitliAtlanan++; continue; }
      const ozet = gunOzeti(al.all(p.id, yil, ay));
      const s = hesapla({
        personel: p, ozet,
        ekOdeme: ekT.get(p.id, yil, ay).t, kesinti: ksT.get(p.id, yil, ay).t, avans: avT.get(p.id, yil, ay).t,
        ayar, profil,
        kumuletifOnceki: profil === 'resmi' ? kumB.get(p.id, yil, ay).t : 0,
        kumuletifAsgariOnceki: profil === 'resmi' ? kumA.get(p.id, yil, ay).t : 0,
      });
      up({ ...s, personel_id: p.id, yil, ay, kilitli: 0, hesap_tarihi: new Date().toISOString(), mevzuat_kodu: profil === 'resmi' ? (mevzuatSeti?.kod || '') : '' });
      adet++;
    }
    db.exec('commit');
  } catch (e) { db.exec('rollback'); return res.status(400).json({ hata: e.message }); }
  res.json({ adet, kilitliAtlanan, toplam: personeller.length, mevzuatKodu: profil === 'resmi' ? (mevzuatSeti?.kod || '') : '' });
});

app.post('/api/bordro/kilit', (req, res) => {
  const { yil, ay, profil, kilitli } = req.body;
  db.prepare('update bordro set kilitli=? where yil=? and ay=? and profil=?').run(kilitli ? 1 : 0, yil, ay, profil);
  res.json({ ok: true });
});

app.get('/api/kidem', (req, res) => {
  const sube = Number(req.query.sube_id) || 0;
  const durum = req.query.durum || 'calisan';
  const durumFiltre = durum === 'calisan' || durum === 'ayrilan' ? ' and p.durum=?' : '';
  const args = [sube, sube, ...(durumFiltre ? [durum] : [])];
  const rows = db.prepare(`select p.*, d.adi departman_adi, d.kod departman_kod from personel p left join departman d on d.id=p.departman_id
    where (?=0 or p.sube_id=?)${durumFiltre} order by d.kod, p.ad_soyad`).all(...args);
  const varsayilan = req.query.tarih || new Date().toISOString().slice(0, 10);
  // Referans kişiye bağlıdır: ayrılanın kıdemi çıkış tarihinde durur; filtre ("tumu") bunu değiştirmez.
  const referans = (p) => (p.durum === 'ayrilan' && p.cikis_tarihi) ? p.cikis_tarihi : varsayilan;
  const hesap = rows.map((p) => {
    const ref = referans(p);
    const { ayar: ayarEtkin } = etkinAyarlarTarih(db, ref);
    return { personel: p, ...kidemIhbar({ personel: p, ayar: ayarEtkin, referansTarihi: ref }) };
  });
  const varsayilanAyar = etkinAyarlarTarih(db, varsayilan).ayar;
  res.json({ satirlar: hesap, tavan: Number(varsayilanAyar.kidem_tavan) || 0, tarih: varsayilan });
});

app.put('/api/ayar', sadeceAdmin, (req, res) => {
  const up = db.prepare('update ayar set deger=? where anahtar=?');
  for (const [k, v] of Object.entries(req.body)) up.run(String(v ?? ''), k);
  res.json(db.prepare('select * from ayar order by anahtar').all());
});
app.get('/api/ayar', (req, res) => res.json(db.prepare('select * from ayar order by anahtar').all()));

app.get('/api/kpi', (req, res) => {
  let yil = Number(req.query.yil), ay = Number(req.query.ay);
  if (!Number.isFinite(yil) || !Number.isFinite(ay) || ay < 1 || ay > 12) { const d = new Date(); yil = d.getFullYear(); ay = d.getMonth() + 1; }
  const sube = Number(req.query.sube_id) || 0;
  const filtre = sube ? ' and sube_id=?' : '';
  const arg = sube ? [sube] : [];
  const aySonu = String(new Date(yil, ay, 0).getDate()).padStart(2, '0');
  const DONEM_BAS = `'${donemBasi(yil, ay)}'`, DONEM_SON = `'${yil}-${String(ay).padStart(2, '0')}-${aySonu}'`;
  // Dönem içi: o ay içinde en az bir gün çalışmış (veya o ay girip ayrılmış) herkes.
  const DONEM_ICI = `((ifnull(giris_tarihi,'')='' or giris_tarihi<=${DONEM_SON}) and (durum='calisan' or (ifnull(cikis_tarihi,'')<>'' and cikis_tarihi>=${DONEM_BAS})))`;
  const say = (q, ...a) => db.prepare(q).get(...a).c;
  const donem = `(${yil} || '-' || printf('%02d', ${ay}))`;
  res.json({
    calisan: say(`select count(*) c from personel where durum='calisan' and (ifnull(giris_tarihi,'')='' or giris_tarihi<=${DONEM_SON})${filtre}`, ...arg),
    toplam: say(`select count(*) c from personel where ${DONEM_ICI}${filtre}`, ...arg),
    bay: say(`select count(*) c from personel where ${DONEM_ICI} and cinsiyet='E'${filtre}`, ...arg),
    bayan: say(`select count(*) c from personel where ${DONEM_ICI} and cinsiyet='K'${filtre}`, ...arg),
    emekli: say(`select count(*) c from personel where ${DONEM_ICI} and emekli=1${filtre}`, ...arg),
    engelli: say(`select count(*) c from personel where ${DONEM_ICI} and engelli_durumu=1${filtre}`, ...arg),
    giren: say(`select count(*) c from personel where giris_tarihi like ${donem} || '%'${filtre}`, ...arg),
    ayrilan: say(`select count(*) c from personel where cikis_tarihi like ${donem} || '%'${filtre}`, ...arg),
  });
});

const pad2 = (n) => String(n).padStart(2, '0');
// İzin tarih aralığındaki günler (yasal sınır: tek kayıt en fazla 400 gün).
function izinGunleri(baslangic, bitis) {
  const out = [];
  for (let t = new Date(baslangic); t <= new Date(bitis) && out.length < 400; t.setUTCDate(t.getUTCDate() + 1)) out.push(t.toISOString().slice(0, 10));
  return out;
}

// İzin kaydı puantaj matrisine yansır: boş/C günler izin koduyla işaretlenir, elle girilen saatler korunur.
function izinPuantaj({ personel_id, baslangic, bitis, kod, kaldir = false }) {
  if (!kod) return 0;
  const oku = db.prepare('select durum from puantaj_gun where personel_id=? and yil=? and ay=? and gun=?');
  const yaz = db.prepare(`insert into puantaj_gun (personel_id,yil,ay,gun,durum,eksik_saat,fm1_saat,fm2_saat,bayram_saat,aciklama)
    values (?,?,?,?,?,0,0,0,0,'') on conflict(personel_id,yil,ay,gun) do update set durum=excluded.durum`);
  const birak = db.prepare(`update puantaj_gun set durum=null where personel_id=? and yil=? and ay=? and gun=?`);
  const bosalt = db.prepare(`delete from puantaj_gun where personel_id=? and yil=? and ay=? and gun=?
    and ifnull(durum,'')='' and eksik_saat=0 and fm1_saat=0 and fm2_saat=0 and bayram_saat=0`);
  let islem = 0;
  for (const g of izinGunleri(baslangic, bitis)) {
    const [yil, ay, gun] = g.split('-').map(Number);
    const mevcut = oku.get(personel_id, yil, ay, gun);
    if (kaldir) {
      if (mevcut && mevcut.durum === kod) { birak.run(personel_id, yil, ay, gun); bosalt.run(personel_id, yil, ay, gun); islem++; }
    } else if (!mevcut || !mevcut.durum || mevcut.durum === 'C') { yaz.run(personel_id, yil, ay, gun, kod); islem++; }
  }
  return islem;
}

function izinTarihAraligi(baslangic, bitis) {
  const b = gecerliTarih(baslangic), e = gecerliTarih(bitis);
  if (!b || !e) return { hata: 'Geçerli başlangıç ve bitiş tarihi girin.' };
  if (e < b) return { hata: 'Bitiş tarihi başlangıçtan önce olamaz.' };
  const gun = Math.round((new Date(e) - new Date(b)) / 86400000) + 1;
  if (gun > 400) return { hata: 'Tek izin kaydı en fazla 400 gün olabilir.' };
  return { gun, baslangic: b, bitis: e };
}

app.get('/api/izinler', (req, res) => {
  const { sube_id, yil, ay, durum, personel_id } = req.query;
  const kosullar = [], args = [];
  if (Number(sube_id) > 0) { kosullar.push('p.sube_id=?'); args.push(Number(sube_id)); }
  if (yil && ay) { kosullar.push('i.bitis>=?', 'i.baslangic<=?'); args.push(donemBasi(yil, ay), donemSonu(yil, ay)); }
  if (durum) { kosullar.push('i.durum=?'); args.push(String(durum)); }
  if (Number(personel_id) > 0) { kosullar.push('i.personel_id=?'); args.push(Number(personel_id)); }
  const sql = `select i.*, p.ad_soyad, p.sicil, p.sube_id, s.adi sube_adi,
      ok.ad_soyad olusturan_ad, ok.kullanici_adi olusturan_kullanici,
      onk.ad_soyad onaylayan_ad, onk.kullanici_adi onaylayan_kullanici
    from izin i join personel p on p.id=i.personel_id
    left join sube s on s.id=p.sube_id
    left join kullanici ok on ok.id=i.olusturan_id
    left join kullanici onk on onk.id=i.onaylayan_id
    ${kosullar.length ? 'where ' + kosullar.join(' and ') : ''}
    order by p.ad_soyad, i.baslangic`;
  res.json(db.prepare(sql).all(...args));
});

app.get('/api/onay-sayisi', sadeceAdmin, (req, res) => res.json({ bekleyen: db.prepare("select count(*) c from izin where durum='bekliyor'").get().c }));

app.get('/api/izin-bakiye', (req, res) => {
  const yil = Number(req.query.yil) || new Date().getFullYear();
  const sube = Number(req.query.sube_id) || 0;
  const hak = parseFloat(ayarlar(db).yillik_izin_gun) || 14;
  const rows = db.prepare(`select p.id, p.ad_soyad, p.sicil, p.giris_tarihi,
      coalesce(h.devir_gun,0) devir, coalesce(h.ek_gun,0) ek, coalesce(h.aciklama,'') devir_aciklama,
      (select ifnull(sum(i.gun_sayisi),0) from izin i where i.personel_id=p.id and i.tur='YILLIK' and i.durum='onaylandi' and substr(i.baslangic,1,4)=?) kullanilan,
      (select ifnull(sum(i.gun_sayisi),0) from izin i where i.personel_id=p.id and i.tur='YILLIK' and i.durum='bekliyor' and substr(i.baslangic,1,4)=?) bekleyen
    from personel p left join izin_hak h on h.personel_id=p.id and h.yil=?
    where p.durum='calisan' and (?=0 or p.sube_id=?) order by p.ad_soyad`).all(String(yil), String(yil), yil, sube, sube);
  res.json({
    yil, hak,
    satirlar: rows.map((r) => {
      const toplam_hak = Math.round((hak + (Number(r.devir) || 0) + (Number(r.ek) || 0)) * 100) / 100;
      return { ...r, hak, toplam_hak, kalan: Math.round((toplam_hak - (Number(r.kullanilan) || 0)) * 100) / 100 };
    }),
  });
});

const izinEkleStmt = db.prepare(`insert into izin (personel_id,tur,baslangic,bitis,ucretli,gun_sayisi,aciklama,durum,olusturan_id,olusturma_tarihi)
  values (?,?,?,?,?,?,?,?,?,?)`);

app.post('/api/izin', (req, res) => {
  const b = req.body;
  if (!b.personel_id || !b.baslangic || !b.bitis) return res.status(400).json({ hata: 'Personel, başlangıç ve bitiş tarihi zorunlu' });
  const aralik = izinTarihAraligi(b.baslangic, b.bitis);
  if (aralik.hata) return res.status(400).json({ hata: aralik.hata });
  if (!db.prepare('select id from personel where id=?').get(b.personel_id)) return res.status(404).json({ hata: 'Personel bulunamadı.' });
  const tur = b.tur || 'YILLIK';
  const r = izinEkleStmt.run(b.personel_id, tur, aralik.baslangic, aralik.bitis, b.ucretli ? 1 : 0, aralik.gun, b.aciklama || '', 'bekliyor', req.kullanici.id, simdiIso());
  res.json({ ok: true, id: Number(r.lastInsertRowid), gun_sayisi: aralik.gun, durum: 'bekliyor', puantaj_kod: IZIN_TUR_KODU[tur] || '', isaretlenen: 0 });
});

app.post('/api/izin/toplu', (req, res) => {
  const b = req.body;
  const ids = Array.isArray(b.personel_ids) ? [...new Set(b.personel_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))] : [];
  if (!ids.length) return res.status(400).json({ hata: 'En az bir personel seçin.' });
  if (!b.baslangic || !b.bitis) return res.status(400).json({ hata: 'Başlangıç ve bitiş tarihi zorunlu' });
  const aralik = izinTarihAraligi(b.baslangic, b.bitis);
  if (aralik.hata) return res.status(400).json({ hata: aralik.hata });
  const tur = b.tur || 'YILLIK';
  const varMi = db.prepare('select id from personel where id=?');
  const gecerli = ids.filter((id) => varMi.get(id));
  if (!gecerli.length) return res.status(404).json({ hata: 'Seçilen personeller bulunamadı.' });
  const ekle = db.prepare(`insert into izin (personel_id,tur,baslangic,bitis,ucretli,gun_sayisi,aciklama,durum,olusturan_id,olusturma_tarihi)
    values (?,?,?,?,?,?,?,?,?,?)`);
  db.exec('begin');
  try {
    for (const id of gecerli) ekle.run(id, tur, aralik.baslangic, aralik.bitis, b.ucretli ? 1 : 0, aralik.gun, b.aciklama || '', 'bekliyor', req.kullanici.id, simdiIso());
    db.exec('commit');
  } catch (e) { db.exec('rollback'); return res.status(400).json({ hata: e.message }); }
  res.json({ ok: true, olusturulan: gecerli.length, atlanan: ids.length - gecerli.length, gun_sayisi: aralik.gun, durum: 'bekliyor' });
});

app.post('/api/izin/:id/onayla', sadeceAdmin, (req, res) => {
  const kayit = db.prepare('select * from izin where id=?').get(req.params.id);
  if (!kayit) return res.status(404).json({ hata: 'İzin kaydı bulunamadı.' });
  if (kayit.durum !== 'bekliyor') return res.status(400).json({ hata: 'Bu izin talebi daha önce sonuçlandırılmış.' });
  db.exec('begin');
  try {
    db.prepare("update izin set durum='onaylandi', onaylayan_id=?, onay_tarihi=? where id=?").run(req.kullanici.id, simdiIso(), kayit.id);
    const isaretlenen = izinPuantaj({ personel_id: kayit.personel_id, baslangic: kayit.baslangic, bitis: kayit.bitis, kod: IZIN_TUR_KODU[kayit.tur] });
    db.exec('commit');
    res.json({ ok: true, durum: 'onaylandi', isaretlenen });
  } catch (e) { db.exec('rollback'); res.status(400).json({ hata: e.message }); }
});

app.post('/api/izin/:id/reddet', sadeceAdmin, (req, res) => {
  const kayit = db.prepare('select * from izin where id=?').get(req.params.id);
  if (!kayit) return res.status(404).json({ hata: 'İzin kaydı bulunamadı.' });
  if (kayit.durum !== 'bekliyor') return res.status(400).json({ hata: 'Bu izin talebi daha önce sonuçlandırılmış.' });
  db.prepare("update izin set durum='reddedildi', onaylayan_id=?, onay_tarihi=? where id=?").run(req.kullanici.id, simdiIso(), kayit.id);
  res.json({ ok: true, durum: 'reddedildi' });
});

app.post('/api/izin-devir', sadeceAdmin, (req, res) => {
  const yil = Number(req.body?.yil);
  if (!Number.isInteger(yil) || yil < 2000 || yil > 2100) return res.status(400).json({ hata: 'Geçerli bir yıl girin.' });
  const satirlar = Array.isArray(req.body?.satirlar) ? req.body.satirlar : [];
  if (!satirlar.length) return res.status(400).json({ hata: 'Aktarılacak satır yok.' });
  const up = db.prepare(`insert into izin_hak (personel_id, yil, devir_gun, ek_gun, aciklama) values (?,?,?,?,?)
    on conflict(personel_id, yil) do update set devir_gun=excluded.devir_gun, ek_gun=excluded.ek_gun, aciklama=excluded.aciklama`);
  let adet = 0;
  db.exec('begin');
  try {
    for (const s of satirlar) {
      const devir = Number(s.devir_gun) || 0, ek = Number(s.ek_gun) || 0;
      if (devir < 0 || ek < 0) throw new Error('Devir veya ek gün negatif olamaz.');
      if (!db.prepare('select id from personel where id=?').get(s.personel_id)) continue;
      up.run(s.personel_id, yil, devir, ek, s.aciklama || '');
      adet++;
    }
    db.exec('commit');
  } catch (e) { db.exec('rollback'); return res.status(400).json({ hata: e.message }); }
  res.json({ ok: true, adet });
});

app.delete('/api/izin/:id', (req, res) => {
  const kayit = db.prepare('select * from izin where id=?').get(req.params.id);
  if (!kayit) return res.json({ ok: true, silinen: 0 });
  const admin = req.kullanici.yetki === 'admin';
  if (!admin && !(kayit.durum === 'bekliyor' && kayit.olusturan_id === req.kullanici.id)) return res.status(403).json({ hata: 'Onaylanmış izinleri yalnızca yönetici silebilir.' });
  db.exec('begin');
  try {
    db.prepare('delete from izin where id=?').run(kayit.id);
    const silinen = kayit.durum === 'onaylandi' ? izinPuantaj({ personel_id: kayit.personel_id, baslangic: kayit.baslangic, bitis: kayit.bitis, kod: IZIN_TUR_KODU[kayit.tur], kaldir: true }) : 0;
    db.exec('commit');
    res.json({ ok: true, silinen });
  } catch (e) { db.exec('rollback'); res.status(400).json({ hata: e.message }); }
});

/* ---------- raporlar (CSV / Excel / PDF) ---------- */
const RAPOR_AYLARI = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const depAd = (p) => `${p.departman_kod ? p.departman_kod + ' - ' : ''}${p.departman_adi || ''}`.trim();
const raporYilAy = (req) => {
  const simdi = new Date();
  const yil = req.query.yil === undefined ? simdi.getFullYear() : Number(req.query.yil);
  const ay = req.query.ay === undefined ? simdi.getMonth() + 1 : Number(req.query.ay);
  if (!Number.isInteger(yil) || yil < 2000 || yil > 2100 || !Number.isInteger(ay) || ay < 1 || ay > 12) return null;
  return { yil, ay };
};
function raporAltSatiri(yil, ay, sube_id, ek = '') {
  const firma = db.prepare('select adi from firma limit 1').get()?.adi || '';
  const sube = Number(sube_id) > 0 ? (db.prepare('select adi from sube where id=?').get(Number(sube_id))?.adi || 'Tüm şubeler') : 'Tüm şubeler';
  return [firma, `${RAPOR_AYLARI[ay - 1]} ${yil}`, sube, ek].filter(Boolean).join(' · ');
}
function toplamSatiriYap(kolonlar, satirlar, etiket = 'TOPLAM') {
  const out = {};
  const ilkMetin = kolonlar.find((k) => !k.tip);
  if (ilkMetin) out[ilkMetin.anahtar] = etiket;
  for (const k of kolonlar) {
    if (!k.toplam || !k.tip) continue;
    out[k.anahtar] = Math.round(satirlar.reduce((t, s) => t + (Number(s[k.anahtar]) || 0), 0) * 100) / 100;
  }
  return out;
}

function puantajVerisiGetir(yil, ay, sube_id) {
  const personeller = db.prepare(`select p.id, p.ad_soyad, p.sicil, p.tc_no, p.cinsiyet, p.giris_tarihi, p.cikis_tarihi, p.net_maas, p.durum,
      p.gunluk_calisma_saati, d.adi departman_adi, d.kod departman_kod from personel p left join departman d on d.id=p.departman_id
      where (?=0 or p.sube_id=?) ${DONEM_KOSULU} order by d.kod, p.ad_soyad`).all(sube_id || 0, sube_id || 0, donemSonu(yil, ay), donemBasi(yil, ay));
  const hucreler = db.prepare(`select * from puantaj_gun where yil=? and ay=? and personel_id in (${personeller.map(() => '?').join(',') || 'null'})`)
    .all(yil, ay, ...personeller.map((p) => p.id));
  const harita = {};
  for (const h of hucreler) (harita[h.personel_id] ||= {})[h.gun] = h;
  return { personeller, hucreler: harita };
}

const PUANTAJ_BASE_KOLONLARI = [
  { anahtar: 'ad_soyad', baslik: 'Personel', genislik: 25 },
  { anahtar: 'sicil', baslik: 'Sicil', genislik: 10 },
  { anahtar: 'departman', baslik: 'Departman', genislik: 16 },
];
const PUANTAJ_OZET_KOLONLARI = [
  ['puantajGunu', 'P.Gün'], ['calisilan', 'Çalışılan'], ['haftaTatili', 'Hafta Tatili'], ['bayram', 'Bayram'],
  ['yillik', 'Yıllık İzin'], ['rapor', 'Rapor'], ['ucretsiz', 'Ücretsiz'], ['devamsiz', 'Devamsız'], ['mazeret', 'Mazeret'],
  ['eksikGun', 'Eksik Gün'], ['eksikSaat', 'Eksik Saat'], ['fm1', 'FM1'], ['fm2', 'FM2'], ['bayramSaat', 'Bayram Mesai'],
].map(([anahtar, baslik]) => ({ anahtar, baslik, genislik: 8, tip: 'sayi', toplam: true }));
function puantajKolonlari(gunSayisi, pdf = false) {
  const gunler = pdf ? [] : Array.from({ length: gunSayisi }, (_, i) => ({ anahtar: 'g_' + (i + 1), baslik: String(i + 1), genislik: 4.2 }));
  return [...PUANTAJ_BASE_KOLONLARI, ...gunler, ...PUANTAJ_OZET_KOLONLARI];
}
function raporPuantajSatirlari(data) {
  const gunSayisi = new Date(data.yil, data.ay, 0).getDate();
  return data.personeller.map((p) => {
    const h = data.hucreler[p.id] || {};
    const oz = gunOzeti(Object.values(h));
    const row = { ad_soyad: p.ad_soyad, sicil: p.sicil || '', departman: depAd(p), ...oz };
    for (let g = 1; g <= gunSayisi; g++) row['g_' + g] = h[g]?.durum || '';
    return row;
  });
}

function bordroKolonlari(profil, pdf = false) {
  const base = [
    { anahtar: 'ad_soyad', baslik: 'Personel', genislik: 24 },
    { anahtar: 'sicil', baslik: 'Sicil', genislik: 9 },
    { anahtar: 'departman', baslik: 'Departman', genislik: 15 },
  ];
  const k = (anahtar, baslik, genislik, tip = 'para', toplam = true) => ({ anahtar, baslik, genislik, tip, toplam });
  const ortak = [k('baz_tutar', 'Baz Tutar', 12), { anahtar: 'gun', baslik: 'Gün (P/Ç)', genislik: 9 }, k('mesai', 'Mesai sa', 8, 'sayi'), k('ek_odeme_toplam', 'Ek Ödeme', 11), k('kesinti_toplam', 'Kesinti', 11), k('avans_toplam', 'Avans', 11), k('hakedis', 'Hakediş', 12)];
  if (profil === 'resmi') {
    const temel = [k('sgk_isci', 'SGK İşçi', 11), k('issizlik', 'İşsizlik', 9), k('gelir_vergisi', 'Gelir Vergisi', 11), k('damga_vergisi', 'Damga', 9), k('bes_tutari', 'BES', 9), k('net_odenecek', 'Net Hak Ediş', 13), k('banka_odenecek', 'Banka', 12), k('isveren_maliyet', 'İşveren Maliyeti', 13)];
    if (pdf) return [...base, ...ortak, ...temel];
    return [...base, ...ortak.slice(0, 7), k('brut_sgk_matrahi', 'SGK Matrahı', 12), ...temel.slice(0, 2), k('gv_matrahi', 'GV Matrahı', 12), k('gelir_vergisi_istisnasi', 'GV İstisnası', 11), temel[2], k('damga_vergisi_istisnasi', 'Damga İstisnası', 11), temel[3], temel[4], k('agi_tutari', 'AGI', 9), k('prim_gun', 'Prim Günü', 9, 'sayi'), temel[5], temel[6], temel[7]];
  }
  return [...base, ...ortak, k('net_odenecek', 'Net Ödenen', 13), k('elden_odenecek', 'Elden Kalan', 13)];
}
function raporBordroSatirlari(rows) {
  return rows.map((r) => ({ ...r, ad_soyad: r.ad_soyad, sicil: r.sicil || '', departman: depAd(r), gun: `${r.puantaj_gunu}/${r.calisilan_gun}`, mesai: Math.round(((+r.fm1_saat || 0) + (+r.fm2_saat || 0) + (+r.bayram_saat || 0)) * 100) / 100 }));
}
function raporBordroSorgu(yil, ay, profil, sube_id) {
  return db.prepare(`select b.*, p.ad_soyad, p.sicil, p.tc_no, p.iban, p.net_maas, p.brut_maas, p.giris_tarihi, p.cikis_tarihi,
      p.gunluk_calisma_saati, p.cinsiyet, d.kod departman_kod, d.adi departman_adi, m.adi meslek_adi
    from bordro b join personel p on p.id=b.personel_id
    left join departman d on d.id=p.departman_id left join meslek m on m.id=p.meslek_id
    where b.yil=? and b.ay=? and b.profil=? and (?=0 or p.sube_id=?) order by d.kod, p.ad_soyad`).all(yil, ay, profil, sube_id || 0, sube_id || 0);
}

async function raporGonder(res, format, dosyaTemeli, rapor) {
  format = String(format || 'xlsx').toLowerCase();
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${dosyaTemeli}.csv"`);
    return res.end(raporCsv(rapor));
  }
  if (format === 'xlsx') {
    const buf = await raporXlsx({ ...rapor, sayfaAdi: rapor.sayfaAdi || 'Rapor' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${dosyaTemeli}.xlsx"`);
    return res.end(buf);
  }
  if (format === 'pdf') {
    const buf = await raporPdf(rapor);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${dosyaTemeli}.pdf"`);
    return res.end(buf);
  }
  return res.status(400).json({ hata: 'Desteklenmeyen rapor biçimi. format=csv, xlsx veya pdf olmalı.' });
}

app.get('/api/rapor/puantaj', async (req, res) => {
  try {
    const d = raporYilAy(req); if (!d) return res.status(400).json({ hata: 'Geçerli yıl ve ay girin.' });
    const sube_id = Number(req.query.sube_id) || 0;
    const fmt = String(req.query.format || 'xlsx').toLowerCase();
    if (!['csv', 'xlsx', 'pdf'].includes(fmt)) return res.status(400).json({ hata: 'Desteklenmeyen rapor biçimi.' });
    const data = { ...puantajVerisiGetir(d.yil, d.ay, sube_id), ...d };
    const gunSayisi = new Date(d.yil, d.ay, 0).getDate();
    const kolonlar = puantajKolonlari(gunSayisi, fmt === 'pdf');
    const satirlar = raporPuantajSatirlari(data);
    const toplamSatiri = toplamSatiriYap(kolonlar, satirlar);
    const baslik = fmt === 'pdf' ? 'Puantaj Özet Raporu' : 'Puantaj Raporu';
    const rapor = { baslik, altBaslik: raporAltSatiri(d.yil, d.ay, sube_id, `${satirlar.length} personel`), kolonlar, satirlar, toplamSatiri,
      dipnot: fmt === 'pdf' ? 'Gün gün puantaj matrisi için Excel veya CSV çıktısını kullanın. Bu rapor bilgilendirme amaçlıdır.' : '', sayfaAdi: 'Puantaj' };
    await raporGonder(res, fmt, `DMR-Personel-Puantaj-${d.yil}-${pad2(d.ay)}`, rapor);
  } catch (e) { console.error('Puantaj raporu:', e); if (!res.headersSent) res.status(500).json({ hata: 'Rapor oluşturulamadı: ' + e.message }); }
});

app.get('/api/rapor/bordro', async (req, res) => {
  try {
    const d = raporYilAy(req); if (!d) return res.status(400).json({ hata: 'Geçerli yıl ve ay girin.' });
    const sube_id = Number(req.query.sube_id) || 0;
    const profil = req.query.profil === 'resmi' ? 'resmi' : 'net';
    const fmt = String(req.query.format || 'xlsx').toLowerCase();
    if (!['csv', 'xlsx', 'pdf'].includes(fmt)) return res.status(400).json({ hata: 'Desteklenmeyen rapor biçimi.' });
    const rows = raporBordroSorgu(d.yil, d.ay, profil, sube_id);
    const kolonlar = bordroKolonlari(profil, fmt === 'pdf');
    const satirlar = raporBordroSatirlari(rows);
    const toplamSatiri = toplamSatiriYap(kolonlar, satirlar);
    const ad = profil === 'resmi' ? 'Resmî Bordro Raporu' : 'Gayrı Resmî Bordro Raporu';
    const rapor = { baslik: ad, altBaslik: raporAltSatiri(d.yil, d.ay, sube_id, `${satirlar.length} personel`), kolonlar, satirlar, toplamSatiri,
      dipnot: profil === 'resmi'
        ? 'Bu rapor DMR-Personel tarafından üretilmiştir. Resmî bordro ve beyan öncesinde güncel mevzuatı ve parametreleri yetkili uzmanınıza doğrulatın.'
        : 'Gayrı resmî bordro resmî beyan yerine geçmez; yalnızca dahili net hesaplamadır.', sayfaAdi: profil === 'resmi' ? 'Resmi Bordro' : 'Gayri Resmi Bordro' };
    await raporGonder(res, fmt, `DMR-Personel-Bordro-${profil === 'resmi' ? 'Resmi' : 'Gayri-Resmi'}-${d.yil}-${pad2(d.ay)}`, rapor);
  } catch (e) { console.error('Bordro raporu:', e); if (!res.headersSent) res.status(500).json({ hata: 'Rapor oluşturulamadı: ' + e.message }); }
});

app.get('/api/rapor/personel', async (req, res) => {
  try {
    const sube_id = Number(req.query.sube_id) || 0;
    const durum = req.query.durum === undefined ? '' : String(req.query.durum);
    const fmt = String(req.query.format || 'xlsx').toLowerCase();
    if (!['csv', 'xlsx'].includes(fmt)) return res.status(400).json({ hata: 'Personel raporu için format=csv veya xlsx kullanın.' });
    const rows = db.prepare(`select p.*, d.adi departman_adi, d.kod departman_kod, m.adi meslek_adi, s.adi sube_adi
      from personel p left join departman d on d.id=p.departman_id left join meslek m on m.id=p.meslek_id left join sube s on s.id=p.sube_id
      where (?=0 or p.sube_id=?) and (?='' or p.durum=?) order by d.kod, p.ad_soyad`).all(sube_id, sube_id, durum, durum);
    const kolonlar = [
      { anahtar: 'id', baslik: 'P.N', genislik: 7, tip: 'sayi' }, { anahtar: 'ad_soyad', baslik: 'Adı Soyadı', genislik: 26 }, { anahtar: 'sicil', baslik: 'Sicil', genislik: 11 },
      { anahtar: 'tc_no', baslik: 'TC No', genislik: 14 }, { anahtar: 'departman', baslik: 'Departman', genislik: 18 }, { anahtar: 'meslek', baslik: 'Meslek', genislik: 16 },
      { anahtar: 'giris_tarihi', baslik: 'İşe Giriş', genislik: 12 }, { anahtar: 'cikis_tarihi', baslik: 'İşten Çıkış', genislik: 12 },
      { anahtar: 'net_maas', baslik: 'Net Maaş', genislik: 13, tip: 'para' }, { anahtar: 'brut_maas', baslik: 'Brüt Maaş', genislik: 13, tip: 'para' },
      { anahtar: 'telefon', baslik: 'Telefon', genislik: 16 }, { anahtar: 'iban', baslik: 'IBAN', genislik: 28 }, { anahtar: 'durum', baslik: 'Durum', genislik: 11 },
    ];
    const satirlar = rows.map((p) => ({ ...p, departman: depAd(p), meslek: p.meslek_adi || '', durum: p.durum === 'calisan' ? 'Çalışıyor' : 'İşten Ayrıldı' }));
    const rapor = { baslik: 'Personel Listesi', altBaslik: [db.prepare('select adi from firma limit 1').get()?.adi || '', sube_id ? (db.prepare('select adi from sube where id=?').get(sube_id)?.adi || '') : 'Tüm şubeler', `${satirlar.length} personel`].filter(Boolean).join(' · '), kolonlar, satirlar, sayfaAdi: 'Personel' };
    const dosya = `DMR-Personel-Personel-${durum || 'Tumu'}`;
    await raporGonder(res, fmt, dosya, rapor);
  } catch (e) { console.error('Personel raporu:', e); if (!res.headersSent) res.status(500).json({ hata: 'Rapor oluşturulamadı: ' + e.message }); }
});

app.get('/api/rapor/izin', async (req, res) => {
  try {
    const d = raporYilAy(req); if (!d) return res.status(400).json({ hata: 'Geçerli yıl ve ay girin.' });
    const sube_id = Number(req.query.sube_id) || 0;
    const fmt = String(req.query.format || 'xlsx').toLowerCase();
    if (!['csv', 'xlsx', 'pdf'].includes(fmt)) return res.status(400).json({ hata: 'Desteklenmeyen rapor biçimi.' });
    const rows = db.prepare(`select i.*, p.ad_soyad, p.sicil, s.adi sube_adi, ok.ad_soyad olusturan_ad, onk.ad_soyad onaylayan_ad
      from izin i join personel p on p.id=i.personel_id left join sube s on s.id=p.sube_id
      left join kullanici ok on ok.id=i.olusturan_id left join kullanici onk on onk.id=i.onaylayan_id
      where (?=0 or p.sube_id=?) and i.bitis>=? and i.baslangic<=? order by p.ad_soyad, i.baslangic`).all(sube_id, sube_id, donemBasi(d.yil, d.ay), donemSonu(d.yil, d.ay));
    const durumAd = { bekliyor: 'Onay bekliyor', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi' };
    const kolonlar = [
      { anahtar: 'ad_soyad', baslik: 'Personel', genislik: 24 }, { anahtar: 'sicil', baslik: 'Sicil', genislik: 10 }, { anahtar: 'sube_adi', baslik: 'Şube', genislik: 13 },
      { anahtar: 'tur', baslik: 'Tür', genislik: 13 }, { anahtar: 'baslangic', baslik: 'Başlangıç', genislik: 11 }, { anahtar: 'bitis', baslik: 'Bitiş', genislik: 11 },
      { anahtar: 'gun_sayisi', baslik: 'Gün', genislik: 7, tip: 'sayi', toplam: true }, { anahtar: 'ucretli_ad', baslik: 'Ücretli', genislik: 8 }, { anahtar: 'durum_ad', baslik: 'Durum', genislik: 13 },
      { anahtar: 'olusturan_ad', baslik: 'Talep Eden', genislik: 16 }, { anahtar: 'onaylayan_ad', baslik: 'Onaylayan', genislik: 16 }, { anahtar: 'aciklama', baslik: 'Açıklama', genislik: 24 },
    ];
    const satirlar = rows.map((r) => ({ ...r, ucretli_ad: r.ucretli ? 'Evet' : 'Hayır', durum_ad: durumAd[r.durum] || r.durum, olusturan_ad: r.olusturan_ad || '—', onaylayan_ad: r.onaylayan_ad || '—' }));
    const rapor = { baslik: 'İzin Raporu', altBaslik: raporAltSatiri(d.yil, d.ay, sube_id, `${satirlar.length} kayıt`), kolonlar, satirlar, toplamSatiri: toplamSatiriYap(kolonlar, satirlar), sayfaAdi: 'Izinler' };
    await raporGonder(res, fmt, `DMR-Personel-Izin-${d.yil}-${pad2(d.ay)}`, rapor);
  } catch (e) { console.error('İzin raporu:', e); if (!res.headersSent) res.status(500).json({ hata: 'Rapor oluşturulamadı: ' + e.message }); }
});

/* ---------- güncelleme uçları ---------- */
app.get('/api/guncelleme/durum', async (req, res) => {
  if (GUNCELLEME_AKTIF && !GUNCELLEME.kontrolZamani && !GUNCELLEME.kontrolEdiliyor) {
    try { await guncellemeDenetle(); } catch { }
  }
  res.json(guncellemeDurumCevabi());
});

app.post('/api/guncelleme/denetle', async (req, res) => {
  if (GUNCELLEME_AKTIF) { try { await guncellemeDenetle(); } catch { } }
  res.json(guncellemeDurumCevabi());
});

app.post('/api/guncelleme/uygulama/indir', sadeceAdmin, async (req, res) => {
  try {
    const indirme = await uygulamaGuncellemesiniIndir();
    res.json({ ok: true, indirme, durum: guncellemeDurumCevabi() });
  } catch (e) { res.status(400).json({ hata: e.message, durum: guncellemeDurumCevabi() }); }
});

app.post('/api/guncelleme/uygulama/kur', sadeceAdmin, (req, res) => {
  if (!GUNCELLEME_AKTIF) return res.status(400).json({ hata: 'Güncelleme denetimi bu kurulumda kapalı.' });
  if (!yerelIstek(req)) return res.status(403).json({ hata: 'Uygulama güncellemesi yalnız sunucu bilgisayarından başlatılabilir.' });
  if (guncellemeBaslatiliyor) return res.status(409).json({ hata: 'Güncelleme zaten başlatılıyor.' });
  const u = GUNCELLEME.uygulama, i = GUNCELLEME.indirme;
  if (!u || semverKarsilastir(u.surum, UYGULAMA_SURUMU) <= 0) return res.status(400).json({ hata: 'Kurulacak yeni bir sürüm yok.' });
  if (i.durum !== 'hazir' || i.surum !== u.surum || !i.dosya || !fs.existsSync(i.dosya)) return res.status(400).json({ hata: 'Güncelleme dosyası indirilmedi veya hazır değil.' });
  try {
    const buf = fs.readFileSync(i.dosya);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (buf.length !== Number(u.boyut) || sha !== String(u.sha256).toLowerCase()) return res.status(400).json({ hata: 'İndirilmiş güncelleme dosyası doğrulanamadı; yeniden indirin.' });
  } catch (e) { return res.status(400).json({ hata: 'Güncelleme dosyası okunamadı: ' + e.message }); }
  const launcher = path.join(import.meta.dirname, 'DMR-Personel.exe');
  if (!fs.existsSync(launcher)) return res.status(400).json({ hata: 'Bu geliştirme kopyasında otomatik güncelleme başlatıcısı bulunmuyor.' });
  try {
    fs.writeFileSync(GUNCELLEME_FLAG, JSON.stringify({ surum: u.surum, dosya: i.dosya, zaman: simdiIso() }), 'utf8');
    guncellemeBaslatiliyor = true;
    const cocuk = spawn(launcher, ['--update', i.dosya, u.surum], { detached: true, stdio: 'ignore', cwd: import.meta.dirname, env: process.env });
    cocuk.on('error', (e) => console.error('Güncelleyici başlatılamadı:', e.message));
    cocuk.unref();
    res.json({ ok: true, mesaj: 'Güncelleme hazırlanıyor. Uygulama birazdan yeniden başlatılacak.' });
    res.on('finish', () => setTimeout(() => process.exit(0), 900));
  } catch (e) {
    guncellemeBaslatiliyor = false;
    try { fs.rmSync(GUNCELLEME_FLAG, { force: true }); } catch { }
    res.status(500).json({ hata: 'Güncelleme başlatılamadı: ' + e.message });
  }
});

/* ---------- yasal parametre uçları ---------- */
app.get('/api/mevzuat', (req, res) => res.json({ setler: mevzuatYerelOzetleri() }));

app.get('/api/mevzuat/donem', (req, res) => {
  const yil = Number(req.query.yil), ay = Number(req.query.ay);
  if (!Number.isInteger(yil) || !Number.isInteger(ay) || ay < 1 || ay > 12) return res.status(400).json({ hata: 'Geçerli yıl ve ay girin.' });
  const { ayar, set } = etkinAyarlar(db, yil, ay);
  res.json({
    yil, ay, set: set ? mevzuatSetiOzet(set) : null, kaynak: set ? 'mevzuat' : 'elle',
    eksikAyarlar: eksikAyarlar(ayar), ayarHatalari: ayarHatalari(ayar),
  });
});

app.post('/api/mevzuat/onizleme', sadeceAdmin, async (req, res) => {
  try {
    if (!GUNCELLEME.mevzuat && GUNCELLEME_AKTIF) { try { await guncellemeDenetle(); } catch { } }
    const entry = (GUNCELLEME.mevzuat?.setler || []).find((s) => s.kod === String(req.body.kod || ''));
    if (!entry) return res.status(404).json({ hata: 'Bu kod için yayınlanmış yasal parametre seti bulunamadı.' });
    const { set, url } = await uzakMevzuatSetiIndir(entry);
    const eski = etkinAyarlarTarih(db, set.gecerlilik_baslangic);
    let eskiSet = eski.set, eskiAyar = eski.ayar;
    if (!eskiSet) {
      const onceki = db.prepare(`select * from mevzuat_setleri where aktif=1 and gecerlilik_bitis < ? order by gecerlilik_bitis desc, id desc limit 1`).get(set.gecerlilik_baslangic);
      if (onceki) {
        eskiSet = onceki;
        try { eskiAyar = mevzuatAyarBirlestir(ayarlar(db), JSON.parse(onceki.parametreler)); } catch { }
      }
    }
    const farklar = Object.keys(set.parametreler).map((anahtar) => {
      const eskiHam = eskiAyar[anahtar];
      const eskiDeger = eskiHam === '' || eskiHam == null ? null : Number(eskiHam);
      const yeniDeger = set.parametreler[anahtar];
      return { anahtar, etiket: AYAR_ETIKETLERI[anahtar] || anahtar, eski: Number.isFinite(eskiDeger) ? eskiDeger : null, yeni: yeniDeger, degisti: eskiDeger === null || Math.abs(eskiDeger - yeniDeger) > 1e-9 };
    }).sort((a, b) => {
      const s = AYAR_SIRASI.map((x) => x.anahtar);
      return s.indexOf(a.anahtar) - s.indexOf(b.anahtar);
    });
    res.json({ ok: true, set, farklar, mevcutSetKodu: eskiSet?.kod || '', mevcutKaynak: eskiSet ? 'mevzuat' : 'elle', uzakUrl: url });
  } catch (e) { res.status(400).json({ hata: e.message }); }
});

app.post('/api/mevzuat/uygula', sadeceAdmin, async (req, res) => {
  try {
    if (!GUNCELLEME.mevzuat) return res.status(400).json({ hata: 'Önce güncellemeleri denetleyin.' });
    const entry = (GUNCELLEME.mevzuat.setler || []).find((s) => s.kod === String(req.body.kod || ''));
    if (!entry) return res.status(404).json({ hata: 'Yayınlanmış yasal set bulunamadı.' });
    const { set, url, sha256 } = await uzakMevzuatSetiIndir(entry);
    const simdi = simdiIso();
    let devreDisiKodlar = [];
    let yeniSatir;
    try {
      db.exec('begin');
      devreDisiKodlar = db.prepare(`select kod from mevzuat_setleri where aktif=1 and not (gecerlilik_bitis < ? or gecerlilik_baslangic > ?)`).all(set.gecerlilik_baslangic, set.gecerlilik_bitis).map((r) => r.kod);
      db.prepare(`update mevzuat_setleri set aktif=0 where aktif=1 and not (gecerlilik_bitis < ? or gecerlilik_baslangic > ?)`).run(set.gecerlilik_baslangic, set.gecerlilik_bitis);
      db.prepare(`insert into mevzuat_setleri (kod, ad, gecerlilik_baslangic, gecerlilik_bitis, yayim_tarihi, kaynak, kaynak_url, aciklama, parametreler, sha256, uzak_url, aktif, uygulayan_id, uygulama_tarihi, olusturma_tarihi)
        values (?,?,?,?,?,?,?,?,?,?,?,1,?,?,?)
        on conflict(kod) do update set ad=excluded.ad, gecerlilik_baslangic=excluded.gecerlilik_baslangic, gecerlilik_bitis=excluded.gecerlilik_bitis,
          yayim_tarihi=excluded.yayim_tarihi, kaynak=excluded.kaynak, kaynak_url=excluded.kaynak_url, aciklama=excluded.aciklama,
          parametreler=excluded.parametreler, sha256=excluded.sha256, uzak_url=excluded.uzak_url, aktif=1,
          uygulayan_id=excluded.uygulayan_id, uygulama_tarihi=excluded.uygulama_tarihi, olusturma_tarihi=excluded.olusturma_tarihi`)
        .run(set.kod, set.ad, set.gecerlilik_baslangic, set.gecerlilik_bitis, set.yayim_tarihi || '', set.kaynak || '', set.kaynak_url || '', set.aciklama || '',
          JSON.stringify(set.parametreler), sha256, url, req.kullanici.id, simdi, simdi);
      yeniSatir = db.prepare('select * from mevzuat_setleri where kod=?').get(set.kod);
      const etkilenenBordro = db.prepare(`select distinct b.yil, b.ay, b.profil from bordro b where b.kilitli=0
        and printf('%04d-%02d-01', b.yil, b.ay) between ? and ? order by b.yil, b.ay, b.profil`).all(set.gecerlilik_baslangic, set.gecerlilik_bitis);
      db.exec('commit');
      mevzuatUzakDurumuYenile();
      res.json({
        ok: true, set: mevzuatSetiOzet(yeniSatir), devreDisiKodlar: devreDisiKodlar.filter((k) => k !== set.kod), etkilenenBordro,
        mesaj: `Yasal parametre seti uygulandı: ${set.ad}`,
      });
    } catch (e) { db.exec('rollback'); throw e; }
  } catch (e) { res.status(400).json({ hata: 'Yasal set uygulanamadı: ' + e.message }); }
});

if (GUNCELLEME_AKTIF && process.env.DMR_OTOMATIK_GUNCELLEME !== '0') {
  setTimeout(() => { guncellemeDenetle().catch(() => { }); }, 2000).unref?.();
  setInterval(() => { guncellemeDenetle().catch(() => { }); }, 6 * 60 * 60 * 1000).unref?.();
}

app.listen(PORT, HOST, () => console.log(`DMR-Personel  http://localhost:${PORT}\nVeri klasörü: ${DATA_YOLU}`))
  .on('error', (e) => { console.error(`Başlatılamadı: ${e.code || e.message} (port ${PORT} kullanılıyor olabilir)`); process.exit(1); });
