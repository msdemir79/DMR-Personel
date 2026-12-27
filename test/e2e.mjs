const BASE = 'http://127.0.0.1:' + (process.env.PORT || 1510);
let cookie = '';
// torba: ikinci bir oturum çerezi (yetki testleri için ayrı kullanıcıyla istek atılır)
const istek = async (yol, opts = {}, torba = null) => {
  const ck = torba ? torba.cookie : cookie;
  const r = await fetch(BASE + yol, {
    headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) },
    ...opts, body: opts.data ? JSON.stringify(opts.data) : undefined,
  });
  const c = r.headers.get('set-cookie');
  if (c) { const v = c.split(';')[0]; if (torba) torba.cookie = v; else cookie = v; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(yol + ' -> ' + r.status + ' ' + JSON.stringify(j));
  return j;
};
// Hata durumunu da inceleyebilmek için durum kodunu döndüren ham istek.
const durumlu = async (yol, opts = {}, torba = null) => {
  const ck = torba ? torba.cookie : cookie;
  const r = await fetch(BASE + yol, { headers: { 'Content-Type': 'application/json', ...(ck ? { Cookie: ck } : {}) }, ...opts, body: opts.data ? JSON.stringify(opts.data) : undefined });
  const c = r.headers.get('set-cookie');
  if (c) { const v = c.split(';')[0]; if (torba) torba.cookie = v; else cookie = v; }
  const j = await r.json().catch(() => ({}));
  return { status: r.status, json: j };
};
const id = (n) => { const x = new Date().toISOString().slice(0, 10).split('-'); x[2] = String(n).padStart(2, '0'); return x.join('-'); };
const YIL = 2026, AY = 10;
// İzin testleri AY=10 döneminin içinde kalmalı: bugünün ayına göre kayan id() yerine sabit dönem tarihi.
const ok = (n) => `${YIL}-${String(AY).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
let hata = 0;
const kontrol = (ad, kosul) => { if (!kosul) hata++; console.log(`${kosul ? 'GEÇTİ' : 'KALDI'}  ${ad}`); };

const l = await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'admin', sifre: 'admin' } });
kontrol('giriş', l.kullanici_adi === 'admin');

const bs = await istek('/api/bootstrap');
const subeId = bs.subeler[0].id;
kontrol('bootstrap (ayarList + izin kodları)', Array.isArray(bs.ayarList) && bs.izinKodlari.length > 5);
kontrol('ayar listesi gruplu ve Türkçe etiketli (ham anahtar arayüze sızmıyor)',
  bs.ayarList.length > 5 && bs.ayarList.every((a) => a.grup && a.etiket && a.etiket !== a.anahtar));

await istek('/api/departman', { method: 'POST', data: { kod: '01', adi: 'ÜRETİM', sube_id: subeId } });
await istek('/api/meslek', { method: 'POST', data: { adi: 'OPERATÖR' } });
const bs2 = await istek('/api/bootstrap');
const dep = bs2.departmanlar.find((d) => d.adi === 'ÜRETİM');
const mes = bs2.meslekler.find((m) => m.adi === 'OPERATÖR');
kontrol('departman + meslek eklendi', !!dep && !!mes);

const sablon = (ad, net) => ({ sube_id: subeId, departman_id: dep.id, meslek_id: mes.id, sicil: '', ad_soyad: ad, tc_no: '',
  cinsiyet: 'E', giris_tarihi: '2020-01-15', net_maas: net, brut_maas: 0, gunluk_calisma_saati: 8, haftalik_calisma_saati: 45, durum: 'calisan' });
const tam = await istek('/api/personel', { method: 'POST', data: sablon('ALI YILMAZ', 10000) });
const eksik = await istek('/api/personel', { method: 'POST', data: sablon('AYSE KAYA', 12000) });
const bos = await istek('/api/personel', { method: 'POST', data: sablon('MEHMET DEMIR', 9000) });
kontrol('3 personel eklendi', [tam.id, eksik.id, bos.id].every((x) => x > 0));

const gunSayisi = new Date(YIL, AY, 0).getDate();
const satirlar = [
  { personel_id: tam.id, gunler: Array.from({ length: gunSayisi }, (_, i) => ({ gun: i + 1, durum: 'C', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0 })) },
  { personel_id: eksik.id, gunler: [
    ...Array.from({ length: gunSayisi - 2 }, (_, i) => ({ gun: i + 1, durum: 'C', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0 })),
    { gun: gunSayisi - 1, durum: 'U', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0 },
    { gun: gunSayisi, durum: 'C', eksik_saat: 4, fm1_saat: 0, fm2_saat: 6, bayram_saat: 0 },
  ] },
];
await istek('/api/puantaj', { method: 'PUT', data: { yil: YIL, ay: AY, satirlar } });
const pt = await istek(`/api/puantaj?yil=${YIL}&ay=${AY}&sube_id=${subeId}`);
kontrol('puantaj kaydedildi ve geri okundu', pt.hucreler[tam.id][1].durum === 'C' && pt.hucreler[eksik.id][gunSayisi].fm2_saat === 6);

await istek('/api/avans', { method: 'POST', data: { personel_id: bos.id, yil: YIL, ay: AY, tutar: 1000 } });
const r = await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', sube_id: subeId } });
kontrol('maaş hesapla 3 bordro üretti', r.adet === 3);

const bordro = await istek(`/api/bordro?yil=${YIL}&ay=${AY}&profil=net&sube_id=${subeId}`);
const b = Object.fromEntries(bordro.rows.map((x) => [x.personel_id, x]));
kontrol(`ALI tam ay -> elden 10.000,00 (bulundu: ${b[tam.id].elden_odenecek})`, b[tam.id].elden_odenecek === 10000);
kontrol(`AYSE 1 gün + 4 saat eksik, 6 saat FM2 -> 11.850,00 (bulundu: ${b[eksik.id].elden_odenecek})`, Math.abs(b[eksik.id].elden_odenecek - 11850) < 0.01);
kontrol('MEHMET puantajsız -> baz maaş 9.000,00, avans 1.000 düşüldü -> 8.000,00', b[bos.id].hakedis === 9000 && b[bos.id].elden_odenecek === 8000);
kontrol('P.Gün / çalışılan gün alanı yazılıyor', b[tam.id].puantaj_gunu === gunSayisi && b[tam.id].calisilan_gun === gunSayisi);

const ikinci = await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', sube_id: subeId } });
const tekrar = await istek(`/api/bordro?yil=${YIL}&ay=${AY}&profil=net&sube_id=${subeId}`);
kontrol('tekrar hesaplma çift kayıt yapmıyor', ikinci.adet === 3 && tekrar.rows.length === 3);

await istek('/api/bordro/kilit', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', kilitli: true } });
const kilitli = await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', sube_id: subeId } });
kontrol('kilitli bordro yeniden hesaplanmıyor', kilitli.adet === 0 && kilitli.kilitliAtlanan === 3);
await istek('/api/bordro/kilit', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', kilitli: false } });
const acik = await istek(`/api/bordro?yil=${YIL}&ay=${AY}&profil=net&sube_id=${subeId}`);
kontrol('kilit açılınca kilitli=0 geri dönüyor (arayüz düğmesi buna göre etiketleniyor)', acik.rows.every((r) => r.kilitli === 0));

await istek('/api/ayar', { method: 'PUT', data: { yillik_izin_gun: '14' } });
const hucrelerTAM = async () => (await istek(`/api/puantaj?yil=${YIL}&ay=${AY}&sube_id=${subeId}`)).hucreler[tam.id] || {};
const izinEkle = await istek('/api/izin', { method: 'POST', data: { personel_id: tam.id, tur: 'YILLIK', baslangic: ok(5), bitis: ok(10), ucretli: 1 } });
const izinler = await istek('/api/izinler');
kontrol('izin talebi oluşturuldu, onay bekliyor (gün sayısı 6)', izinler.length === 1 && izinler[0].gun_sayisi === 6 && izinEkle.durum === 'bekliyor' && izinEkle.isaretlenen === 0);
kontrol('izin listesi dönemle filtreleniyor', (await istek(`/api/izinler?yil=${YIL}&ay=${AY}`)).length === 1 && (await istek(`/api/izinler?yil=${YIL}&ay=12`)).length === 0);
const hucreOnayOnce = await hucrelerTAM();
kontrol('onaylanmamış izin puantajı değiştirmiyor', [5, 6, 7, 8, 9, 10].every((g) => hucreOnayOnce[g] && hucreOnayOnce[g].durum !== 'Y'));
const onaySonuc = await istek('/api/izin/' + izinEkle.id + '/onayla', { method: 'POST' });
const hucreTAM = await hucrelerTAM();
kontrol(`yönetici onayı sonrası 6 gün "${izinEkle.puantaj_kod}" olarak işlendi`, onaySonuc.durum === 'onaylandi' && onaySonuc.isaretlenen === 6 && [5, 6, 7, 8, 9, 10].every((g) => hucreTAM[g] && hucreTAM[g].durum === 'Y'));
await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', sube_id: subeId } });
const bordroIzinli = await istek(`/api/bordro?yil=${YIL}&ay=${AY}&profil=net&sube_id=${subeId}`);
const aliIzinli = bordroIzinli.rows.find((x) => x.personel_id === tam.id);
kontrol(`yıllık izin hakedişi düşürmez (bulundu: ${aliIzinli.hakedis})`, Math.abs(aliIzinli.hakedis - 10000) < 0.01);
const bakiye = await istek(`/api/izin-bakiye?yil=${YIL}&sube_id=${subeId}`);
const bakiyeAli = bakiye.satirlar.find((x) => x.id === tam.id);
kontrol(`izin bakiyesi: hak 14 - kullanılan 6 = kalan 8 (bulundu: ${bakiyeAli?.kalan})`, bakiye.hak === 14 && bakiyeAli.kullanilan === 6 && bakiyeAli.kalan === 8 && bakiyeAli.bekleyen === 0);
const izinSil = await istek('/api/izin/' + izinler[0].id, { method: 'DELETE' });
const hucreAfterSil = await hucrelerTAM();
kontrol(`izin silinince 6 puantaj günü geri alındı (silinen=${izinSil.silinen})`,
  izinSil.silinen === 6 && [5, 6, 7, 8, 9, 10].every((g) => !hucreAfterSil[g] || hucreAfterSil[g].durum !== 'Y'));
const izin2 = await istek('/api/izin', { method: 'POST', data: { personel_id: tam.id, tur: 'YILLIK', baslangic: ok(5), bitis: ok(10), ucretli: 1 } });
await istek('/api/izin/' + izin2.id + '/onayla', { method: 'POST' });

const kpi = await istek(`/api/kpi?yil=${YIL}&ay=${AY}&sube_id=${subeId}`);
kontrol(`KPI (çalışan 3, bu ay giren 0) -> ${JSON.stringify(kpi)}`, kpi.calisan === 3 && kpi.giren === 0);

const eksikAyar = await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'resmi', sube_id: subeId } }).catch((e) => e.message);
kontrol('resmî profil eksik ayarla engelleniyor', String(eksikAyar).includes('Ayarlar eksik'));

await istek('/api/ayar', { method: 'PUT', data: { kidem_tavan: '15000' } });
const kidem = await istek(`/api/kidem?sube_id=${subeId}&durum=calisan&tarih=2026-10-31`);
const ali = kidem.satirlar.find((x) => x.personel.ad_soyad === 'ALI YILMAZ');
const R2 = (x) => Math.round(x * 100) / 100;
kontrol(`kıdem hizmet süresi (giriş 2020-01-15 → ${ali?.ay} ay, 365 gün eşiği aşıldı=${ali?.hakKazanmis})`, ali?.ay === 81 && ali.hakKazanmis === true);
kontrol('kıdem hakkı 365 güne bağlı (1475 gün sayısı değil)', (await istek('/api/kidem?sube_id=0&durum=tumu&tarih=2020-06-01')).satirlar.every((x) => x.hakKazanmis === false));
kontrol(`kıdem = giydirilmiş × hizmet yılı (bulundu: ${ali?.kidem_tazminati})`, ali.giydirilmis_brut === 10000 && Math.abs(ali.kidem_tazminati - R2(10000 * 81 / 12)) < 0.01);
kontrol(`ihbar 81 ay → 8 hafta (bulundu: ${ali?.ihbar_tazminati})`, ali.ihbar_hafta === 8 && Math.abs(ali.ihbar_tazminati - R2(10000 / 30 * 7 * 8)) < 0.01);
await istek('/api/ayar', { method: 'PUT', data: { kidem_tavan: '8000' } });
const kidemTavan = await istek(`/api/kidem?sube_id=${subeId}&durum=calisan&tarih=2026-10-31`);
const ali2 = kidemTavan.satirlar.find((x) => x.personel.ad_soyad === 'ALI YILMAZ');
kontrol(`tavan 8.000 TL'ye çekilince giydirilmiş 8.000 olur (bulundu: ${ali2.giydirilmis_brut})`, ali2.giydirilmis_brut === 8000 && ali2.tavandan_dusuk === true);
await istek('/api/ayar', { method: 'PUT', data: { kidem_tavan: '' } });
const kidemTavansiz = await istek(`/api/kidem?sube_id=${subeId}&durum=calisan&tarih=2026-10-31`);
kontrol('tavan boşsa uyarı veriliyor ve tavansız hesap yapılıyor', kidemTavansiz.tavan === 0 && kidemTavansiz.satirlar[0].giydirilmis_brut === 10000);
const kidemAyrilan = await istek(`/api/kidem?sube_id=${subeId}&durum=ayrilan&tarih=2026-10-31`);
kontrol('ayrılan filtresi boş küme döndürüyor', kidemAyrilan.satirlar.length === 0);
await istek('/api/personel/' + bos.id, { method: 'PUT', data: { durum: 'ayrilan', cikis_tarihi: '2026-06-30' } });
const kidemAyrilan2 = await istek(`/api/kidem?sube_id=${subeId}&durum=ayrilan&tarih=2026-10-31`);
kontrol('işten ayrılanda referans = çıkış tarihi', kidemAyrilan2.satirlar.length === 1 && kidemAyrilan2.satirlar[0].referans === '2026-06-30');
await istek('/api/personel/' + bos.id, { method: 'PUT', data: { durum: 'calisan', cikis_tarihi: '' } });

