import { hesapla, gunOzeti, kidemIhbar, hizmetSuresi, ihbarHaftasi, eksikAyarlar, ayarHatalari } from '../lib/payroll.js';

const AYAR = { gun_baz: '30', fm_carpani: '1.5', fm2_carpani: '1.5', bayram_carpani: '1.5' };
const P = { net_maas: 10000, brut_maas: 0, gunluk_calisma_saati: 8 };

const gun = (durum, x = {}) => ({ durum, eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0, ...x });
const tamAy = (n = 26) => Array.from({ length: n }, () => gun('C'));

const senaryolar = [
  ['Tam ay (26 gün çalıştı)', tamAy(), {}, 10000],
  ['2 gün ücretsiz izin', [...tamAy(24), gun('U'), gun('U')], {}, 10000 - 2 * (10000 / 30)],
  ['16 saat eksik (2 tam gün)', [...tamAy(24), gun('C', { eksik_saat: 8 }), gun('C', { eksik_saat: 8 })], {}, 10000 - 16 * (10000 / 30 / 8)],
  ['FM1 10 saat + FM2 8 saat', [...tamAy(), gun('C', { fm1_saat: 10 }), gun('C', { fm2_saat: 8 })], {}, 10000 + 18 * (10000 / 30 / 8) * 1.5],
  ['1 gün eksik + 5 saat eksik + 6 saat FM2', [...tamAy(25), gun('U'), gun('C', { eksik_saat: 5, fm2_saat: 6 })], {}, 10000 - 10000 / 30 - 5 * (10000 / 30 / 8) + 6 * (10000 / 30 / 8) * 1.5],
  ['Tam ay + 200 avans', tamAy(), { avans: 200 }, 9800],
  ['Tam ay + 500 ek ödeme, 300 kesinti', tamAy(), { ekOdeme: 500, kesinti: 300 }, 10200],
];

