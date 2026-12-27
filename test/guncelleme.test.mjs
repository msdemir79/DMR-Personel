// Güncelleme/mevzuat manifest yardımcıları: ağ, veritabanı ve gerçek anahtar gerekmez.
// Ed25519 anahtar çifti yalnız bu süreç için bellekte üretilir.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import {
  VARSAYILAN_GUNCELLEME_TEMEL_URL,
  kanonikJson,
  imzaDogrula,
  semverKarsilastir,
  urlBirlestir,
  uygulamaManifestiDogrula,
  mevzuatIndexDogrula,
  mevzuatSetiDogrula,
  guncellemeImzasiCikar,
} from '../lib/guncelleme.js';

let gecen = 0;
let kalan = 0;

function test(ad, islev) {
  try {
    islev();
    gecen += 1;
    console.log(`GEÇTİ  ${ad}`);
  } catch (hata) {
    kalan += 1;
    const ayrinti = hata instanceof Error ? hata.message.replace(/\s+/g, ' ').slice(0, 240) : String(hata);
    console.log(`KALDI  ${ad}${ayrinti ? ` — ${ayrinti}` : ''}`);
  }
}

function gecerliManifest(ek = {}) {
  return {
    surum: '2.10.0',
    dosya: 'https://github.com/msdemir79/DMR-Personel/releases/download/v2.10.0/DMR-Personel-2.10.0.exe',
    boyut: 123456789,
    sha256: 'a'.repeat(64),
    notlar: 'Sürüm notları',
    yayin_tarihi: '2026-12-28',
    ...ek,
  };
}

function gecerliSet(ek = {}) {
  return {
    kod: 'asgari-ucret-2026',
    ad: '2026 Asgari Ücret',
    gecerlilik_baslangic: '2026-01-01',
    gecerlilik_bitis: '2026-12-31',
    yayim_tarihi: '2025-12-24',
    kaynak: 'Resmî Gazete',
    kaynak_url: 'https://www.resmigazete.gov.tr/eskiler/2025/12/20251224.htm',
    aciklama: 'Test seti',
    parametreler: { asgari_ucret: 33030, gunluk: 1101, oran: 0.5 },
    // Yalnız mevzuat INDEX'i set girdilerinde aranan dosya alanları:
    dosya: 'mevzuat/2026/asgari-ucret.json',
    sha256: 'b'.repeat(64),
    boyut: 4096,
    ...ek,
  };
}

function gecerliIndex(ek = {}) {
  return {
    surum: 1,
    guncellenme_tarihi: '2026-12-28',
    setler: [gecerliSet()],
    ...ek,
  };
}

// --- kanonikJson ---

test('varsayılan güncelleme temel URL’si beklenen sabit değerdir', () => {
  assert.equal(VARSAYILAN_GUNCELLEME_TEMEL_URL, 'https://raw.githubusercontent.com/msdemir79/DMR-Personel/main/');
});

test('kanonikJson iç içe anahtarları sözlük sırasına dizer ve boşluksuz üretir', () => {
  assert.equal(
    kanonikJson({ z: 1, a: { y: 2, b: [3, { d: 4, c: 5 }] }, m: true }),
    '{"a":{"b":[3,{"c":5,"d":4}],"y":2},"m":true,"z":1}',
  );
});

test('kanonikJson sayısal görünen anahtarları da varsayılan .sort() sözlük sırasında tutar', () => {
  assert.equal(kanonikJson({ 2: 'iki', 10: 'on', 1: 'bir' }), '{"1":"bir","10":"on","2":"iki"}');
});

test('kanonikJson undefined nesne alanlarını atlar, dizi sırasını korur ve dizi içini null yapar', () => {
  assert.equal(
    kanonikJson({ b: undefined, a: [2, undefined, 1], c: { y: undefined, x: 0 } }),
    '{"a":[2,null,1],"c":{"x":0}}',
  );
});

test('kanonikJson ilkel JSON değerlerini ve metin kaçışlarını doğru yazar', () => {
  const metin = 'Türkçe: ıİşŞğĞüÜöÖçÇ "tırnak" \\ ters bölü\nsatır';
  for (const deger of [null, true, false, 0, -12.5, metin]) {
    assert.equal(kanonikJson(deger), JSON.stringify(deger));
  }
  assert.equal(kanonikJson(NaN), 'null');
  assert.equal(kanonikJson(Infinity), 'null');
  assert.equal(kanonikJson(-Infinity), 'null');
});