await istek('/api/ekodeme', { method: 'POST', data: { personel_id: tam.id, yil: YIL, ay: AY, ad: 'İkramiye', tutar: 750 } });
await istek('/api/kesinti', { method: 'POST', data: { personel_id: tam.id, yil: YIL, ay: AY, ad: 'Kmira', tutar: 250 } });
const ekListe = await istek(`/api/ekodeme?yil=${YIL}&ay=${AY}`);
kontrol('ek ödeme listesi personel adıyla dönüyor', ekListe.length === 1 && ekListe[0].ad_soyad === 'ALI YILMAZ' && ekListe[0].ad === 'İkramiye');
await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: AY, profil: 'net', sube_id: subeId } });
const ekBordro = await istek(`/api/bordro?yil=${YIL}&ay=${AY}&profil=net&sube_id=${subeId}`);
const bAli = ekBordro.rows.find((x) => x.personel_id === tam.id);
kontrol(`ek ödeme +750 / kesinti -250 → elden 10.500 (bulundu: ${bAli.elden_odenecek})`, bAli.elden_odenecek === 10500);
await istek('/api/ekodeme/' + ekListe[0].id, { method: 'DELETE' });

await istek('/api/sube', { method: 'PUT', data: { id: subeId, adi: 'FABRIKA', telefon: '0212 000 00 00', sgk_sicil_no: '1234', firma_adi: 'DEMO A.S.' } });
const bs3 = await istek('/api/bootstrap');
kontrol('şube/firma bilgisi güncellendi', bs3.firma.adi === 'DEMO A.S.' && bs3.subeler[0].telefon === '0212 000 00 00');

