// Etkin tarihli yasal parametre setleri.
// Kullanıcının elle girdiği operasyonel ayarlar (mesai çarpanı, gün bazı vb.) korunur;
// resmî sabitler bu setlerden gelir ve bordro satırında hangi setin kullanıldığı saklanır.
import { ayarlar } from '../db/index.js';
import { eksikAyarlar, ayarHatalari } from './payroll.js';

// Yalnızca resmî/mevzuattan gelen anahtarlar. Şirket politikası ayarları burada yer almaz.
export const YASAL_PARAMETRE_ANAHTARLARI = [
  'asgari_ucret_brut_1', 'agi_tutari',
  'sgk_isci_oran', 'sgk_issizlik_oran', 'sgk_tavan_1', 'sgk_isveren_oran', 'isveren_issizlik_oran', 'sgk_indirim_oran',
  'vergi_dilimi_1', 'vergi_dilimi_oran_1', 'vergi_dilimi_2', 'vergi_dilimi_oran_2',
  'vergi_dilimi_3', 'vergi_dilimi_oran_3', 'vergi_dilimi_oran_4', 'vergi_dilimi_4', 'vergi_dilimi_oran_5',
  'damga_oran', 'bes_tavan_oran', 'kidem_tavan',
];

// Setlerde bulunması zorunlu anahtarlar (opsiyonel: agi_tutari, bes_tavan_oran, sgk_indirim_oran).
export const MEVZUAT_ZORUNLU_ANAHTARLARI = [
  'asgari_ucret_brut_1', 'sgk_tavan_1', 'sgk_isci_oran', 'sgk_issizlik_oran',
  'sgk_isveren_oran', 'isveren_issizlik_oran', 'damga_oran',
  'vergi_dilimi_1', 'vergi_dilimi_oran_1', 'vergi_dilimi_2', 'vergi_dilimi_oran_2',
  'vergi_dilimi_3', 'vergi_dilimi_oran_3', 'vergi_dilimi_oran_4', 'vergi_dilimi_4', 'vergi_dilimi_oran_5', 'kidem_tavan',
];

const YASAL_KUME = new Set(YASAL_PARAMETRE_ANAHTARLARI);
const SIFIR_OLABILIR = new Set(['agi_tutari', 'sgk_indirim_oran']);

// Bir parametre setindeki anahtarların kendi başına tutarlılığını denetler.
// Ayrıntılı etiket/aralık kontrolü için set temel ayarlarla birleştirilip ayarHatalari'na da verilir.
export function mevzuatParametreHatalari(parametreler) {
  const hatalar = [];
  if (!parametreler || typeof parametreler !== 'object' || Array.isArray(parametreler)) return ['Parametreler bir JSON nesnesi olmalıdır.'];
  for (const k of Object.keys(parametreler)) {
    if (!YASAL_KUME.has(k)) hatalar.push(`Bilinmeyen yasal parametre: ${k}`);
  }
  for (const k of MEVZUAT_ZORUNLU_ANAHTARLARI) {
    if (!(k in parametreler)) { hatalar.push(`Zorunlu parametre eksik: ${k}`); continue; }
    const v = parametreler[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) { hatalar.push(`${k} sonlu bir sayı olmalıdır.`); continue; }
    if (SIFIR_OLABILIR.has(k) ? v < 0 : !(v > 0)) hatalar.push(`${k} ${SIFIR_OLABILIR.has(k) ? 'negatif olamaz' : 'sıfırdan büyük olmalıdır'}.`);
  }
  for (const k of ['agi_tutari', 'bes_tavan_oran']) {
    if (k in parametreler) {
      const v = parametreler[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) hatalar.push(`${k} sonlu ve negatif olmayan bir sayı olmalıdır.`);
    }
  }
  const ust = ['vergi_dilimi_1', 'vergi_dilimi_2', 'vergi_dilimi_3', 'vergi_dilimi_4'].map((k) => parametreler[k]);
  if (ust.every((v) => typeof v === 'number' && Number.isFinite(v)) && !(ust[0] < ust[1] && ust[1] < ust[2] && ust[2] < ust[3])) {
    hatalar.push('Vergi dilimi üst sınırları artan sırada olmalıdır.');
  }
  const oran = ['vergi_dilimi_oran_1', 'vergi_dilimi_oran_2', 'vergi_dilimi_oran_3', 'vergi_dilimi_oran_4', 'vergi_dilimi_oran_5'].map((k) => parametreler[k]);
  if (oran.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    if (oran.some((o) => o <= 0 || o > 100)) hatalar.push('Vergi dilimi oranları 0 ile 100 arasında olmalıdır.');
    if (oran.some((o, i) => i > 0 && o < oran[i - 1])) hatalar.push('Vergi dilimi oranları azalan sırada olamaz.');
  }
  for (const k of ['sgk_isci_oran', 'sgk_issizlik_oran', 'sgk_isveren_oran', 'isveren_issizlik_oran', 'sgk_indirim_oran', 'damga_oran', 'bes_tavan_oran']) {
    if (typeof parametreler[k] === 'number' && Number.isFinite(parametreler[k]) && (parametreler[k] < 0 || parametreler[k] > 100)) hatalar.push(`${k} 0–100 arasında olmalıdır.`);
  }
  return [...new Set(hatalar)];
}