test('kanonikJson döngüsel, bozuk ve olağandışı değerlerde hata fırlatmaz', () => {
  const dongu = { ad: 'döngü' };
  dongu.kendisi = dongu;
  assert.equal(kanonikJson(dongu), '{"ad":"döngü","kendisi":null}');

  const patlayan = { get okunamaz() { throw new Error('okunamaz'); }, saglam: 1 };
  assert.equal(kanonikJson(patlayan), '{"saglam":1}');

  for (const deger of [undefined, Symbol('x'), 10n, () => {}, Object.create(null)]) {
    assert.doesNotThrow(() => kanonikJson(deger));
  }
  assert.equal(kanonikJson(undefined), 'null');
});

test('kanonikJson ortak başvuruları döngü saymaz ve toJSON değerini JSON.stringify gibi yazar', () => {
  const ortak = { b: 1, a: 2 };
  assert.equal(kanonikJson({ x: ortak, y: ortak }), '{"x":{"a":2,"b":1},"y":{"a":2,"b":1}}');
  assert.equal(kanonikJson(new Date('2026-01-02T03:04:05.000Z')), '"2026-01-02T03:04:05.000Z"');
});

// --- urlBirlestir ---

test('urlBirlestir sondaki ve baştaki slashları tek slashla birleştirir', () => {
  assert.equal(urlBirlestir('https://ornek.test/guncelleme/', 'surum.json'), 'https://ornek.test/guncelleme/surum.json');
  assert.equal(urlBirlestir('https://ornek.test/guncelleme', '/surum.json'), 'https://ornek.test/guncelleme/surum.json');
  assert.equal(
    urlBirlestir('https://ornek.test/guncelleme///', '///mevzuat/2026.json'),
    'https://ornek.test/guncelleme/mevzuat/2026.json',
  );
  assert.equal(
    urlBirlestir(VARSAYILAN_GUNCELLEME_TEMEL_URL, '/mevzuat/index.json'),
    'https://raw.githubusercontent.com/msdemir79/DMR-Personel/main/mevzuat/index.json',
  );
});

test('urlBirlestir göreli değer tam URL ise onu değiştirmeden döndürür', () => {
  const tam = 'https://cdn.ornek.test/guncelleme.json?surum=1#not';
  assert.equal(urlBirlestir('https://temel.test/a/', tam), tam);
  assert.equal(urlBirlestir('', 'https://tek.test/x.json'), 'https://tek.test/x.json');
});

// --- guncellemeImzasiCikar ---

test('guncellemeImzasiCikar imza alanlarını çıkarır, sığ kopya döndürür ve özgün nesneyi korur', () => {
  const ek = { deger: 1 };
  const giris = { ...gecerliManifest(), imza: 'abc', imza_algo: 'ed25519', ek };
  const kopya = guncellemeImzasiCikar(giris);
  assert.notEqual(kopya, giris);
  assert.equal(kopya.ek, ek);
  assert.equal('imza' in kopya, false);
  assert.equal('imza_algo' in kopya, false);
  assert.equal('imza' in giris, true);
  assert.equal('imza_algo' in giris, true);
  assert.equal(kopya.surum, giris.surum);
  assert.equal(kopya.notlar, giris.notlar);
});

// --- imzaDogrula (yalnız bellek içi, geçici Ed25519 anahtarları) ---

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const acikAnahtarPem = publicKey.export({ type: 'spki', format: 'pem' });
const digerAnahtarCifti = generateKeyPairSync('ed25519');
const digerAcikAnahtarPem = digerAnahtarCifti.publicKey.export({ type: 'spki', format: 'pem' });
delete digerAnahtarCifti.privateKey;

const imzala = (veri) => sign(null, Buffer.from(kanonikJson(veri), 'utf8'), privateKey).toString('base64');

test('imzaDogrula geçerli Ed25519 imzasını doğrular; nesne anahtar sırası sonucu değiştirmez', () => {
  const govde = { ...gecerliManifest({ notlar: 'İmzalı sürüm' }), imza_algo: 'ed25519' };
  const imza = imzala(govde);
  assert.equal(imzaDogrula({ ...govde, imza }, imza, acikAnahtarPem), true);

  const tersSira = Object.fromEntries(Object.entries(govde).reverse());
  assert.equal(imzaDogrula({ ...tersSira, imza }, imza, acikAnahtarPem), true);
});

