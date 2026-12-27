import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// Ayarlar motorun okuduğu anahtarlardır; buradaki sıra ve gruplama ekranda bu şekliyle görünür.
// Motorun okumadığı bir anahtarı buraya eklemeyin — ekranda "boş bırakılan zorunlu alan" gibi görünür.
export const AYAR_GRUPLARI = [
  { ad: 'Genel', alanlar: [
    ['gun_baz', '30', 'Bordro gün bazı (aylık tutar / bu sayı)'],
    ['mazeret_ucretli', '1', 'Mazeret izni (D) ücretli sayılsın mı? (1 = Evet, 0 = Hayır)'],
  ] },
  { ad: 'Fazla Mesai Çarpanları', alanlar: [
    ['fm_carpani', '1.5', 'Fazla mesai çarpanı (FM1)'],
    ['fm2_carpani', '1.5', 'Fazla mesai çarpanı (FM2)'],
    ['bayram_carpani', '1.5', 'Bayram / genel tatil mesai çarpanı'],
  ] },
  { ad: 'Asgari Ücret ve AGI', alanlar: [
    ['asgari_ucret_brut_1', '', 'Brüt asgari ücret (aylık, TL)'],
    ['agi_tutari', '', 'AGI aylık tutarı (eski dönemler; kullanılmıyorsa boş/0)'],
  ] },
  { ad: 'SGK ve İşveren Payları', alanlar: [
    ['sgk_isci_oran', '14', 'SGK işçi primi (%)'],
    ['sgk_issizlik_oran', '1', 'İşsizlik sigortası işçi payı (%)'],
    ['sgk_tavan_1', '', 'SGK prime esas kazanç tavanı (TL)'],
    ['sgk_isveren_oran', '20.75', 'İşveren SGK payı (%)'],
    ['isveren_issizlik_oran', '2', 'İşveren işsizlik sigortası payı (%)'],
    ['sgk_indirim_oran', '5', 'İşveren SGK payı indirimi (puan)'],
  ] },
  { ad: 'Gelir Vergisi Dilimleri', alanlar: [
    ['vergi_dilimi_1', '', '1. dilim üst sınırı (TL)'],
    ['vergi_dilimi_oran_1', '', '1. dilim oranı (%)'],
    ['vergi_dilimi_2', '', '2. dilim üst sınırı (TL)'],
    ['vergi_dilimi_oran_2', '', '2. dilim oranı (%)'],
    ['vergi_dilimi_3', '', '3. dilim üst sınırı (TL)'],
    ['vergi_dilimi_oran_3', '', '3. dilim oranı (%)'],
    ['vergi_dilimi_oran_4', '', '4. dilim oranı (%)'],
    ['vergi_dilimi_4', '', '4. dilim üst sınırı (TL) — beş dilimli tarife için'],
    ['vergi_dilimi_oran_5', '', '5. dilim oranı (%) — son dilim sınırsızdır'],
  ] },
  { ad: 'Damga Vergisi ve BES', alanlar: [
    ['damga_oran', '0.759', 'Damga vergisi oranı (%)'],
    ['bes_isci_oran', '10', 'BES çalışan katkı payı (%)'],
    ['bes_tavan_oran', '30', 'BES tavanı (asgari ücretin %)'],
  ] },
  { ad: 'Kıdem / İhbar ve İzin', alanlar: [
    ['kidem_tavan', '', 'Kıdem tazminatı tavanı (TL)'],
    ['yillik_izin_gun', '14', 'Yıllık izin hakkı (gün / yıl)'],
  ] },
];

export const AYAR_SIRASI = AYAR_GRUPLARI.flatMap((g) => g.alanlar.map(([anahtar]) => ({ anahtar, grup: g.ad })));
const AYAR_VARSAYILANLARI = AYAR_GRUPLARI.flatMap((g) => g.alanlar);
export const AYAR_ETIKETLERI = Object.fromEntries(AYAR_VARSAYILANLARI.map(([anahtar, , etiket]) => [anahtar, etiket]));

// Var olan veritabanlarına sonradan eklenen bordro kolonları. Şema CREATE TABLE IF NOT EXISTS
// çalıştırıldığı için eski tablolar kendiliğinden değişmez; bu liste ALTER TABLE ile tamamlar.
const EK_KOLONLAR = {
  bordro: {
    gv_matrahi: 'REAL DEFAULT 0',
    asgari_gv_matrahi: 'REAL DEFAULT 0',
    gelir_vergisi_istisnasi: 'REAL DEFAULT 0',
    damga_vergisi_istisnasi: 'REAL DEFAULT 0',
    isveren_sgk: 'REAL DEFAULT 0',
    isveren_issizlik: 'REAL DEFAULT 0',
    isveren_maliyet: 'REAL DEFAULT 0',
    mevzuat_kodu: "TEXT DEFAULT ''",
  },
  izin: {
    durum: "TEXT DEFAULT 'onaylandi'",
    olusturan_id: 'INTEGER',
    olusturma_tarihi: "TEXT DEFAULT ''",
    onaylayan_id: 'INTEGER',
    onay_tarihi: "TEXT DEFAULT ''",
  },
};