// Temel ayarların üzerine setin resmî değerlerini bindirir.
export function mevzuatAyarBirlestir(temelAyar, parametreler) {
  return { ...(temelAyar || {}), ...(parametreler || {}) };
}

function setParametreleri(set) {
  try { return JSON.parse(set.parametreler); } catch { return {}; }
}

// Verilen takvim tarihini (YYYY-MM-DD) kapsayan etkin set.
export function mevzuatSetiTarih(db, tarih) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tarih || ''))) return null;
  return db.prepare(`select * from mevzuat_setleri where aktif=1 and gecerlilik_baslangic<=? and gecerlilik_bitis>=?
    order by uygulama_tarihi desc, id desc limit 1`).get(tarih, tarih) || null;
}

// Dönemin ilk gününe göre etkin set (ör. Temmuz 2026 → 2026-07-01).
export function mevzuatSetiBul(db, yil, ay) {
  const y = Number(yil), a = Number(ay);
  if (!Number.isInteger(y) || !Number.isInteger(a) || a < 1 || a > 12) return null;
  return mevzuatSetiTarih(db, `${y}-${String(a).padStart(2, '0')}-01`);
}

// Dönem için hesaplamada kullanılacak birleşik ayarlar ve seçilen set.
export function etkinAyarlar(db, yil, ay) {
  const temel = ayarlar(db);
  const set = mevzuatSetiBul(db, yil, ay);
  if (!set) return { ayar: temel, set: null };
  return { ayar: mevzuatAyarBirlestir(temel, setParametreleri(set)), set };
}

// Kıdem/ihbar gibi tarih bazlı hesaplamalar için tarihe göre birleşik ayarlar.
export function etkinAyarlarTarih(db, tarih) {
  const temel = ayarlar(db);
  const set = mevzuatSetiTarih(db, tarih);
  if (!set) return { ayar: temel, set: null };
  return { ayar: mevzuatAyarBirlestir(temel, setParametreleri(set)), set };
}

// API/UI için set satırını parametreleri çözülmüş halde sadeleştirir.
export function mevzuatSetiOzet(set) {
  if (!set) return null;
  return {
    id: set.id, kod: set.kod, ad: set.ad, gecerlilik_baslangic: set.gecerlilik_baslangic,
    gecerlilik_bitis: set.gecerlilik_bitis, yayim_tarihi: set.yayim_tarihi,
    kaynak: set.kaynak, kaynak_url: set.kaynak_url, aciklama: set.aciklama,
    parametreler: setParametreleri(set), sha256: set.sha256, aktif: !!set.aktif,
    uygulayan_id: set.uygulayan_id, uygulama_tarihi: set.uygulama_tarihi,
  };
}

export function mevzuatHazirMi(db, yil, ay) {
  const { ayar } = etkinAyarlar(db, yil, ay);
  return eksikAyarlar(ayar).length === 0 && ayarHatalari(ayar).length === 0;
}