test('imzaDogrula yalnız imza alanını dışarıda bırakır; imza_algo imzalanan verinin parçasıdır', () => {
  const govde = { ...gecerliManifest(), imza_algo: 'ed25519' };
  const dogruImza = imzala(govde);
  assert.equal(imzaDogrula({ ...govde, imza: dogruImza }, dogruImza, acikAnahtarPem), true);

  const { imza_algo: _algo, ...algosuzGovde } = govde;
  const yanlisImza = imzala(algosuzGovde);
  assert.equal(imzaDogrula({ ...govde, imza: yanlisImza }, yanlisImza, acikAnahtarPem), false);
});

test('imzaDogrula imzalanan veri veya imza baytları değişince false döner', () => {
  const govde = gecerliManifest();
  const imza = imzala(govde);
  assert.equal(imzaDogrula({ ...govde, imza }, imza, acikAnahtarPem), true);
  assert.equal(
    imzaDogrula({ ...govde, imza, notlar: `${govde.notlar} değiştirildi` }, imza, acikAnahtarPem),
    false,
  );

  const bozukImza = Buffer.from(imza, 'base64');
  bozukImza[0] ^= 0x01;
  assert.equal(imzaDogrula({ ...govde, imza }, bozukImza.toString('base64'), acikAnahtarPem), false);
});

test('imzaDogrula farklı açık anahtarla false döner', () => {
  const govde = gecerliManifest();
  const imza = imzala(govde);
  assert.equal(imzaDogrula({ ...govde, imza }, imza, acikAnahtarPem), true);
  assert.equal(imzaDogrula({ ...govde, imza }, imza, digerAcikAnahtarPem), false);
});

test('imzaDogrula geçersiz imza, anahtar ve girdilerde istisna fırlatmadan false döner', () => {
  const govde = gecerliManifest();
  const imza = imzala(govde);
  const imzali = { ...govde, imza };
  const { publicKey: x25519Acik } = generateKeyPairSync('x25519');
  const x25519Pem = x25519Acik.export({ type: 'spki', format: 'pem' });

  const gecersizler = [
    [imzali, 'base64-değil!', acikAnahtarPem],
    [imzali, '', acikAnahtarPem],
    [imzali, Buffer.alloc(32).toString('base64'), acikAnahtarPem],
    [imzali, imza, 'geçerli bir PEM değil'],
    [imzali, imza, ''],
    [imzali, imza, null],
    [imzali, imza, x25519Pem],
    [imzali, null, acikAnahtarPem],
    [null, imza, acikAnahtarPem],
    [undefined, undefined, undefined],
  ];
  for (const [veri, imzaDegeri, anahtar] of gecersizler) {
    assert.equal(imzaDogrula(veri, imzaDegeri, anahtar), false);
    assert.doesNotThrow(() => imzaDogrula(veri, imzaDegeri, anahtar));
  }
});

// --- semverKarsilastir ---

test('semverKarsilastir sürüm bileşenlerini sayısal olarak karşılaştırır ve v önekini kabul eder', () => {
  assert.equal(semverKarsilastir('2.10.0', '2.9.9'), 1);
  assert.equal(semverKarsilastir('2.9.9', '2.10.0'), -1);
  assert.equal(semverKarsilastir('v2.10.0', '2.10.0'), 0);
  assert.equal(semverKarsilastir('v2.10.0', 'v2.10.1'), -1);
  assert.equal(semverKarsilastir('10.0.0', '2.99.99'), 1);
});

test('semverKarsilastir ön sürümleri ve build metadata’yı SemVer sırasına göre ele alır', () => {
  assert.equal(semverKarsilastir('1.0.0-alpha', '1.0.0'), -1);
  assert.equal(semverKarsilastir('1.0.0', '1.0.0-rc.1'), 1);
  assert.equal(semverKarsilastir('1.0.0-alpha', '1.0.0-alpha.1'), -1);
  assert.equal(semverKarsilastir('1.0.0-alpha.2', '1.0.0-alpha.10'), -1);
  assert.equal(semverKarsilastir('1.0.0-1', '1.0.0-alpha'), -1);
  assert.equal(semverKarsilastir('1.0.0-beta.2', '1.0.0-beta.11'), -1);
  assert.equal(semverKarsilastir('1.0.0-rc.1', '1.0.0-rc.1'), 0);
  assert.equal(semverKarsilastir('1.0.0+build.1', '1.0.0+build.2'), 0);
});

