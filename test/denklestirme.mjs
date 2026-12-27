// Beklenen bordro değerleriyle motor çıktısını alan alan karşılaştırır.
// Kullanım: node test/denklestirme.mjs [test/denklestirme-ornek.json]
import { readFileSync } from 'node:fs';
import { hesapla, gunOzeti, eksikAyarlar } from '../lib/payroll.js';

const yol = process.argv[2] || new URL('./denklestirme-ornek.json', import.meta.url).pathname.slice(1);
const dosya = JSON.parse(readFileSync(yol, 'utf8'));
const vakalar = Array.isArray(dosya) ? dosya : [dosya];
const TOLERANS = 0.005;
const ALANLAR = [
  ['baz_tutar', 'Baz (net/brüt)'], ['calisilan_gun', 'Çalışılan gün'], ['puantaj_gunu', 'Puantaj günü'],
  ['gunluk_tutar', 'Günlük tutar'], ['saatlik_tutar', 'Saatlik tutar'],
  ['eksik_gun', 'Eksik gün (sayı)'], ['eksik_gun_tutari', 'Eksik gün tutarı'],
  ['eksik_saat', 'Eksik saat (sayı)'], ['eksik_saat_tutari', 'Eksik saat tutarı'],
  ['fm1_saat', 'FM1 saat'], ['fm2_saat', 'FM2 saat'], ['bayram_saat', 'Bayram saat'], ['mesai_tutari', 'Mesai tutarı'],
  ['hakedis', 'Aylık hakediş'], ['ek_odeme_toplam', 'Ek ödemeler'], ['kesinti_toplam', 'Kesintiler'], ['avans_toplam', 'Avans'],
  ['brut_sgk_matrahi', 'SGK matrahı'], ['prim_gun', 'Prim gün'], ['sgk_isci', 'SGK işçi primi'], ['issizlik', 'İşsizlik primi'],
  ['gelir_vergisi', 'Gelir vergisi'], ['damga_vergisi', 'Damga vergisi'], ['bes_tutari', 'BES'], ['agi_tutari', 'AGİ'],
  ['net_odenecek', 'Net ödenen'], ['banka_odenecek', 'Banka ödemesi'], ['elden_odenecek', 'Elden ödeme'],
  ['gv_matrahi', 'Gelir vergisi matrahı'], ['gelir_vergisi_istisnasi', 'GV istisnası'],
  ['damga_vergisi_istisnasi', 'Damga istisnası'], ['isveren_maliyet', 'İşveren maliyeti'],
];
const para = (n) => (Number(n) || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const say = (n) => (Number(n) || 0).toLocaleString('tr-TR', { maximumFractionDigits: 2 });
const ADADLAR = new Set(['calisilan_gun', 'puantaj_gunu', 'eksik_gun', 'eksik_saat', 'fm1_saat', 'fm2_saat', 'bayram_saat', 'prim_gun']);
let toplamHata = 0, vakaSayisi = 0;

for (const vaka of vakalar) {
  vakaSayisi++;
  const p = vaka.personel || {};
  let ozet;
  if (vaka.puantaj_ozet) {
    ozet = { calisilan: 0, haftaTatili: 0, bayram: 0, yillik: 0, rapor: 0, ucretsiz: 0, devamsiz: 0, mazeret: 0, eksikSaat: 0, fm1: 0, fm2: 0, bayramSaat: 0, ...vaka.puantaj_ozet };
    if (ozet.puantajGunu === undefined) ozet.puantajGunu = ozet.calisilan + ozet.yillik + ozet.rapor + ozet.bayram + ozet.mazeret;
    if (ozet.eksikGun === undefined) ozet.eksikGun = ozet.ucretsiz + ozet.devamsiz;
  } else {
    ozet = gunOzeti((vaka.puantaj || []).map((g) => ({ durum: typeof g === 'string' ? g : g.durum, eksik_saat: g?.eksik_saat || 0, fm1_saat: g?.fm1_saat || 0, fm2_saat: g?.fm2_saat || 0, bayram_saat: g?.bayram_saat || 0 })));
  }
  const sonuc = hesapla({
    personel: p, ozet, ayar: vaka.ayar || {}, profil: vaka.profil || 'net',
    ekOdeme: Number(vaka.ek_odeme) || 0, kesinti: Number(vaka.kesinti) || 0, avans: Number(vaka.avans) || 0,
    kumuletifOnceki: Number(vaka.kumuletif_onceki) || 0,
    kumuletifAsgariOnceki: Number(vaka.kumuletif_asgari_onceki) || 0,
  });
  const beklenen = vaka.beklenen || {};
  console.log(`\n=== ${vaka.ad || 'Vaka ' + vakaSayisi} · ${(vaka.donem?.ay) || '?'}/${(vaka.donem?.yil) || '?'} · profil: ${vaka.profil || 'net'} ===`);
  console.log(`  Motor: çalışılan ${say(sonuc.calisilan_gun)} / puantaj ${say(sonuc.puantaj_gunu)} gün, düşülen ${say(sonuc.eksik_gun)} gün + ${say(sonuc.eksik_saat)} saat, mesai FM1 ${say(sonuc.fm1_saat)} + FM2 ${say(sonuc.fm2_saat)} + bayram ${say(sonuc.bayram_saat)} saat = ${para(sonuc.mesai_tutari)} TL (günlük ${para(sonuc.gunluk_tutar)}, saatlik ${para(sonuc.saatlik_tutar)}).`);
  if ((vaka.profil || 'net') === 'resmi') {
    const eksik = eksikAyarlar(vaka.ayar || {});
    if (eksik.length) console.log(`  UYARI: resmî hesap için eksik ayar: ${eksik.join(', ')}`);
  }
  const satirlar = ALANLAR.filter(([k]) => beklenen[k] !== undefined && beklenen[k] !== null);
  if (!satirlar.length) console.log('  Karşılaştırılacak alan girilmemiş — vaka.beklenen içine bordro değerlerini yazın.');
  let hata = 0;
  for (const [k, etiket] of satirlar) {
    const s = Number(beklenen[k]) || 0, m = Number(sonuc[k]) || 0, fark = m - s;
    const ok = Math.abs(fark) <= TOLERANS;
    const y = ADADLAR.has(k) ? say : para;
    if (!ok) hata++;
    console.log(`  ${ok ? '✓' : '✗'} ${etiket.padEnd(21)} Beklenen ${y(s).padStart(13)} | Motor ${y(m).padStart(13)} | Fark ${y(fark).padStart(12)}`);
  }
  for (const k of Object.keys(beklenen)) if (!ALANLAR.some(([a]) => a === k)) console.log(`  ? tanınmayan beklenen alan: ${k} — ALANLAR listesine ekleyin.`);
  console.log(hata ? `  ${hata} alan uyuşmuyor.` : '  Girilen tüm alanlar uyuşuyor.');
  toplamHata += hata;
}
console.log(`\n${vakaSayisi} vaka · ${toplamHata} uyuşmayan alan`);
process.exit(toplamHata ? 1 : 0);
