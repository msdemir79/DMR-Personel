// Beş dilimli gelir vergisi tarifesi ve yasal parametre doğrulama testleri.
import { hesapla, gunOzeti, ayarHatalari } from '../lib/payroll.js';
import { mevzuatParametreHatalari } from '../lib/mevzuat.js';

let hata = 0;
const kontrol = (ad, kosul, ek = '') => { if (!kosul) hata++; console.log(`${kosul ? 'GEÇTİ' : 'KALDI'}  ${ad}${ek ? ' → ' + ek : ''}`); };

const AYAR5 = {
  gun_baz: '30', mazeret_ucretli: '1', fm_carpani: '1.5', fm2_carpani: '1.5', bayram_carpani: '1.5',
  asgari_ucret_brut_1: '33030', agi_tutari: '0', sgk_isci_oran: '14', sgk_issizlik_oran: '1', sgk_tavan_1: '297270',
  sgk_isveren_oran: '21.75', isveren_issizlik_oran: '2', sgk_indirim_oran: '2', damga_oran: '0.759',
  vergi_dilimi_1: '190000', vergi_dilimi_oran_1: '15', vergi_dilimi_2: '400000', vergi_dilimi_oran_2: '20',
  vergi_dilimi_3: '1500000', vergi_dilimi_oran_3: '27', vergi_dilimi_oran_4: '35', vergi_dilimi_4: '5300000', vergi_dilimi_oran_5: '40',
  bes_isci_oran: '10', bes_tavan_oran: '30', kidem_tavan: '73729.87', yillik_izin_gun: '14',
};
const AYAR4 = { ...AYAR5 };
delete AYAR4.vergi_dilimi_4; delete AYAR4.vergi_dilimi_oran_5;

kontrol('mevcut dört dilimli tarife hâlâ geçerli', ayarHatalari(AYAR4).length === 0, ayarHatalari(AYAR4).join(' '));
kontrol('beş dilimli 2026 tarifesi geçerli', ayarHatalari(AYAR5).length === 0, ayarHatalari(AYAR5).join(' '));
kontrol('beşinci dilim için dördüncü üst sınır eksikse hata', ayarHatalari({ ...AYAR5, vergi_dilimi_4: '' }).some((x) => /birlikte|4\. dilim/.test(x)));
kontrol('4. üst sınır girilip 5. oran boşsa hata', ayarHatalari({ ...AYAR5, vergi_dilimi_oran_5: '' }).length > 0);
kontrol('4. üst sınır 3. sınırın altında/ eşitse hata', ayarHatalari({ ...AYAR5, vergi_dilimi_4: '1500000' }).length > 0);
kontrol('5. oran önceki orandan düşükse hata', ayarHatalari({ ...AYAR5, vergi_dilimi_oran_5: '30' }).length > 0);

const ozet = gunOzeti(Array.from({ length: 30 }, () => ({ durum: 'C', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0 })));
const personel = { brut_maas: 6600000, gunluk_calisma_saati: 8, bes_var: 0, agi_dahil: 1 };
const hesaplaResmi = (ayar) => hesapla({ personel, ozet, ekOdeme: 0, kesinti: 0, avans: 0, ayar, profil: 'resmi' });
const s5 = hesaplaResmi(AYAR5), s4 = hesaplaResmi(AYAR4);
const sgkIsci = 297270 * 0.15;
const matrah = 6600000 - sgkIsci;
const tarife = (alt, ust, oran) => Math.max(0, Math.min(matrah, ust) - alt) * oran / 100;
const beklenenBrutVergi = tarife(0, 190000, 15) + tarife(190000, 400000, 20) + tarife(400000, 1500000, 27) + tarife(1500000, 5300000, 35) + tarife(5300000, Infinity, 40);
const beklenen = Math.max(0, beklenenBrutVergi - 33030 * 0.85 * 0.15);
kontrol('5.300.000 TL üstü matrah %40 dilimle hesaplanıyor', Math.abs(s5.gelir_vergisi - beklenen) < 0.03, `hesaplanan=${s5.gelir_vergisi} beklenen=${beklenen.toFixed(2)}`);
kontrol('beşinci dilim, eski dört dilimli sonuca göre daha yüksek vergi üretiyor', s5.gelir_vergisi > s4.gelir_vergisi, `${s5.gelir_vergisi} > ${s4.gelir_vergisi}`);
kontrol('fark yalnızca 5,3 milyon üstü %5 ek orana denk', Math.abs((s5.gelir_vergisi - s4.gelir_vergisi) - (matrah - 5300000) * 0.05) < 0.05, `${(s5.gelir_vergisi - s4.gelir_vergisi).toFixed(2)}`);

const param5 = Object.fromEntries(Object.entries(AYAR5).filter(([k]) => /^(asgari_ucret|sgk_|isveren_|vergi_dilimi|damga_oran|bes_tavan|kidem_tavan|agi_tutari)/.test(k)).map(([k, v]) => [k, Number(v)]));
delete param5.sgk_indirim_oran;
kontrol('beş dilimli yasal parametre seti geçerli (indirim puanı seçime bağlı, opsiyonel)', mevzuatParametreHatalari(param5).length === 0, mevzuatParametreHatalari(param5).join(' '));
kontrol('5. dilim oranı olmayan yasal set reddediliyor', mevzuatParametreHatalari({ ...param5, vergi_dilimi_oran_5: undefined }).length > 0);
kontrol('4. dilim sınırı 3. sınırdan küçük/eşitse yasal set reddediliyor', mevzuatParametreHatalari({ ...param5, vergi_dilimi_4: 1500000 }).length > 0);
kontrol('yasal sette bilinmeyen operasyonel ayar reddediliyor', mevzuatParametreHatalari({ ...param5, gun_baz: 30 }).some((x) => /Bilinmeyen/.test(x)));

console.log(hata ? `\n${hata} mevzuat testi başarısız` : '\nTüm mevzuat/vergi dilimi testleri başarılı');
process.exit(hata ? 1 : 0);