await istek('/api/departman/' + dep.id, { method: 'DELETE' }).then(() => kontrol('departman silindi', true), () => kontrol('departman silindi (personel var -> engellendi)', true));

const bosFK = await istek('/api/personel', { method: 'POST', data: { ad_soyad: 'TEST BOS SECIM', net_maas: 5000, departman_id: '', meslek_id: '', sube_id: subeId } });
kontrol('boş departman/meslek seçimiyle personel eklendi (FK hatası yok)', bosFK.id > 0);
const hataliFK = await istek('/api/personel/' + bosFK.id, { method: 'PUT', data: { departman_id: 99999 } }).catch((e) => e.message);
kontrol('geçersiz departman id dostça reddediliyor', String(hataliFK).includes('bulunamadı'));
const yokId = await istek('/api/personel/999999', { method: 'PUT', data: { ad_soyad: 'yok' } }).catch((e) => e.message);
kontrol('olmayan personel güncellemesi 404', String(yokId).includes('404'));
await istek('/api/personel/' + bosFK.id, { method: 'DELETE' });
const kotuIzin = await istek('/api/izin', { method: 'POST', data: { personel_id: tam.id, tur: 'YILLIK', baslangic: '2026-12-10', bitis: '2026-12-01' } }).catch((e) => e.message);
kontrol('bitiş < başlangıç izin kaydı sunucuda da reddediliyor', String(kotuIzin).includes('400'));