// Mazeret izni (D) ayarı: 1 = ücretli (düşülmez), 0 = eksik gün sayılır
const dSenaryo = (ayarDegeri, beklenen) => {
  const satirlar = [...tamAy(25), gun('D')];
  const s = hesapla({ personel: P, ozet: gunOzeti(satirlar), ekOdeme: 0, kesinti: 0, avans: 0, ayar: { ...AYAR, mazeret_ucretli: ayarDegeri }, profil: 'net' });
  const ok = Math.abs(s.elden_odenecek - beklenen) < 0.005;
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${`1 gün mazeret izni (mazeret_ucretli=${ayarDegeri})`.padEnd(40)} elden=${s.elden_odenecek.toFixed(2).padStart(11)}  beklenen=${beklenen.toFixed(2).padStart(11)}`);
  return ok ? 0 : 1;
};

let yanlis = 0;
for (const [ad, satirlar, ekstra, beklenen] of senaryolar) {
  const s = hesapla({ personel: P, ozet: gunOzeti(satirlar), ekOdeme: ekstra.ekOdeme || 0, kesinti: ekstra.kesinti || 0, avans: ekstra.avans || 0, ayar: AYAR, profil: 'net' });
  const ok = Math.abs(s.elden_odenecek - beklenen) < 0.005;
  if (!ok) yanlis++;
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${ad.padEnd(40)} elden=${s.elden_odenecek.toFixed(2).padStart(11)}  beklenen=${beklenen.toFixed(2).padStart(11)}  hakediş=${s.hakedis.toFixed(2)}  gunluk=${s.gunluk_tutar}  saatlik=${s.saatlik_tutar}`);
}
yanlis += dSenaryo('1', 10000);
yanlis += dSenaryo('0', 10000 - 10000 / 30);
yanlis += dSenaryo(undefined, 10000); // ayar yoksa varsayılan: ücretli
console.log(`--- kıdem / ihbar ---`);
const kAyar = { gun_baz: '30', kidem_tavan: '15000' };
const kidemSenaryolari = [
  ['11 ay / 335 gün (1 yıl altında → kıdem yok)', { giris_tarihi: '2025-05-15', brut_maas: 20000 }, '2026-04-15', { ay: 11, gun: 335, hakKazanmis: false, kidem: 0, ihbarHafta: 4 }],
  ['364 gün (eşik altı → hâlâ hak etmemiş)', { giris_tarihi: '2025-04-16', brut_maas: 20000 }, '2026-04-15', { ay: 11, gun: 364, hakKazanmis: false, kidem: 0, ihbarHafta: 4 }],
  ['12 ay 1 gün / 366 gün (eşik aşılır → kıdem var)', { giris_tarihi: '2025-04-14', brut_maas: 20000 }, '2026-04-15', { ay: 12, gun: 366, hakKazanmis: true, kidem: 15000, ihbarHafta: 4 }],
  ['30 ay hizmet (kıdem var, tavan 15.000)', { giris_tarihi: '2023-01-15', brut_maas: 20000 }, '2025-07-15', { ay: 30, hakKazanmis: true, kidem: 15000 * 30 / 12, ihbarHafta: 6 }],
  ['50 ay (tavan × hizmet yılı)', { giris_tarihi: '2021-01-15', brut_maas: 20000 }, '2025-03-15', { ay: 50, hakKazanmis: true, kidem: 15000 * 50 / 12, ihbarHafta: 8 }],
  ['brüt tavanın üstünde → giydirilmiş tavana eşitlenir', { giris_tarihi: '2015-01-15', brut_maas: 40000 }, '2025-01-15', { ay: 120, hakKazanmis: true, kidem: 15000 * 10, ihbarHafta: 8 }],
  ['tavan tanımsız → brütle devam', { giris_tarihi: '2015-01-15', brut_maas: 40000 }, '2025-01-15', { ay: 120, hakKazanmis: true, kidem: 400000, ihbarHafta: 8, tavan: 0 }],
  ['çalışma brüt 0, net dolu → neti kullanır', { giris_tarihi: '2020-01-15', brut_maas: 0, net_maas: 10000 }, '2026-01-15', { ay: 72, hakKazanmis: true, kidem: 10000 * 6, ihbarHafta: 8 }],
];
for (const [ad, personel, referans, bek] of kidemSenaryolari) {
  const ayar = bek.tavan === 0 ? { gun_baz: '30', kidem_tavan: '' } : kAyar;
  const s = kidemIhbar({ personel: { net_maas: 0, brut_maas: 0, ...personel }, ayar, referansTarihi: referans });
  const baz = personel.brut_maas || personel.net_maas; // ihbar giydirilmiş değil, günlük brüt üzerinden yürür
  const ihbarBeklenen = Math.round((baz / 30 * 7 * bek.ihbarHafta) * 100) / 100;
  const ok = s.ay === bek.ay && s.hakKazanmis === bek.hakKazanmis && (bek.gun === undefined || s.gun === bek.gun)
    && Math.abs(s.kidem_tazminati - bek.kidem) < 0.01
    && s.ihbar_hafta === bek.ihbarHafta && Math.abs(s.ihbar_tazminati - ihbarBeklenen) < 0.01;
  if (!ok) yanlis++;
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${ad.padEnd(48)} ay=${s.ay} gün=${s.gun} hak=${s.hakKazanmis} giydirilmiş=${s.giydirilmis_brut} kıdem=${s.kidem_tazminati} ihbar=${s.ihbar_hafta}h/${s.ihbar_tazminati}`);
}
yanlis += hizmetSuresi('', '2026-01-01').ay === 0 && ihbarHaftasi(0) === 2 ? 0 : 1;
yanlis += hizmetSuresi('2026-05-01', '2026-01-01').hakKazanmis === false ? 0 : 1; // gelecekteki giriş → 0

// ---------------- Resmî bordro ----------------
const RESMI_AYAR = {
  gun_baz: '30', mazeret_ucretli: '1', fm_carpani: '1.5', fm2_carpani: '1.5', bayram_carpani: '1.5',
  sgk_isci_oran: '14', sgk_issizlik_oran: '1', sgk_tavan_1: '100000', sgk_isveren_oran: '20.75',
  isveren_issizlik_oran: '2', sgk_indirim_oran: '5', asgari_ucret_brut_1: '30000', damga_oran: '0.759',
  agi_tutari: '0', bes_isci_oran: '10', bes_tavan_oran: '30',
  vergi_dilimi_1: '150000', vergi_dilimi_oran_1: '15', vergi_dilimi_2: '300000', vergi_dilimi_oran_2: '20',
  vergi_dilimi_3: '600000', vergi_dilimi_oran_3: '27', vergi_dilimi_oran_4: '35',
};
const ROZET = gunOzeti(tamAy(30));
console.log('\n--- resmî bordro ---');
const R = (brut, ek = {}) => ({ brut_maas: brut, net_maas: 0, gunluk_calisma_saati: 8, agi_dahil: 0, ...ek });
const resmiSenaryolari = [
  { ad: 'Asgari ücretli: gelir vergisi ve damga istisnası tam', personel: R(30000), ayar: RESMI_AYAR,
    bek: { sgk_isci: 4200, issizlik: 300, brut_sgk_matrahi: 30000, gv_matrahi: 25500, gelir_vergisi_istisnasi: 3825, gelir_vergisi: 0, damga_vergisi: 0, damga_vergisi_istisnasi: 227.7, net_odenecek: 25500, isveren_maliyet: 35325 } },
  { ad: '200.000 TL brüt: SGK tavanı yalnız primleri sınırlar, GV matrahı 185.000', personel: R(200000), ayar: RESMI_AYAR,
    bek: { brut_sgk_matrahi: 100000, sgk_isci: 14000, issizlik: 1000, gv_matrahi: 185000, gelir_vergisi_istisnasi: 3825, gelir_vergisi: 25675, damga_vergisi: 1290.3, net_odenecek: 158034.7, isveren_maliyet: 217750 } },
  { ad: 'Kümülatif matrah üst dilimde: istisna asgari ücretin vergisiyle sınırlı', personel: R(200000), ayar: RESMI_AYAR, kumOnceki: 600000, kumAsgariOnceki: 229500,
    bek: { gv_matrahi: 185000, gelir_vergisi_istisnasi: 5100, gelir_vergisi: 59650, net_odenecek: 124059.7 } },
  { ad: '4. dilim sınırsız: 700.000 TL brüt gelirin üst dilimi de vergilendirilir', personel: R(700000), ayar: RESMI_AYAR,
    bek: { gv_matrahi: 685000, gelir_vergisi_istisnasi: 3825, gelir_vergisi: 159425, damga_vergisi: 5085.3, net_odenecek: 520489.7 } },
  { ad: 'BES var: aylık katkı 3.000 TL netten düşülür', personel: R(30000, { bes_var: 1 }), ayar: RESMI_AYAR,
    bek: { bes_tutari: 3000, net_odenecek: 22500 } },
  { ad: 'AGI dahil: 500 TL vergiden düşer', personel: R(40000, { agi_dahil: 1 }), ayar: { ...RESMI_AYAR, agi_tutari: '500' },
    bek: { gelir_vergisi: 775, agi_tutari: 500, net_odenecek: 33149.1 } },
  { ad: 'AGI dahil değil: bayrak 0 ise AGI uygulanmaz', personel: R(40000), ayar: { ...RESMI_AYAR, agi_tutari: '500' },
    bek: { gelir_vergisi: 1275, agi_tutari: 0, net_odenecek: 32649.1 } },
];
for (const c of resmiSenaryolari) {
  const s = hesapla({
    personel: c.personel, ozet: ROZET, ekOdeme: 0, kesinti: 0, avans: 0, ayar: c.ayar, profil: 'resmi',
    kumuletifOnceki: c.kumOnceki || 0, kumuletifAsgariOnceki: c.kumAsgariOnceki || 0,
  });
  const uyumsuz = Object.entries(c.bek).filter(([k, v]) => Math.abs(s[k] - v) > 0.01);
  if (uyumsuz.length) yanlis++;
  console.log(`${uyumsuz.length ? 'KALDI' : 'GEÇTİ'}  ${c.ad}` + (uyumsuz.length ? ` → ${uyumsuz.map(([k, v]) => `${k}: ${s[k]} (beklenen ${v})`).join(', ')}` : ''));
}
const ayarKontrolleri = [
  ['tam resmî ayar seti eksiksiz', eksikAyarlar(RESMI_AYAR).length === 0],
  ['eksik ayarlar tespit ediliyor', eksikAyarlar({}).length >= 10],
  ['geçerli ayar setinde mantık hatası yok', ayarHatalari(RESMI_AYAR).length === 0],
  ['sırasız vergi dilimleri reddediliyor', ayarHatalari({ ...RESMI_AYAR, vergi_dilimi_1: '400000' }).length > 0],
];
for (const [ad, ok] of ayarKontrolleri) {
  if (!ok) yanlis++;
  console.log(`${ok ? 'GEÇTİ' : 'KALDI'}  ${ad}`);
}
console.log(yanlis ? `\n${yanlis} senaryo başarısız` : '\nTüm senaryolar başarılı');
process.exit(yanlis ? 1 : 0);
