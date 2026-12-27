const R = (x) => Math.round((Number(x) || 0) * 100) / 100;

export const KIDEM_EN_AZ_GUN = 365;

// İki bordro türü: resmî (brüt üzerinden vergili) ve gayrı resmî (anlaşılan net, vergisiz).
// Veritabanındaki profil kodları geriye dönük uyumluluk için 'resmi' ve 'net' olarak kalır.
export const PROFILLER = [
  { kod: 'resmi', ad: 'Resmî Bordro', kisa: 'Resmî', aciklama: 'Brüt maaş üzerinden SGK, işsizlik, gelir vergisi, damga vergisi ve BES hesaplanır.' },
  { kod: 'net', ad: 'Gayrı Resmî Bordro', kisa: 'Gayrı Resmî', aciklama: 'Anlaşılan net maaş üzerinden hesaplanır; SGK ve vergi kesintisi uygulanmaz.' },
];

// Resmî bordro için zorunlu ayar anahtarları. Eksikse hesaplama yapılmaz.
export const ZORUNLU_AYARLAR = [
  'asgari_ucret_brut_1', 'sgk_tavan_1', 'sgk_isci_oran', 'sgk_issizlik_oran', 'damga_oran',
  'vergi_dilimi_1', 'vergi_dilimi_oran_1', 'vergi_dilimi_2', 'vergi_dilimi_oran_2',
  'vergi_dilimi_3', 'vergi_dilimi_oran_3', 'vergi_dilimi_oran_4',
];

// İzin türü → puantaj hücre kodu; izin kaydı girildiğinde matriste karşılığı işaretlenir.
export const IZIN_TUR_KODU = {
  YILLIK: 'Y', ÜCRETSİZ: 'U', RAHATSIZ: 'S', HASTALIK: 'S', MAZERET: 'D', DOĞUM: 'Y', SÜT: 'Y',
};

export const IZIN_KODLARI = [
  { kod: '', ad: '(boş)' },
  { kod: 'C', ad: 'Çalıştı' },
  { kod: 'T', ad: 'Hafta Tatili' },
  { kod: 'B', ad: 'Resmî/Bayram Tatili' },
  { kod: 'Y', ad: 'Yıllık İzin' },
  { kod: 'S', ad: 'Sıhhi Rapor' },
  { kod: 'U', ad: 'Ücretsiz İzin' },
  { kod: 'M', ad: 'Mazeretsiz Devamsızlık' },
  { kod: 'D', ad: 'Mazeret İzni' },
];

export function gunOzeti(satirlar) {
  const o = { calisilan: 0, haftaTatili: 0, bayram: 0, yillik: 0, rapor: 0, ucretsiz: 0, devamsiz: 0, mazeret: 0, eksikSaat: 0, fm1: 0, fm2: 0, bayramSaat: 0 };
  for (const s of satirlar) {
    switch (s.durum) {
      case 'C': o.calisilan++; break;
      case 'T': o.haftaTatili++; break;
      case 'B': o.bayram++; break;
      case 'Y': o.yillik++; break;
      case 'S': o.rapor++; break;
      case 'U': o.ucretsiz++; break;
      case 'M': o.devamsiz++; break;
      case 'D': o.mazeret++; break;
    }
    o.eksikSaat += Number(s.eksik_saat) || 0;
    o.fm1 += Number(s.fm1_saat) || 0;
    o.fm2 += Number(s.fm2_saat) || 0;
    o.bayramSaat += Number(s.bayram_saat) || 0;
  }
  o.eksikGun = o.ucretsiz + o.devamsiz;
  o.puantajGunu = o.calisilan + o.yillik + o.rapor + o.bayram + o.mazeret;
  return o;
}