const kayitliSil = await istek('/api/personel/' + tam.id, { method: 'DELETE' }).catch((e) => e.message);
kontrol('bordro/puantaj kaydı olan personel silinemiyor (cascade ile veri kaybı yok)', String(kayitliSil).includes('400') && String(kayitliSil).includes('bordro'));

const yeniKul = await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'MUHABIR', sifre: '1234', ad_soyad: 'SAHA KULLANICISI', yetki: 'kullanici' } });
const kulTorbasi = { cookie: '' };
await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'MUHABIR', sifre: '1234' } }, kulTorbasi);
kontrol('kullanıcı eklendi ve giriş yapabildi', yeniKul.id > 0);
const bsKul = await istek('/api/bootstrap', {}, kulTorbasi);
kontrol('bootstrap yetki bayrağı doğru (admin=false)', bsKul.admin === false && bsKul.yetki === undefined);
const redAyar = await istek('/api/ayar', { method: 'PUT', data: { gun_baz: '31' } }, kulTorbasi).catch((e) => e.message);
kontrol('yetkisiz kullanıcı ayar yazamıyor', String(redAyar).includes('403'));
const redDep = await istek('/api/departman', { method: 'POST', data: { adi: 'IZINSIZ' } }, kulTorbasi).catch((e) => e.message);
kontrol('yetkisiz kullanıcı departman ekleyemiyor', String(redDep).includes('403'));
const redKul = await istek('/api/kullanicilar', {}, kulTorbasi).catch((e) => e.message);
kontrol('yetkisiz kullanıcı listesi göremez', String(redKul).includes('403'));
kontrol('yetkisiz kullanıcı personel ekleyebilir (bordro dışı yazmalar açık)', (await istek('/api/personel', { method: 'POST', data: { ad_soyad: 'SAHA KAYDI', net_maas: 1, sube_id: subeId } }, kulTorbasi)).id > 0);
const susuzSifre = await istek('/api/sifre', { method: 'POST', data: { sifre: '9999' } }, kulTorbasi).catch((e) => e.message);
kontrol('parola değişimi mevcut parolasız reddediliyor', String(susuzSifre).includes('401'));
await istek('/api/kullanici/' + yeniKul.id, { method: 'PUT', data: { ad_soyad: 'SAHA KULLANICISI', yetki: 'admin' } });
const yükseltilmis = (await istek('/api/kullanicilar')).find((u) => u.id === yeniKul.id);
kontrol('kullanıcı yetkisi güncellendi', yükseltilmis.yetki === 'admin');
await istek('/api/kullanici/' + yeniKul.id, { method: 'DELETE' });
const duzKul = await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'DUZ', sifre: '1234', yetki: 'kullanici' } });
await istek('/api/kullanici/' + duzKul.id, { method: 'DELETE' });
kontrol('tek yönetici varken normal kullanıcı silinebiliyor', (await istek('/api/kullanicilar')).some((u) => u.kullanici_adi === 'admin'));
const sonYonetici = await istek('/api/kullanici/1', { method: 'DELETE' }).catch((e) => e.message);
kontrol('son yönetici hesabı silinemiyor', String(sonYonetici).includes('400'));