function migrate(db) {
  const eklenen = {};
  for (const [tablo, kolonlarTanimi] of Object.entries(EK_KOLONLAR)) {
    const kolonlar = new Set(db.prepare(`PRAGMA table_info(${tablo})`).all().map((r) => r.name));
    eklenen[tablo] = false;
    for (const [ad, tanim] of Object.entries(kolonlarTanimi)) {
      if (kolonlar.has(ad)) continue;
      db.exec(`ALTER TABLE ${tablo} ADD COLUMN ${ad} ${tanim}`);
      eklenen[tablo] = true;
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS ix_izin_personel ON izin(personel_id, durum, baslangic)');
  // Eski sürümde hesaplanmış resmî satırlarda gelir vergisi matrahı, tutulan SGK matrahından türetilebilir.
  if (eklenen.bordro) {
    db.exec(`UPDATE bordro SET gv_matrahi = max(0, brut_sgk_matrahi - sgk_isci - issizlik)
      WHERE profil = 'resmi' AND ifnull(gv_matrahi, 0) = 0 AND brut_sgk_matrahi > 0`);
  }
  // Bu sürümden önce eklenen izinler onaylanmış kabul edilir.
  db.exec("UPDATE izin SET durum='onaylandi' WHERE durum IS NULL OR trim(durum)=''");
  // Ücret geçmişi boş olan mevcut personel için başlangıç kaydı üret.
  const gecmisiOlmayan = db.prepare(`SELECT p.id, p.net_maas, p.brut_maas, p.giris_tarihi FROM personel p
    WHERE (coalesce(p.net_maas, 0) <> 0 OR coalesce(p.brut_maas, 0) <> 0)
      AND NOT EXISTS (SELECT 1 FROM ucret_gecmisi u WHERE u.personel_id = p.id)`).all();
  if (gecmisiOlmayan.length) {
    const ins = db.prepare(`INSERT INTO ucret_gecmisi (personel_id, gecerlilik_tarihi, net_maas, brut_maas, kaynak, aciklama, olusturma_tarihi)
      VALUES (?,?,?,?,?,?,?)`);
    const simdi = new Date().toISOString();
    for (const p of gecmisiOlmayan) ins.run(p.id, p.giris_tarihi || simdi.slice(0, 10), p.net_maas || 0, p.brut_maas || 0, 'Başlangıç kaydı', 'Mevcut ücret bilgisi', simdi);
  }
  db.exec('PRAGMA user_version = 4');
}

export function openDb(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'dmr.db'));
  db.exec(fs.readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8'));
  migrate(db);

  const [, , hash, salt] = (() => {
    const s = crypto.randomBytes(16).toString('hex');
    return [null, s, crypto.scryptSync('admin', s, 32).toString('hex'), s];
  })();
  const userCount = db.prepare('select count(*) c from kullanici').get().c;
  if (userCount === 0) {
    db.prepare('insert into kullanici (kullanici_adi, sifre_hash, ad_soyad, yetki) values (?,?,?,?)')
      .run('admin', `${salt}$${hash}`, 'Yönetici', 'admin');
    db.prepare('insert into firma (adi) values (?)').run('Firma');
    db.prepare('insert into sube (firma_id, adi) values (1, ?)').run('Merkez');
  }
  const ins = db.prepare('insert into ayar (anahtar, deger, etiket) values (?,?,?)');
  const upEtiket = db.prepare('update ayar set etiket=? where anahtar=?');
  const have = new Set(db.prepare('select anahtar from ayar').all().map((r) => r.anahtar));
  for (const [k, v, label] of AYAR_VARSAYILANLARI) {
    if (have.has(k)) upEtiket.run(label, k); else ins.run(k, v, label);
  }

  return db;
}

export function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  return { stored: `${s}$${crypto.scryptSync(password, s, 32).toString('hex')}`, salt: s };
}

export function verifyPassword(password, stored) {
  const [salt] = String(stored).split('$');
  if (!salt) return false;
  const a = Buffer.from(String(stored).split('$')[1], 'hex');
  const b = crypto.scryptSync(password, salt, 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function ayarlar(db) {
  const out = {};
  for (const r of db.prepare('select anahtar, deger from ayar').all()) out[r.anahtar] = r.deger;
  return out;
}