test('semverKarsilastir geçersiz sürümlerde açık hata fırlatır', () => {
  for (const gecersiz of ['1.2', '1.2.3.4', '01.2.3', '1.2.x', 'v', '', '1.2.3-', '1.2.3-01', ' 1.2.3', null, undefined, 123]) {
    const gecerliMi = (hata) => hata instanceof Error && /^Geçersiz sürüm: /.test(hata.message);
    assert.throws(() => semverKarsilastir(gecersiz, '1.0.0'), gecerliMi);
    assert.throws(() => semverKarsilastir('1.0.0', gecersiz), gecerliMi);
  }
});

// --- uygulamaManifestiDogrula ---

test('uygulamaManifestiDogrula geçerli manifest için boş dizi döndürür; imza alanları zorunlu değildir', () => {
  assert.deepEqual(uygulamaManifestiDogrula(gecerliManifest()), []);
  assert.deepEqual(uygulamaManifestiDogrula(gecerliManifest({ asgari_surum: '2.1.0' })), []);
  assert.deepEqual(uygulamaManifestiDogrula(gecerliManifest({ sha256: 'A'.repeat(64) })), []);
  assert.deepEqual(uygulamaManifestiDogrula(gecerliManifest({ yayin_tarihi: '2024-02-29' })), []);
  assert.deepEqual(uygulamaManifestiDogrula({ ...gecerliManifest(), imza_algo: 'ed25519' }), []);
});

test('uygulamaManifestiDogrula alan biçimlerini ve değerlerini denetler', () => {
  const durumlar = [
    [{ surum: '2.10' }, /^surum:/],
    [{ dosya: 'ftp://ornek.test/DMR.exe' }, /^dosya:/],
    [{ dosya: '/goreli/DMR.exe' }, /^dosya:/],
    [{ dosya: 'https://ornek.test/a b.exe' }, /^dosya:/],
    [{ boyut: 0 }, /^boyut:/],
    [{ boyut: -5 }, /^boyut:/],
    [{ boyut: 1.5 }, /^boyut:/],
    [{ boyut: '123' }, /^boyut:/],
    [{ sha256: 'a'.repeat(63) }, /^sha256:/],
    [{ sha256: 'g'.repeat(64) }, /^sha256:/],
    [{ notlar: 42 }, /^notlar:/],
    [{ yayin_tarihi: '2026-02-30' }, /^yayin_tarihi:/],
    [{ yayin_tarihi: '2025-02-29' }, /^yayin_tarihi:/],
    [{ yayin_tarihi: '28-12-2026' }, /^yayin_tarihi:/],
    [{ asgari_surum: '2.1' }, /^asgari_surum:/],
  ];
  for (const [ek, beklenen] of durumlar) {
    const hatalar = uygulamaManifestiDogrula(gecerliManifest(ek));
    assert.ok(hatalar.some((hata) => beklenen.test(hata)), `${JSON.stringify(ek)} için hata bekleniyordu: ${JSON.stringify(hatalar)}`);
  }
  assert.ok(uygulamaManifestiDogrula(null).length > 0);
  assert.ok(uygulamaManifestiDogrula([]).length > 0);
});

test('uygulamaManifestiDogrula eksik zorunlu alanları bildirir', () => {
  for (const alan of ['surum', 'dosya', 'boyut', 'sha256', 'notlar', 'yayin_tarihi']) {
    const manifest = gecerliManifest();
    delete manifest[alan];
    const hatalar = uygulamaManifestiDogrula(manifest);
    assert.ok(hatalar.some((hata) => hata.startsWith(`${alan}:`)), `${alan} için hata bekleniyordu: ${JSON.stringify(hatalar)}`);
  }
});

// --- mevzuatIndexDogrula ---