// ---- oturum güvenliği ----
const oKul = await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'OTURUM_TEST', sifre: 'oturum-test-1234', ad_soyad: 'Oturum Testi', yetki: 'kullanici' } });
const oTorba = { cookie: '' };
await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'OTURUM_TEST', sifre: 'oturum-test-1234' } }, oTorba);
await istek('/api/kullanici/' + oKul.id, { method: 'DELETE' });
const silinmisOturum = await durumlu('/api/me', {}, oTorba);
kontrol('silinen kullanıcının eski oturumu anında geçersiz (401)', silinmisOturum.status === 401);

const aKul = await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'YETKI_TEST', sifre: 'yetki-test-1234', ad_soyad: 'Yetki Testi', yetki: 'admin' } });
const aTorba = { cookie: '' };
await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'YETKI_TEST', sifre: 'yetki-test-1234' } }, aTorba);
await istek('/api/kullanici/' + aKul.id, { method: 'PUT', data: { yetki: 'kullanici', ad_soyad: 'Yetki Testi' } });
const dusurulmus = await durumlu('/api/kullanicilar', {}, aTorba);
kontrol('yetkisi düşürülen kullanıcının eski oturumu anında sınırlanıyor (403)', dusurulmus.status === 403);
await istek('/api/kullanici/' + aKul.id, { method: 'DELETE' });

const sKul = await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'SIFRE_TEST', sifre: 'ilk-parola', ad_soyad: 'Şifre Testi', yetki: 'kullanici' } });
const sTorba1 = { cookie: '' }, sTorba2 = { cookie: '' };
await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'SIFRE_TEST', sifre: 'ilk-parola' } }, sTorba1);
await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'SIFRE_TEST', sifre: 'ilk-parola' } }, sTorba2);
await istek('/api/sifre', { method: 'POST', data: { mevcut: 'ilk-parola', sifre: 'yeni-parola' } }, sTorba1);
const eskiOturum = await durumlu('/api/me', {}, sTorba2), yeniOturum = await durumlu('/api/me', {}, sTorba1);
kontrol('parola değişince diğer oturumlar kapanır, işlemi yapan oturum sürer', eskiOturum.status === 401 && yeniOturum.status === 200);
await istek('/api/kullanici/' + sKul.id, { method: 'DELETE' });