function sayilar(ayar) {
  const n = (k, d = 0) => { const v = parseFloat(ayar[k]); return Number.isFinite(v) ? v : d; };
  return {
    gunBaz: n('gun_baz', 30) || 30,
    mazeretUcretli: n('mazeret_ucretli', 1) === 1,
    fmCarpan: n('fm_carpani', 1.5),
    fm2Carpan: n('fm2_carpani', 1.5),
    bayramCarpan: n('bayram_carpani', 1.5),
    sgkIsci: n('sgk_isci_oran', 14) / 100,
    issizlik: n('sgk_issizlik_oran', 1) / 100,
    damga: n('damga_oran', 0.759) / 100,
    agi: n('agi_tutari', 0),
    besIsci: n('bes_isci_oran', 10) / 100,
    besTavanOran: n('bes_tavan_oran', 30) / 100,
    asgariBrut: n('asgari_ucret_brut_1', 0),
    sgkTavan: n('sgk_tavan_1', 0),
    sgkIsveren: n('sgk_isveren_oran', 20.75),
    isverenIssizlik: n('isveren_issizlik_oran', 2),
    sgkIndirim: n('sgk_indirim_oran', 5),
  };
}

export function eksikAyarlar(ayar) {
  return ZORUNLU_AYARLAR.filter((k) => !(parseFloat(ayar[k]) > 0));
}

// Resmî hesap için mantıksal ayar hatalarını döndürür (eksik alanlar ayrıca eksikAyarlar ile kontrol edilir).
export function ayarHatalari(ayar) {
  const hatalar = [];
  const say = (k) => parseFloat(ayar[k]);
  const ust = [1, 2, 3, 4].map((i) => say(`vergi_dilimi_${i}`));
  const oran = [1, 2, 3, 4, 5].map((i) => say(`vergi_dilimi_oran_${i}`));
  const ustIlkUc = ust.slice(0, 3);
  const oranIlkDort = oran.slice(0, 4);
  if (ustIlkUc.every(Number.isFinite) && !(ustIlkUc[0] > 0 && ustIlkUc[0] < ustIlkUc[1] && ustIlkUc[1] < ustIlkUc[2])) {
    hatalar.push('Vergi dilimi üst sınırları artan sırada olmalıdır.');
  }
  if (oranIlkDort.every(Number.isFinite) && oranIlkDort.some((o) => o <= 0 || o > 100)) {
    hatalar.push('Vergi dilimi oranları 0 ile 100 arasında olmalıdır.');
  }
  if (oranIlkDort.every(Number.isFinite) && oranIlkDort.some((o, i) => i > 0 && o < oranIlkDort[i - 1])) {
    hatalar.push('Vergi dilimi oranları azalan sırada olamaz.');
  }
  // Beş dilimli tarifede isteğe bağlı 4. üst sınır ve 5. oran birlikte girilmelidir.
  // İkisi de boşsa eski dört dilimli tarife davranışı korunur.
  const besinciOranVar = Number.isFinite(oran[4]);
  const dorduncuUstVar = Number.isFinite(ust[3]);
  if (besinciOranVar && (oran[4] <= 0 || oran[4] > 100)) {
    hatalar.push('Vergi dilimi oranları 0 ile 100 arasında olmalıdır.');
  }
  if (besinciOranVar && oranIlkDort.every(Number.isFinite) && oran[4] < oranIlkDort[3]) {
    hatalar.push('Vergi dilimi oranları azalan sırada olamaz.');
  }
  if (besinciOranVar !== dorduncuUstVar) {
    hatalar.push('Beş dilimli vergi tarifesi için 4. dilim üst sınırı ve 5. dilim oranı birlikte girilmelidir.');
  } else if (besinciOranVar && Number.isFinite(ust[2]) && !(ust[3] > ust[2])) {
    hatalar.push('Vergi dilimi üst sınırları artan sırada olmalıdır.');
  }
  for (const [k, ad] of [['sgk_isci_oran', 'SGK işçi'], ['sgk_issizlik_oran', 'İşsizlik işçi'], ['sgk_isveren_oran', 'SGK işveren'], ['isveren_issizlik_oran', 'İşsizlik işveren']]) {
    const v = say(k);
    if (Number.isFinite(v) && (v < 0 || v > 100)) hatalar.push(`${ad} oranı 0–100 arasında olmalıdır.`);
  }
  return hatalar;
}