test('mevzuatIndexDogrula geçerli indeksi, çoklu seti ve ters bölü ayraçlı göreli yolu kabul eder', () => {
  assert.deepEqual(mevzuatIndexDogrula(gecerliIndex()), []);
  assert.deepEqual(mevzuatIndexDogrula(gecerliIndex({ setler: [] })), []);
  assert.deepEqual(
    mevzuatIndexDogrula(gecerliIndex({
      setler: [
        gecerliSet({ dosya: 'mevzuat\\2026\\asgari-ucret.json', sha256: 'B'.repeat(64) }),
        gecerliSet({ kod: 'vergi-dilimleri', dosya: 'mevzuat/2026/vergi.json' }),
      ],
    })),
    [],
  );
});

test('mevzuatIndexDogrula sürüm, güncelleme tarihi ve setler dizisini denetler', () => {
  const durumlar = [
    [{ surum: '1' }, 'surum'],
    [{ surum: 2 }, 'surum'],
    [{ guncellenme_tarihi: '2026-02-30' }, 'guncellenme_tarihi'],
    [{ guncellenme_tarihi: '2026/12/28' }, 'guncellenme_tarihi'],
    [{ setler: {} }, 'setler'],
  ];
  for (const [ek, alan] of durumlar) {
    const hatalar = mevzuatIndexDogrula(gecerliIndex(ek));
    assert.ok(hatalar.some((hata) => hata.includes(alan)), `${alan} için hata bekleniyordu: ${JSON.stringify(hatalar)}`);
  }
  assert.ok(mevzuatIndexDogrula(null).length > 0);
  assert.ok(mevzuatIndexDogrula([]).length > 0);
});

test('mevzuatIndexDogrula çakışan set kodlarını reddeder', () => {
  const hatalar = mevzuatIndexDogrula(gecerliIndex({
    setler: [gecerliSet(), gecerliSet({ ad: 'Yinelenen set' })],
  }));
  assert.equal(hatalar.length, 1);
  assert.match(hatalar[0], /setler\[1\]\.kod/);
  assert.match(hatalar[0], /birden fazla/);
});

test('mevzuatIndexDogrula boş veya biçimi bozuk set kodlarını reddeder', () => {
  for (const kod of ['', 'boşluklu kod', 'türkçe-ğ', 'nokta.slash/yok', '../kacis', null, 42]) {
    const hatalar = mevzuatIndexDogrula(gecerliIndex({ setler: [gecerliSet({ kod })] }));
    assert.ok(
      hatalar.some((hata) => hata.includes('setler[0].kod')),
      `kod ${String(kod)} reddedilmeliydi: ${JSON.stringify(hatalar)}`,
    );
  }
});

test('mevzuatIndexDogrula geçersiz takvim tarihlerini ve ters tarih aralığını reddeder', () => {
  const gecersizTarihler = ['2026-02-30', '2026-13-01', '2026-00-10', '2026-01-00', '2026-1-1', '2025-02-29', '2026-12-32', '', null, 20260101];
  for (const alan of ['gecerlilik_baslangic', 'gecerlilik_bitis']) {
    for (const tarih of gecersizTarihler) {
      const hatalar = mevzuatIndexDogrula(gecerliIndex({ setler: [gecerliSet({ [alan]: tarih })] }));
      assert.ok(
        hatalar.some((hata) => hata.includes(`setler[0].${alan}`)),
        `${alan}=${String(tarih)} reddedilmeliydi: ${JSON.stringify(hatalar)}`,
      );
    }
  }

  const ters = mevzuatIndexDogrula(gecerliIndex({
    setler: [gecerliSet({ gecerlilik_baslangic: '2026-12-31', gecerlilik_bitis: '2026-01-01' })],
  }));
  assert.ok(ters.some((hata) => hata.includes('setler[0]') && hata.includes('sonra olamaz')), JSON.stringify(ters));

  const ayniGun = mevzuatIndexDogrula(gecerliIndex({
    setler: [gecerliSet({ gecerlilik_baslangic: '2024-02-29', gecerlilik_bitis: '2024-02-29' })],
  }));
  assert.deepEqual(ayniGun, []);
});