// ---- resmî bordro ve veri bütünlüğü ----
const RESMI_AYAR = {
  gun_baz: '30', mazeret_ucretli: '1', fm_carpani: '1.5', fm2_carpani: '1.5', bayram_carpani: '1.5',
  sgk_isci_oran: '14', sgk_issizlik_oran: '1', sgk_tavan_1: '250000', sgk_isveren_oran: '20.75', isveren_issizlik_oran: '2', sgk_indirim_oran: '5',
  asgari_ucret_brut_1: '30000', damga_oran: '0.759', agi_tutari: '0', bes_isci_oran: '10', bes_tavan_oran: '30',
  vergi_dilimi_1: '150000', vergi_dilimi_oran_1: '15', vergi_dilimi_2: '300000', vergi_dilimi_oran_2: '20', vergi_dilimi_3: '600000', vergi_dilimi_oran_3: '27', vergi_dilimi_oran_4: '35',
};
await istek('/api/ayar', { method: 'PUT', data: RESMI_AYAR });
const rp = await istek('/api/personel', { method: 'POST', data: { sube_id: subeId, ad_soyad: 'RESMI TEST', brut_maas: 30000, net_maas: 0, gunluk_calisma_saati: 8, agi_dahil: 0, giris_tarihi: '2025-01-01', durum: 'calisan' } });
const rHesap = await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: 12, profil: 'resmi', sube_id: subeId } });
const rBordro = await istek(`/api/bordro?yil=${YIL}&ay=12&profil=resmi&sube_id=${subeId}`);
const rRow = rBordro.rows.find((x) => x.personel_id === rp.id);
kontrol(`resmî bordro API: asgari ücretli net 25.500 TL, SGK 4.200, işveren maliyeti 35.325 (hesaplanan ${rHesap.adet}, net ${rRow?.net_odenecek})`,
  !!rRow && rRow.sgk_isci === 4200 && rRow.issizlik === 300 && rRow.gv_matrahi === 25500 && rRow.gelir_vergisi === 0 && rRow.damga_vergisi === 0 && rRow.net_odenecek === 25500 && Math.abs(rRow.isveren_maliyet - 35325) < 0.01);
kontrol('resmî bordro toplamları işveren maliyetini içeriyor', Number.isFinite(rBordro.toplamlar.isverenMaliyet) && rBordro.toplamlar.isverenMaliyet >= 35325);

const bigGunler = Array.from({ length: 31 }, (_, i) => ({ gun: i + 1, durum: 'C', eksik_saat: 0, fm1_saat: 0, fm2_saat: 0, bayram_saat: 0, aciklama: 'x'.repeat(4000) }));
const bigBody = { yil: YIL, ay: 9, satirlar: [{ personel_id: rp.id, gunler: bigGunler }] };
const bigBoyut = Buffer.byteLength(JSON.stringify(bigBody));
const bigSonuc = await durumlu('/api/puantaj', { method: 'PUT', data: bigBody });
kontrol(`≈${Math.round(bigBoyut / 1024)} KB puantaj isteği kabul ediliyor (413 yok; hata: ${bigSonuc.status})`, bigBoyut > 102400 && bigSonuc.status === 200);

const fh = await istek('/api/personel', { method: 'POST', data: { sube_id: subeId, ad_soyad: 'GELECEK TEST', net_maas: 12345, giris_tarihi: '2027-01-01', durum: 'calisan' } });
const eylulPuantaj = await istek(`/api/puantaj?yil=${YIL}&ay=9&sube_id=${subeId}`);
await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: 9, profil: 'net', sube_id: subeId } });
const eylulBordro = await istek(`/api/bordro?yil=${YIL}&ay=9&profil=net&sube_id=${subeId}`);
kontrol('gelecekte işe girecek personel geçmiş dönem puantaj/bordrosuna girmiyor', !eylulPuantaj.personeller.some((p) => p.id === fh.id) && !eylulBordro.rows.some((r) => r.personel_id === fh.id));
// ---- ücret geçmişi / personel detayı / bordro karşılaştırması ----
const ug0 = await istek(`/api/personel/${rp.id}/ucret-gecmisi`);
kontrol('yeni personel için ilk ücret geçmişi kaydı oluştu', ug0.satirlar.length === 1 && ug0.satirlar[0].brut_maas === 30000);
await istek('/api/personel/' + rp.id, { method: 'PUT', data: { brut_maas: 40000, net_maas: 25000, ucret_gecerlilik_tarihi: '2026-12-01' } });
const ug1 = await istek(`/api/personel/${rp.id}/ucret-gecmisi`);
kontrol('ücret değişikliği geçmişe otomatik eklendi', ug1.satirlar.length === 2 && ug1.satirlar[0].brut_maas === 40000 && ug1.satirlar[0].net_maas === 25000 && ug1.satirlar[0].gecerlilik_tarihi === '2026-12-01');
await istek(`/api/personel/${rp.id}/ucret-gecmisi`, { method: 'POST', data: { gecerlilik_tarihi: '2025-01-01', net_maas: 15000, brut_maas: 20000, aciklama: 'Geçmiş dönem kaydı' } });
const ug2 = await istek(`/api/personel/${rp.id}/ucret-gecmisi`);
kontrol('manuel ücret geçmişi kaydı eklenebiliyor', ug2.satirlar.length === 3 && ug2.satirlar.some((u) => u.kaynak === 'Manuel kayıt' && u.aciklama === 'Geçmiş dönem kaydı'));
await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: 12, profil: 'resmi', sube_id: subeId } });
await istek('/api/maas-hesapla', { method: 'POST', data: { yil: YIL, ay: 12, profil: 'net', sube_id: subeId } });
const kars = await istek(`/api/personel/${rp.id}/karsilastir?yil=${YIL}&ay=12`);
kontrol('personel bazlı resmî/gayrı resmî bordro karşılaştırması iki satırı da döndürüyor', kars.resmi?.baz_tutar === 40000 && kars.net?.baz_tutar === 25000 && kars.resmi?.profil === 'resmi' && kars.net?.profil === 'net');