function vergiDilimleri(ayar) {
  const dilimler = [];
  for (let i = 1; i <= 5; i++) {
    const oran = parseFloat(ayar[`vergi_dilimi_oran_${i}`]);
    if (!Number.isFinite(oran)) break;
    if (i === 5) {
      // 5. dilim sınırsızdır; yalnızca 4. dilim üst sınırı sayısal olarak varsa eklenir.
      if (dilimler.length && dilimler[dilimler.length - 1].ust !== Infinity) dilimler.push({ ust: Infinity, oran });
      break;
    }
    const ust = parseFloat(ayar[`vergi_dilimi_${i}`]);
    if (Number.isFinite(ust)) { dilimler.push({ ust, oran }); continue; }
    // Eski dört dilimli tarifede 4. dilim sınırsızdır; üst sınır alanı boş bırakılır.
    if (i === 4) dilimler.push({ ust: Infinity, oran });
    break;
  }
  return dilimler;
}

function dilimVergisi(kumuletifOnceki, matrah, ayar) {
  const dilimler = vergiDilimleri(ayar);
  if (!dilimler.length || !(matrah > 0)) return 0;
  const onceki = Math.max(0, Number(kumuletifOnceki) || 0);
  let kalan = matrah, alt = 0, toplam = 0;
  for (const d of dilimler) {
    const ust = d.ust;
    const oncekiIcinde = Math.max(0, Math.min(onceki, ust) - alt);
    const dilimKalan = ust === Infinity ? Infinity : Math.max(0, (ust - alt) - oncekiIcinde);
    const matrahBu = Math.min(kalan, dilimKalan);
    toplam += matrahBu * d.oran / 100;
    kalan -= matrahBu;
    if (kalan <= 0) break;
    alt = ust;
  }
  return toplam;
}

export function ihbarHaftasi(hizmetAy) {
  if (hizmetAy < 6) return 2;
  if (hizmetAy < 18) return 4;
  if (hizmetAy < 36) return 6;
  return 8;
}

const tarihGecerli = (d) => d instanceof Date && !Number.isNaN(d.getTime());

// Hizmet süresi: ay = tamamlanmış tam ay (kıdem hesabı bundan yürür), gun = gerçek geçmiş gün sayısı.
// Kıdem hakkı 1475 sayılı Kanun'dan gelir ve eşik 1 yıl (365 gün)dür; 1475 bir gün sayısı değildir.
export function hizmetSuresi(girisTarihi, referansTarihi) {
  const g = new Date(girisTarihi), r = new Date(referansTarihi);
  if (!tarihGecerli(g) || !tarihGecerli(r) || r < g) return { ay: 0, gun: 0, hakKazanmis: false };
  let ay = (r.getFullYear() - g.getFullYear()) * 12 + (r.getMonth() - g.getMonth());
  if (r.getDate() < g.getDate()) ay--;
  if (ay < 0) ay = 0;
  const gun = Math.round((r - g) / 86400000);
  return { ay, gun, hakKazanmis: gun >= KIDEM_EN_AZ_GUN };
}