test('mevzuatIndexDogrula güvenli olmayan dosya yollarını reddeder, göreli yolları kabul eder', () => {
  const guvensizler = [
    '../gizli.json',
    'mevzuat/../../gizli.json',
    '/etc/passwd',
    '\\\\sunucu\\paylasim\\x.json',
    'mevzuat\\..\\gizli.json',
    'https://ornek.test/a.json',
    'http://ornek.test/a.json',
    'C:\\Windows\\a.json',
    'C:/Windows/a.json',
    '//ornek.test/a.json',
    'mevzuat/%2e%2e/gizli.json',
    '',
    null,
    5,
    'mevzuat/\u0000a.json',
  ];
  for (const dosya of guvensizler) {
    const hatalar = mevzuatIndexDogrula(gecerliIndex({ setler: [gecerliSet({ dosya })] }));
    assert.ok(
      hatalar.some((hata) => hata.includes('setler[0].dosya')),
      `dosya ${JSON.stringify(dosya)} reddedilmeliydi: ${JSON.stringify(hatalar)}`,
    );
  }

  for (const dosya of ['asgari-ucret.json', './mevzuat/2026/asgari-ucret.json', 'mevzuat\\2026\\asgari-ucret.json']) {
    assert.deepEqual(mevzuatIndexDogrula(gecerliIndex({ setler: [gecerliSet({ dosya })] })), [], dosya);
  }
});

test('mevzuatIndexDogrula ad, sha256, boyut ve set nesnesini denetler', () => {
  const durumlar = [
    [{ ad: 5 }, 'ad'],
    [{ sha256: 'a'.repeat(63) }, 'sha256'],
    [{ sha256: 'g'.repeat(64) }, 'sha256'],
    [{ sha256: null }, 'sha256'],
    [{ boyut: 0 }, 'boyut'],
    [{ boyut: -5 }, 'boyut'],
    [{ boyut: 1.2 }, 'boyut'],
    [{ boyut: '10' }, 'boyut'],
  ];
  for (const [ek, alan] of durumlar) {
    const hatalar = mevzuatIndexDogrula(gecerliIndex({ setler: [gecerliSet(ek)] }));
    assert.ok(
      hatalar.some((hata) => hata.includes(`setler[0].${alan}`)),
      `${JSON.stringify(ek)} için hata bekleniyordu: ${JSON.stringify(hatalar)}`,
    );
  }
  for (const set of [null, [], 'metin']) {
    const hatalar = mevzuatIndexDogrula(gecerliIndex({ setler: [set] }));
    assert.ok(hatalar.some((hata) => hata.includes('setler[0]')), JSON.stringify(hatalar));
  }
});

// --- mevzuatSetiDogrula ---

test('mevzuatSetiDogrula geçerli seti; boş kaynak_url, eksik aciklama ve ek alanlarla kabul eder', () => {
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet()), []);
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet(), 'asgari-ucret-2026'), []);
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet({ kaynak_url: '', aciklama: undefined })), []);
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet({ kaynak_url: 'http://ornek.test/kaynak' })), []);
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet({ yayim_tarihi: '2024-02-29' })), []);
  assert.deepEqual(mevzuatSetiDogrula({ ...gecerliSet(), surum: 99, bilinmeyen_alan: true }), []);
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet({ gecerlilik_baslangic: '2026-06-15', gecerlilik_bitis: '2026-06-15' })), []);

  const { aciklama: _aciklama, ...aciklamasiz } = gecerliSet();
  assert.deepEqual(mevzuatSetiDogrula(aciklamasiz), []);
});

test('mevzuatSetiDogrula verilen beklenenKod ile eşleşmeyen kodu reddeder', () => {
  const hatalar = mevzuatSetiDogrula(gecerliSet(), 'baska-kod');
  assert.equal(hatalar.length, 1);
  assert.match(hatalar[0], /^kod: beklenen/);
  assert.match(hatalar[0], /eşleşmiyor/);
});