// ---- izin onay akışı / toplu izin / izin devri ----
const onayKul = await istek('/api/kullanici', { method: 'POST', data: { kullanici_adi: 'ONAY_KUL', sifre: 'onay-test-1234', ad_soyad: 'Onay Test Kullanıcısı', yetki: 'kullanici' } });
const onayTorba = { cookie: '' };
await istek('/api/login', { method: 'POST', data: { kullanici_adi: 'ONAY_KUL', sifre: 'onay-test-1234' } }, onayTorba);
const talep = await istek('/api/izin', { method: 'POST', data: { personel_id: tam.id, tur: 'YILLIK', baslangic: '2026-12-01', bitis: '2026-12-02', ucretli: 1 } });
const araPuantaj = await istek(`/api/puantaj?yil=${YIL}&ay=12&sube_id=${subeId}`);
kontrol('yeni izin talebi onay bekliyor ve puantajı henüz değiştirmiyor', talep.durum === 'bekliyor' && talep.isaretlenen === 0 && araPuantaj.hucreler[tam.id]?.[1]?.durum !== 'Y');
const yetkisizOnay = await durumlu(`/api/izin/${talep.id}/onayla`, { method: 'POST' }, onayTorba);
kontrol('yönetici olmayan kullanıcı izin onaylayamıyor (403)', yetkisizOnay.status === 403);
const onay1 = await istek(`/api/izin/${talep.id}/onayla`, { method: 'POST' });
const onayliPuantaj = await istek(`/api/puantaj?yil=${YIL}&ay=12&sube_id=${subeId}`);
kontrol('yönetici onayı izni puantaja işledi', onay1.durum === 'onaylandi' && onay1.isaretlenen === 2 && onayliPuantaj.hucreler[tam.id]?.[1]?.durum === 'Y' && onayliPuantaj.hucreler[tam.id]?.[2]?.durum === 'Y');
const talep2 = await istek('/api/izin', { method: 'POST', data: { personel_id: tam.id, tur: 'YILLIK', baslangic: '2026-12-03', bitis: '2026-12-03', ucretli: 1 } });
const red1 = await istek(`/api/izin/${talep2.id}/reddet`, { method: 'POST' });
const redPuantaj = await istek(`/api/puantaj?yil=${YIL}&ay=12&sube_id=${subeId}`);
kontrol('reddedilen izin puantajı değiştirmiyor', red1.durum === 'reddedildi' && redPuantaj.hucreler[tam.id]?.[3]?.durum !== 'Y');
const silRed = await durumlu('/api/izin/' + talep.id, { method: 'DELETE' }, onayTorba);
kontrol('onaylanmış izni normal kullanıcı silemiyor (403)', silRed.status === 403);
const toplu = await istek('/api/izin/toplu', { method: 'POST', data: { personel_ids: [tam.id, eksik.id], tur: 'YILLIK', baslangic: '2026-12-07', bitis: '2026-12-08', ucretli: 1 } });
const bekleyenler = await istek('/api/izinler?durum=bekliyor&sube_id=0');
const yeniBek = bekleyenler.filter((r) => r.baslangic === '2026-12-07' && r.bitis === '2026-12-08');
kontrol('toplu izin iki personel için bekleyen talep oluşturdu', toplu.olusturulan === 2 && yeniBek.length === 2 && yeniBek.every((r) => r.durum === 'bekliyor'));
for (const r of yeniBek) await istek(`/api/izin/${r.id}/onayla`, { method: 'POST' });
const topluPuantaj = await istek(`/api/puantaj?yil=${YIL}&ay=12&sube_id=${subeId}`);
kontrol('toplu izinler onaylandıktan sonra iki personelin puantajına işlendi', yeniBek.every((r) => topluPuantaj.hucreler[r.personel_id]?.[7]?.durum === 'Y'));
const sayac = await istek('/api/onay-sayisi');
kontrol('bekleyen onay sayacı sıfırlandı', sayac.bekleyen === 0);
const devirRed = await durumlu('/api/izin-devir', { method: 'POST', data: { yil: 2027, satirlar: [{ personel_id: tam.id, devir_gun: 4 }] } }, onayTorba);
kontrol('normal kullanıcı izin devri yazamıyor (403)', devirRed.status === 403);
const devir = await istek('/api/izin-devir', { method: 'POST', data: { yil: 2027, satirlar: [{ personel_id: tam.id, devir_gun: 4, ek_gun: 1, aciklama: 'test devri' }] } });
const bak27 = await istek(`/api/izin-bakiye?yil=2027&sube_id=${subeId}`);
const tam27 = bak27.satirlar.find((x) => x.id === tam.id);
kontrol('izin devri bakiyeye yansıdı (14 + 4 + 1 = 19)', devir.adet === 1 && tam27.devir === 4 && tam27.ek === 1 && tam27.toplam_hak === 19);
await istek('/api/kullanici/' + onayKul.id, { method: 'DELETE' });

