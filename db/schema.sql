PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS firma (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  adi TEXT NOT NULL,
  adres TEXT DEFAULT '',
  vergi_no TEXT DEFAULT '',
  vergi_dairesi TEXT DEFAULT '',
  telefon TEXT DEFAULT '',
  sgk_sicil_no TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS sube (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  firma_id INTEGER REFERENCES firma(id),
  adi TEXT NOT NULL,
  telefon TEXT DEFAULT '',
  sgk_sicil_no TEXT DEFAULT '',
  aktif INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS kullanici (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kullanici_adi TEXT UNIQUE NOT NULL,
  sifre_hash TEXT NOT NULL,
  ad_soyad TEXT DEFAULT '',
  yetki TEXT DEFAULT 'kullanici'
);

CREATE TABLE IF NOT EXISTS ayar (
  anahtar TEXT PRIMARY KEY,
  deger TEXT DEFAULT '',
  etiket TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS departman (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sube_id INTEGER REFERENCES sube(id),
  kod TEXT DEFAULT '',
  adi TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meslek (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kod TEXT DEFAULT '',
  adi TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS personel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sube_id INTEGER REFERENCES sube(id),
  departman_id INTEGER REFERENCES departman(id),
  meslek_id INTEGER REFERENCES meslek(id),
  sicil TEXT DEFAULT '',
  tc_no TEXT DEFAULT '',
  ad_soyad TEXT NOT NULL,
  cinsiyet TEXT DEFAULT 'E',
  dogum_tarihi TEXT DEFAULT '',
  medeni_durum TEXT DEFAULT '',
  cocuk_sayisi INTEGER DEFAULT 0,
  engelli_durumu INTEGER DEFAULT 0,
  emekli INTEGER DEFAULT 0,
  giris_tarihi TEXT DEFAULT '',
  cikis_tarihi TEXT DEFAULT '',
  telefon TEXT DEFAULT '',
  adres TEXT DEFAULT '',
  banka_adi TEXT DEFAULT '',
  iban TEXT DEFAULT '',
  net_maas REAL DEFAULT 0,
  brut_maas REAL DEFAULT 0,
  gunluk_calisma_saati REAL DEFAULT 8,
  haftalik_calisma_saati REAL DEFAULT 45,
  asgari_ucretli INTEGER DEFAULT 0,
  bes_var INTEGER DEFAULT 0,
  agi_dahil INTEGER DEFAULT 1,
  not_text TEXT DEFAULT '',
  durum TEXT DEFAULT 'calisan'
);
CREATE INDEX IF NOT EXISTS ix_personel_sube ON personel(sube_id, durum);

CREATE TABLE IF NOT EXISTS puantaj_gun (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  yil INTEGER NOT NULL,
  ay INTEGER NOT NULL,
  gun INTEGER NOT NULL,
  durum TEXT,
  eksik_saat REAL DEFAULT 0,
  fm1_saat REAL DEFAULT 0,
  fm2_saat REAL DEFAULT 0,
  bayram_saat REAL DEFAULT 0,
  aciklama TEXT DEFAULT '',
  UNIQUE(personel_id, yil, ay, gun)
);

CREATE TABLE IF NOT EXISTS izin (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  tur TEXT NOT NULL,
  baslangic TEXT NOT NULL,
  bitis TEXT NOT NULL,
  ucretli INTEGER DEFAULT 1,
  gun_sayisi REAL DEFAULT 0,
  aciklama TEXT DEFAULT '',
  durum TEXT DEFAULT 'onaylandi',
  olusturan_id INTEGER,
  olusturma_tarihi TEXT DEFAULT '',
  onaylayan_id INTEGER,
  onay_tarihi TEXT DEFAULT ''
);
-- Yıllık izin hakkına yıl bazında eklenen devir / ek günler.
CREATE TABLE IF NOT EXISTS izin_hak (
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  yil INTEGER NOT NULL,
  devir_gun REAL DEFAULT 0,
  ek_gun REAL DEFAULT 0,
  aciklama TEXT DEFAULT '',
  PRIMARY KEY(personel_id, yil)
);

-- Personel kartındaki ücret değişikliklerinin geçmişi.
CREATE TABLE IF NOT EXISTS ucret_gecmisi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  gecerlilik_tarihi TEXT DEFAULT '',
  net_maas REAL DEFAULT 0,
  brut_maas REAL DEFAULT 0,
  kaynak TEXT DEFAULT '',
  aciklama TEXT DEFAULT '',
  olusturma_tarihi TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_ucret_personel ON ucret_gecmisi(personel_id, gecerlilik_tarihi);

CREATE TABLE IF NOT EXISTS ek_odeme (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  yil INTEGER NOT NULL,
  ay INTEGER NOT NULL,
  ad TEXT NOT NULL,
  tutar REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS kesinti (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  yil INTEGER NOT NULL,
  ay INTEGER NOT NULL,
  ad TEXT NOT NULL,
  tutar REAL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS avans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  yil INTEGER NOT NULL,
  ay INTEGER NOT NULL,
  tutar REAL DEFAULT 0,
  tarih TEXT DEFAULT '',
  aciklama TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS bordro (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  personel_id INTEGER NOT NULL REFERENCES personel(id) ON DELETE CASCADE,
  yil INTEGER NOT NULL,
  ay INTEGER NOT NULL,
  profil TEXT NOT NULL DEFAULT 'net',
  baz_tutar REAL DEFAULT 0,
  calisilan_gun REAL DEFAULT 0,
  puantaj_gunu REAL DEFAULT 0,
  eksik_gun REAL DEFAULT 0,
  eksik_saat REAL DEFAULT 0,
  fm1_saat REAL DEFAULT 0,
  fm2_saat REAL DEFAULT 0,
  bayram_saat REAL DEFAULT 0,
  gunluk_tutar REAL DEFAULT 0,
  saatlik_tutar REAL DEFAULT 0,
  eksik_gun_tutari REAL DEFAULT 0,
  eksik_saat_tutari REAL DEFAULT 0,
  mesai_tutari REAL DEFAULT 0,
  hakedis REAL DEFAULT 0,
  ek_odeme_toplam REAL DEFAULT 0,
  kesinti_toplam REAL DEFAULT 0,
  avans_toplam REAL DEFAULT 0,
  sgk_isci REAL DEFAULT 0,
  issizlik REAL DEFAULT 0,
  gelir_vergisi REAL DEFAULT 0,
  damga_vergisi REAL DEFAULT 0,
  bes_tutari REAL DEFAULT 0,
  agi_tutari REAL DEFAULT 0,
  net_odenecek REAL DEFAULT 0,
  elden_odenecek REAL DEFAULT 0,
  banka_odenecek REAL DEFAULT 0,
  brut_sgk_matrahi REAL DEFAULT 0,
  prim_gun REAL DEFAULT 0,
  gv_matrahi REAL DEFAULT 0,
  asgari_gv_matrahi REAL DEFAULT 0,
  gelir_vergisi_istisnasi REAL DEFAULT 0,
  damga_vergisi_istisnasi REAL DEFAULT 0,
  isveren_sgk REAL DEFAULT 0,
  isveren_issizlik REAL DEFAULT 0,
  isveren_maliyet REAL DEFAULT 0,
  kilitli INTEGER DEFAULT 0,
  hesap_tarihi TEXT DEFAULT '',
  mevzuat_kodu TEXT DEFAULT '',
  UNIQUE(personel_id, yil, ay, profil)
);
CREATE INDEX IF NOT EXISTS ix_bordro_donem ON bordro(yil, ay, profil);

-- GitHub'dan alınan, etkin tarih aralığı olan yasal parametre setleri.
CREATE TABLE IF NOT EXISTS mevzuat_setleri (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kod TEXT NOT NULL UNIQUE,
  ad TEXT NOT NULL,
  gecerlilik_baslangic TEXT NOT NULL,
  gecerlilik_bitis TEXT NOT NULL,
  yayim_tarihi TEXT DEFAULT '',
  kaynak TEXT DEFAULT '',
  kaynak_url TEXT DEFAULT '',
  aciklama TEXT DEFAULT '',
  parametreler TEXT NOT NULL,
  sha256 TEXT DEFAULT '',
  uzak_url TEXT DEFAULT '',
  aktif INTEGER DEFAULT 1,
  uygulayan_id INTEGER,
  uygulama_tarihi TEXT DEFAULT '',
  olusturma_tarihi TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS ix_mevzuat_donem ON mevzuat_setleri(aktif, gecerlilik_baslangic, gecerlilik_bitis);

PRAGMA user_version = 4;