test('mevzuatSetiDogrula alan türlerini, takvim tarihlerini ve tarih sırasını denetler', () => {
  const durumlar = [
    [{ ad: 5 }, /^ad:/],
    [{ kod: '' }, /^kod:/],
    [{ kod: 'gecersiz kod' }, /^kod:/],
    [{ gecerlilik_baslangic: '2026-02-30' }, /^gecerlilik_baslangic:/],
    [{ gecerlilik_bitis: '2026-13-01' }, /^gecerlilik_bitis:/],
    [{ gecerlilik_bitis: '2026-1-1' }, /^gecerlilik_bitis:/],
    [{ yayim_tarihi: '2026-02-29' }, /^yayim_tarihi:/],
    [{ yayim_tarihi: '2025-02-29' }, /^yayim_tarihi:/],
    [{ yayim_tarihi: 20251224 }, /^yayim_tarihi:/],
    [{ kaynak: null }, /^kaynak:/],
    [{ kaynak_url: 5 }, /^kaynak_url:/],
    [{ kaynak_url: 'ftp://ornek.test/a' }, /^kaynak_url:/],
    [{ kaynak_url: 'ornek.test/a' }, /^kaynak_url:/],
    [{ kaynak_url: '   ' }, /^kaynak_url:/],
    [{ aciklama: 5 }, /^aciklama:/],
    [{ aciklama: null }, /^aciklama:/],
  ];
  for (const [ek, beklenen] of durumlar) {
    const hatalar = mevzuatSetiDogrula(gecerliSet(ek));
    assert.ok(hatalar.some((hata) => beklenen.test(hata)), `${JSON.stringify(ek)} için hata bekleniyordu: ${JSON.stringify(hatalar)}`);
  }

  const ters = mevzuatSetiDogrula(gecerliSet({ gecerlilik_baslangic: '2026-12-31', gecerlilik_bitis: '2026-01-01' }));
  assert.ok(ters.some((hata) => hata.includes('sonra olamaz')), JSON.stringify(ters));

  assert.ok(mevzuatSetiDogrula(null).length > 0);
  assert.ok(mevzuatSetiDogrula([]).length > 0);
});

test('mevzuatSetiDogrula eksik zorunlu set alanlarını bildirir', () => {
  for (const alan of ['kod', 'ad', 'gecerlilik_baslangic', 'gecerlilik_bitis', 'yayim_tarihi', 'kaynak', 'kaynak_url', 'parametreler']) {
    const set = gecerliSet();
    delete set[alan];
    const hatalar = mevzuatSetiDogrula(set);
    assert.ok(hatalar.some((hata) => hata.startsWith(`${alan}:`)), `${alan} için hata bekleniyordu: ${JSON.stringify(hatalar)}`);
  }
});

test('mevzuatSetiDogrula parametrelerde boş nesneyi, string ve geçersiz sayı değerlerini reddeder', () => {
  const gecersizParametreler = [
    [{}, /^parametreler:/],
    [{ oran: '5' }, /^parametreler\.oran:/],
    [{ oran: -5 }, /^parametreler\.oran:/],
    [{ oran: -0.01 }, /^parametreler\.oran:/],
    [{ oran: NaN }, /^parametreler\.oran:/],
    [{ oran: Infinity }, /^parametreler\.oran:/],
    [{ oran: -Infinity }, /^parametreler\.oran:/],
    [{ oran: null }, /^parametreler\.oran:/],
    [{ oran: undefined }, /^parametreler\.oran:/],
    [{ oran: true }, /^parametreler\.oran:/],
    [{ oran: { deger: 1 } }, /^parametreler\.oran:/],
    [{ oran: [1] }, /^parametreler\.oran:/],
    [{ gecerli: 1, bozuk: '2' }, /^parametreler\.bozuk:/],
  ];
  for (const [parametreler, beklenen] of gecersizParametreler) {
    const hatalar = mevzuatSetiDogrula(gecerliSet({ parametreler }));
    assert.ok(hatalar.some((hata) => beklenen.test(hata)), `${JSON.stringify(parametreler)} için hata bekleniyordu: ${JSON.stringify(hatalar)}`);
  }
});

test('mevzuatSetiDogrula düz olmayan parametreler nesnesini reddeder; sıfır ve pozitif sonlu sayıları kabul eder', () => {
  for (const parametreler of [null, [], 'metin', 5, new Date(), Object.create({ oran: 1 })]) {
    const hatalar = mevzuatSetiDogrula(gecerliSet({ parametreler }));
    assert.ok(hatalar.some((hata) => hata.startsWith('parametreler:')), `reddedilmeliydi: ${String(parametreler)}`);
  }

  assert.deepEqual(mevzuatSetiDogrula(gecerliSet({ parametreler: { sifir: 0, oran: 0.5, tam: 3 } })), []);

  const sozluk = Object.create(null);
  sozluk.oran = 0.5;
  assert.deepEqual(mevzuatSetiDogrula(gecerliSet({ parametreler: sozluk })), []);
});

console.log(`\n${gecen} test geçti, ${kalan} test kaldı.`);
process.exitCode = kalan > 0 ? 1 : 0;