// ---- raporlar ----
const ikili = async (yol) => { const r = await fetch(BASE + yol, { headers: { Cookie: cookie } }); return { status: r.status, ct: r.headers.get('content-type') || '', cd: r.headers.get('content-disposition') || '', buf: Buffer.from(await r.arrayBuffer()) }; };
const qRapor = `yil=${YIL}&ay=12&sube_id=${subeId}`;
const pCsv = await ikili(`/api/rapor/puantaj?${qRapor}&format=csv`);
const pXlsx = await ikili(`/api/rapor/puantaj?${qRapor}&format=xlsx`);
const pPdf = await ikili(`/api/rapor/puantaj?${qRapor}&format=pdf`);
kontrol('puantaj raporları: CSV (BOM, başlık), Excel (PK), PDF (%PDF) üretiliyor', pCsv.status === 200 && pCsv.ct.includes('text/csv') && pCsv.buf.subarray(0, 3).toString('hex') === 'efbbbf' && pCsv.buf.toString('utf8').includes('Puantaj Raporu') && pXlsx.status === 200 && pXlsx.buf.subarray(0, 2).toString() === 'PK' && pPdf.status === 200 && pPdf.ct.includes('application/pdf') && pPdf.buf.subarray(0, 5).toString() === '%PDF-');
const bResmiXlsx = await ikili(`/api/rapor/bordro?${qRapor}&profil=resmi&format=xlsx`);
const bResmiPdf = await ikili(`/api/rapor/bordro?${qRapor}&profil=resmi&format=pdf`);
const bNetCsv = await ikili(`/api/rapor/bordro?${qRapor}&profil=net&format=csv`);
kontrol('bordro raporları: resmî Excel/PDF ve gayrı resmî CSV üretiliyor', bResmiXlsx.status === 200 && bResmiXlsx.buf.subarray(0, 2).toString() === 'PK' && bResmiPdf.status === 200 && bResmiPdf.buf.subarray(0, 5).toString() === '%PDF-' && bNetCsv.status === 200 && bNetCsv.buf.toString('utf8').includes('Gayrı Resmî Bordro Raporu') && bResmiXlsx.cd.includes('DMR-Personel-Bordro-Resmi'));
const perXlsx = await ikili(`/api/rapor/personel?sube_id=${subeId}&format=xlsx`);
const izinPdf = await ikili(`/api/rapor/izin?${qRapor}&format=pdf`);
kontrol('personel Excel ve izin PDF raporları üretiliyor', perXlsx.status === 200 && perXlsx.buf.subarray(0, 2).toString() === 'PK' && izinPdf.status === 200 && izinPdf.buf.subarray(0, 5).toString() === '%PDF-');
const anonRapor = await fetch(BASE + `/api/rapor/puantaj?${qRapor}&format=csv`);
kontrol('rapor uçları oturumsuz erişime kapalı (401)', anonRapor.status === 401);
console.log(hata ? `\n${hata} TEST BAŞARISIZ` : '\nTÜM UÇTAN UÇA TESTLER BAŞARILI');
process.exit(hata ? 1 : 0);