export function kidemIhbar({ personel, ayar, referansTarihi }) {
  const h = hizmetSuresi(personel.giris_tarihi, referansTarihi);
  const brut = Number(personel.brut_maas) || Number(personel.net_maas) || 0;
  const gunluk = brut / (parseFloat(ayar.gun_baz) || 30);
  const tavan = parseFloat(ayar.kidem_tavan) || 0;
  const giydirilmis = tavan > 0 ? Math.min(brut, tavan) : brut;
  const hizmetYili = h.ay / 12;
  const kidemHam = h.hakKazanmis ? giydirilmis * hizmetYili : 0;
  const haftalar = ihbarHaftasi(h.ay);
  return {
    ...h,
    referans: referansTarihi,
    giydirilmis_brut: R(giydirilmis),
    tavan: R(tavan),
    tavandan_dusuk: tavan > 0 && brut > tavan,
    kidem_tazminati: R(tavan > 0 ? Math.min(kidemHam, tavan * hizmetYili) : kidemHam),
    ihbar_hafta: haftalar,
    ihbar_tazminati: R(gunluk * 7 * haftalar),
  };
}

export function hesapla({ personel, ozet, ekOdeme, kesinti, avans, ayar, profil, kumuletifOnceki = 0, kumuletifAsgariOnceki = 0 }) {
  const a = sayilar(ayar);
  const tur = profil === 'resmi' ? 'resmi' : 'net';
  const gunlukCalisma = Number(personel.gunluk_calisma_saati) || 8;
  const baz = tur === 'net' ? Number(personel.net_maas) || 0 : Number(personel.brut_maas) || 0;
  const gunluk = baz / a.gunBaz;
  const saatlik = gunluk / gunlukCalisma;

  // Düşülen gün yalnızca işaretlenen eksik günlerdendir (Ü/M/D); puantajda boş bırakılan gün kendiliğinden düşülmez.
  const eksikGunSayisi = ozet.eksikGun + (a.mazeretUcretli ? 0 : ozet.mazeret);

  const eksikGunTutari = gunluk * eksikGunSayisi;
  const eksikSaatTutari = saatlik * ozet.eksikSaat;
  const mesaiTutari = saatlik * (ozet.fm1 * a.fmCarpan + ozet.fm2 * a.fm2Carpan + ozet.bayramSaat * a.bayramCarpan);
  const hakedis = baz - eksikGunTutari - eksikSaatTutari + mesaiTutari;

  const sonuc = {
    profil: tur,
    baz_tutar: R(baz),
    calisilan_gun: ozet.calisilan,
    puantaj_gunu: ozet.puantajGunu,
    eksik_gun: R(eksikGunSayisi),
    eksik_saat: R(ozet.eksikSaat),
    fm1_saat: R(ozet.fm1),
    fm2_saat: R(ozet.fm2),
    bayram_saat: R(ozet.bayramSaat),
    gunluk_tutar: R(gunluk),
    saatlik_tutar: R(saatlik),
    eksik_gun_tutari: R(eksikGunTutari),
    eksik_saat_tutari: R(eksikSaatTutari),
    mesai_tutari: R(mesaiTutari),
    hakedis: R(hakedis),
    ek_odeme_toplam: R(ekOdeme),
    kesinti_toplam: R(kesinti),
    avans_toplam: R(avans),
    sgk_isci: 0, issizlik: 0, gelir_vergisi: 0, damga_vergisi: 0, bes_tutari: 0, agi_tutari: 0,
    brut_sgk_matrahi: 0, prim_gun: 0,
    gv_matrahi: 0, asgari_gv_matrahi: 0, gelir_vergisi_istisnasi: 0, damga_vergisi_istisnasi: 0,
    isveren_sgk: 0, isveren_issizlik: 0, isveren_maliyet: 0,
  };

  if (tur === 'net') {
    // Gayrı resmî bordro: anlaşılan net maaştan kesinti, ek ödeme ve avans düşülür; vergi/SGK yoktur.
    const odenecek = R(hakedis + ekOdeme - kesinti - avans);
    sonuc.net_odenecek = odenecek;
    sonuc.elden_odenecek = odenecek;
    sonuc.banka_odenecek = 0;
    return sonuc;
  }

  // ---- Resmî bordro ----
  const brutKazanc = hakedis + ekOdeme;
  // SGK tavanı yalnızca prime esas kazancı (SGK işçi/işveren primlerini) sınırlar.
  const sgkMatrahi = a.sgkTavan > 0 ? Math.min(brutKazanc, a.sgkTavan) : brutKazanc;
  const sgkIsci = sgkMatrahi * a.sgkIsci;
  const issizlik = sgkMatrahi * a.issizlik;
  // Gelir vergisi matrahı tavanlanmamış brüt kazançtan fiilî SGK işçi + işsizlik primleri düşülerek bulunur.
  const gvMatrahi = Math.max(0, brutKazanc - sgkIsci - issizlik);
  const vergiBrut = dilimVergisi(Math.max(0, kumuletifOnceki), gvMatrahi, ayar);

  // Asgari ücret gelir vergisi istisnası: asgari ücretin vergi matrahı üzerinden hesaplanan vergi kadardır.
  const asgariGvMatrahi = a.asgariBrut > 0 ? Math.max(0, a.asgariBrut * (1 - a.sgkIsci - a.issizlik)) : 0;
  const asgariVergi = a.asgariBrut > 0 ? dilimVergisi(Math.max(0, kumuletifAsgariOnceki), asgariGvMatrahi, ayar) : 0;
  const gvIstisna = Math.min(Math.max(0, vergiBrut), asgariVergi);
  let gelirVergisi = Math.max(0, vergiBrut - gvIstisna);

  // AGI eski dönem uygulamasıdır: yalnızca personel.agi_dahil açıkset ve tanımlıysa vergiden düşer.
  const agi = personel.agi_dahil ? Math.min(a.agi, gelirVergisi) : 0;
  gelirVergisi = Math.max(0, gelirVergisi - agi);

  // Damga vergisinde asgari ücret tutarına isabet eden kısım istisnadır.
  const damgaIstisna = Math.min(Math.max(0, brutKazanc), Math.max(0, a.asgariBrut)) * a.damga;
  const damga = Math.max(0, brutKazanc * a.damga - damgaIstisna);

  const bes = personel.bes_var
    ? Math.min(sgkMatrahi * a.besIsci, a.asgariBrut > 0 ? a.asgariBrut * a.besTavanOran : Infinity)
    : 0;

  // İşveren maliyeti: brüt kazanç + işveren SGK (indirim sonrası) + işveren işsizlik payı.
  const isverenSgk = sgkMatrahi * Math.max(0, a.sgkIsveren - a.sgkIndirim) / 100;
  const isverenIssizlik = sgkMatrahi * a.isverenIssizlik / 100;
  const isverenMaliyet = brutKazanc + isverenSgk + isverenIssizlik;

  sonuc.brut_sgk_matrahi = R(sgkMatrahi);
  sonuc.prim_gun = Math.min(30, Math.max(ozet.puantajGunu + ozet.haftaTatili, 0)) || 30;
  sonuc.sgk_isci = R(sgkIsci);
  sonuc.issizlik = R(issizlik);
  sonuc.gelir_vergisi = R(gelirVergisi);
  sonuc.damga_vergisi = R(damga);
  sonuc.bes_tutari = R(bes);
  sonuc.agi_tutari = R(agi);
  sonuc.gv_matrahi = R(gvMatrahi);
  sonuc.asgari_gv_matrahi = R(asgariGvMatrahi);
  sonuc.gelir_vergisi_istisnasi = R(gvIstisna);
  sonuc.damga_vergisi_istisnasi = R(damgaIstisna);
  sonuc.isveren_sgk = R(isverenSgk);
  sonuc.isveren_issizlik = R(isverenIssizlik);
  sonuc.isveren_maliyet = R(isverenMaliyet);

  const net = hakedis + ekOdeme - sgkIsci - issizlik - gelirVergisi - damga - bes - kesinti;
  sonuc.net_odenecek = R(net);
  sonuc.elden_odenecek = R(avans);
  sonuc.banka_odenecek = R(net - avans);
  return sonuc;
}
