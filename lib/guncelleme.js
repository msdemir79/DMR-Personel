// DMR-Personel — imzalı GitHub güncelleme ve mevzuat manifestleri için saf yardımcılar.
// Yalnız Node.js standart kütüphanesini kullanır; ağ, dosya veya veritabanı erişimi yoktur.
import crypto from 'node:crypto';

export const VARSAYILAN_GUNCELLEME_TEMEL_URL = 'https://raw.githubusercontent.com/msdemir79/DMR-Personel/main/';

const TARIH_DESENI = /^(\d{4})-(\d{2})-(\d{2})$/;
const SHA256_DESENI = /^[0-9a-fA-F]{64}$/;
const KOD_DESENI = /^[A-Za-z0-9._-]+$/;
const URL_SEMASI_DESENI = /^[A-Za-z][A-Za-z0-9+.-]*:/;
// 64 baytlık Ed25519 imzasının standart, dolgulu base64 gösterimi (88 karakter).
const IMZA_BASE64_DESENI = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
// SemVer 2.0.0; baştaki isteğe bağlı v/V kabul edilir, build metadata sıralamayı etkilemez.
const SEMVER_DESENI = /^[vV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

function metinGosterimi(deger) {
  if (typeof deger === 'string') return deger;
  try {
    return String(deger);
  } catch {
    return typeof deger;
  }
}

function tarihGecerliMi(deger) {
  if (typeof deger !== 'string') return false;
  const eslesme = TARIH_DESENI.exec(deger);
  if (!eslesme) return false;
  const yil = Number(eslesme[1]);
  const ay = Number(eslesme[2]);
  const gun = Number(eslesme[3]);
  if (ay < 1 || ay > 12 || gun < 1) return false;
  const artikYil = yil % 4 === 0 && (yil % 100 !== 0 || yil % 400 === 0);
  const aylar = [31, artikYil ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return gun <= aylar[ay - 1];
}

function httpUrlMi(deger) {
  if (typeof deger !== 'string' || deger.length === 0) return false;
  if (/[\s\u0000-\u001f\u007f]/.test(deger) || deger.includes('\\')) return false;
  try {
    const adres = new URL(deger);
    return (adres.protocol === 'http:' || adres.protocol === 'https:') && adres.hostname.length > 0;
  } catch {
    return false;
  }
}

function pozitifTamSayiMi(deger) {
  return typeof deger === 'number' && Number.isInteger(deger) && deger > 0;
}

function kodGecerliMi(deger) {
  return typeof deger === 'string' && KOD_DESENI.test(deger);
}

function duzNesneMi(deger) {
  if (deger === null || typeof deger !== 'object') return false;
  const prototip = Object.getPrototypeOf(deger);
  return prototip === Object.prototype || prototip === null;
}

function guvenliGoreliYolMu(yol) {
  if (typeof yol !== 'string' || yol.length === 0) return false;
  if (/[\u0000-\u001f\u007f]/.test(yol)) return false;
  // Windows ayraçlarını URL yoluna çevir; iki biçim de kabul edilir.
  const normalize = yol.replaceAll('\\', '/');
  if (normalize.startsWith('/')) return false; // mutlak yol veya protokol-göreli URL
  if (URL_SEMASI_DESENI.test(normalize)) return false; // http(s):, file:, C: gibi şemalar
  if (normalize.includes('..')) return false;
  // URL çözümlemesi %2e%2e gibi kodlanmış nokta parçalarını da üst dizine çevirebilir.
  for (const parca of normalize.split('/')) {
    let cozulmus;
    try {
      cozulmus = decodeURIComponent(parca);
    } catch {
      return false;
    }
    if (cozulmus.includes('..') || cozulmus.includes('/') || cozulmus.includes('\\')) return false;
    if (/[\u0000-\u001f\u007f]/.test(cozulmus)) return false;
  }
  return true;
}

function semverGecerliMi(deger) {
  return typeof deger === 'string' && SEMVER_DESENI.test(deger);
}

function semverAyristir(surum) {
  const eslesme = typeof surum === 'string' ? SEMVER_DESENI.exec(surum) : null;
  if (!eslesme) throw new Error(`Geçersiz sürüm: ${metinGosterimi(surum)}`);
  return {
    ana: [BigInt(eslesme[1]), BigInt(eslesme[2]), BigInt(eslesme[3])],
    onSurum: eslesme[4] === undefined ? null : eslesme[4].split('.'),
  };
}

/**
 * Nesne anahtarlarını özyinelemeli olarak varsayılan `.sort()` sırasına koyan,
 * boşluksuz ve deterministik JSON metni üretir. Dizi sırasını korur; `undefined`
 * (ve JSON.stringify'ın atladığı diğer değerleri) nesne alanlarında atlar,
 * dizilerde `null` yazar. Hiçbir girdi için istisna fırlatmaz; döngüsel
 * başvuruları `null` ile temsil eder.
 */
export function kanonikJson(deger) {
  const gorulen = new WeakSet();

  const yaz = (deger, diziIcinde, toJsonCagir = true) => {
    try {
      if (deger === null) return 'null';
      const tip = typeof deger;
      if (tip === 'string' || tip === 'boolean') return JSON.stringify(deger);
      if (tip === 'number') return Number.isFinite(deger) ? JSON.stringify(deger) : 'null';
      if (tip !== 'object') return diziIcinde ? 'null' : undefined;

      if (toJsonCagir) {
        let toJson;
        try {
          toJson = deger.toJSON;
        } catch {
          return diziIcinde ? 'null' : undefined;
        }
        if (typeof toJson === 'function') {
          let donusum;
          try {
            donusum = toJson.call(deger);
          } catch {
            return diziIcinde ? 'null' : undefined;
          }
          return yaz(donusum, diziIcinde, false);
        }
      }

      if (deger instanceof Number || deger instanceof String || deger instanceof Boolean) {
        return yaz(deger.valueOf(), diziIcinde, false);
      }

      if (gorulen.has(deger)) return 'null';
      gorulen.add(deger);
      try {
        if (Array.isArray(deger)) {
          const parcalar = [];
          for (let i = 0; i < deger.length; i += 1) {
            let oge;
            try {
              oge = deger[i];
            } catch {
              oge = undefined;
            }
            parcalar.push(yaz(oge, true) ?? 'null');
          }
          return `[${parcalar.join(',')}]`;
        }

        const parcalar = [];
        const anahtarlar = Object.keys(deger).sort();
        for (const anahtar of anahtarlar) {
          let alanDegeri;
          try {
            alanDegeri = deger[anahtar];
          } catch {
            continue;
          }
          const yazilan = yaz(alanDegeri, false);
          if (yazilan === undefined) continue;
          parcalar.push(`${JSON.stringify(anahtar)}:${yazilan}`);
        }
        return `{${parcalar.join(',')}}`;
      } finally {
        gorulen.delete(deger);
      }
    } catch {
      return diziIcinde ? 'null' : undefined;
    }
  };

  try {
    return yaz(deger, false) ?? 'null';
  } catch {
    return 'null';
  }
}

/**
 * DMR-Personel manifest imzasını Ed25519 ile doğrular. İmzalanan metin, `veri`
 * nesnesinin `imza` alanı çıkarılmış hâlinin `kanonikJson` çıktısıdır. Geçersiz
 * girdi, imza veya anahtar için istisna fırlatmadan false döner.
 */
export function imzaDogrula(veri, imzaBase64, acikAnahtarPem) {
  try {
    if (typeof imzaBase64 !== 'string' || typeof acikAnahtarPem !== 'string') return false;
    if (!IMZA_BASE64_DESENI.test(imzaBase64)) return false;
    const imza = Buffer.from(imzaBase64, 'base64');
    if (imza.length !== 64) return false;

    let govde = veri;
    if (veri !== null && typeof veri === 'object' && !Array.isArray(veri)) {
      const { imza: _imza, ...imzaHaric } = veri;
      govde = imzaHaric;
    }
    const veriTamponu = Buffer.from(kanonikJson(govde), 'utf8');
    const anahtar = crypto.createPublicKey(acikAnahtarPem);
    if (anahtar.asymmetricKeyType !== 'ed25519') return false;
    return crypto.verify(null, veriTamponu, anahtar, imza);
  } catch {
    return false;
  }
}

/**
 * SemVer 2.0.0 sürümlerini karşılaştırır (`v`/`V` öneki kabul edilir; build
 * metadata sıralamada yok sayılır). Geçersiz sürümde `Geçersiz sürüm: ...` hatası atar.
 */
export function semverKarsilastir(a, b) {
  const x = semverAyristir(a);
  const y = semverAyristir(b);

  for (let i = 0; i < 3; i += 1) {
    if (x.ana[i] < y.ana[i]) return -1;
    if (x.ana[i] > y.ana[i]) return 1;
  }

  if (x.onSurum === null || y.onSurum === null) {
    if (x.onSurum === y.onSurum) return 0;
    return x.onSurum === null ? 1 : -1;
  }

  const ortakUzunluk = Math.min(x.onSurum.length, y.onSurum.length);
  for (let i = 0; i < ortakUzunluk; i += 1) {
    const xs = x.onSurum[i];
    const ys = y.onSurum[i];
    if (xs === ys) continue;
    const xSayi = /^\d+$/.test(xs);
    const ySayi = /^\d+$/.test(ys);
    if (xSayi && ySayi) {
      const xn = BigInt(xs);
      const yn = BigInt(ys);
      if (xn !== yn) return xn < yn ? -1 : 1;
      continue;
    }
    if (xSayi !== ySayi) return xSayi ? -1 : 1;
    return xs < ys ? -1 : 1;
  }
  if (x.onSurum.length === y.onSurum.length) return 0;
  return x.onSurum.length < y.onSurum.length ? -1 : 1;
}

/**
 * Temel URL ile göreli yolu tek slashla birleştirir. Göreli değer bir URL
 * şemasıyla başlıyorsa (tam URL) olduğu gibi döndürülür.
 */
export function urlBirlestir(temel, goreli) {
  if (typeof goreli === 'string' && URL_SEMASI_DESENI.test(goreli)) return goreli;
  const temelMetin = String(temel);
  const goreliMetin = String(goreli);
  return `${temelMetin.replace(/\/+$/, '')}/${goreliMetin.replace(/^\/+/, '')}`;
}

/** Uygulama güncelleme manifesti için hata mesajları dizisi döndürür. */
export function uygulamaManifestiDogrula(m) {
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return ['Manifest bir nesne olmalıdır.'];
  const hatalar = [];

  if (!semverGecerliMi(m.surum)) hatalar.push('surum: geçerli bir semver sürümü olmalıdır.');
  if (!httpUrlMi(m.dosya)) hatalar.push('dosya: http(s) mutlak bir URL olmalıdır.');
  if (!pozitifTamSayiMi(m.boyut)) hatalar.push('boyut: pozitif bir tam sayı olmalıdır.');
  if (typeof m.sha256 !== 'string' || !SHA256_DESENI.test(m.sha256)) {
    hatalar.push('sha256: 64 haneli onaltılık (hex) bir metin olmalıdır.');
  }
  if (typeof m.notlar !== 'string') hatalar.push('notlar: metin olmalıdır.');
  if (!tarihGecerliMi(m.yayin_tarihi)) {
    hatalar.push('yayin_tarihi: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.');
  }
  if (m.asgari_surum !== undefined && !semverGecerliMi(m.asgari_surum)) {
    hatalar.push('asgari_surum: geçerli bir semver sürümü olmalıdır.');
  }
  // imza / imza_algo bu doğrulamanın konusu değildir; imza ayrıca imzaDogrula ile denetlenir.
  return hatalar;
}

/** Mevzuat indeksi için hata mesajları dizisi döndürür. */
export function mevzuatIndexDogrula(index) {
  if (index === null || typeof index !== 'object' || Array.isArray(index)) {
    return ['Mevzuat indeksi bir nesne olmalıdır.'];
  }
  const hatalar = [];

  if (index.surum !== 1) hatalar.push('surum: 1 (sayı) olmalıdır.');
  if (!tarihGecerliMi(index.guncellenme_tarihi)) {
    hatalar.push('guncellenme_tarihi: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.');
  }
  if (!Array.isArray(index.setler)) {
    hatalar.push('setler: bir dizi olmalıdır.');
    return hatalar;
  }

  const gorulenKodlar = new Set();
  index.setler.forEach((set, sira) => {
    const onek = `setler[${sira}]`;
    if (set === null || typeof set !== 'object' || Array.isArray(set)) {
      hatalar.push(`${onek}: bir nesne olmalıdır.`);
      return;
    }

    const kod = set.kod;
    if (!kodGecerliMi(kod)) {
      hatalar.push(`${onek}.kod: boş olmayan bir metin olmalı ve yalnız A-Z, a-z, 0-9, ., _, - karakterlerini içermelidir.`);
    } else if (gorulenKodlar.has(kod)) {
      hatalar.push(`${onek}.kod: '${kod}' kodu birden fazla kez kullanılmış.`);
    } else {
      gorulenKodlar.add(kod);
    }

    if (typeof set.ad !== 'string') hatalar.push(`${onek}.ad: metin olmalıdır.`);

    const baslangic = set.gecerlilik_baslangic;
    const bitis = set.gecerlilik_bitis;
    const baslangicGecerli = tarihGecerliMi(baslangic);
    const bitisGecerli = tarihGecerliMi(bitis);
    if (!baslangicGecerli) {
      hatalar.push(`${onek}.gecerlilik_baslangic: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.`);
    }
    if (!bitisGecerli) {
      hatalar.push(`${onek}.gecerlilik_bitis: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.`);
    }
    if (baslangicGecerli && bitisGecerli && baslangic > bitis) {
      hatalar.push(`${onek}: gecerlilik_baslangic, gecerlilik_bitis tarihinden sonra olamaz.`);
    }

    if (!guvenliGoreliYolMu(set.dosya)) {
      hatalar.push(`${onek}.dosya: '..' içermeyen, göreli ve güvenli bir dosya yolu olmalıdır.`);
    }
    if (typeof set.sha256 !== 'string' || !SHA256_DESENI.test(set.sha256)) {
      hatalar.push(`${onek}.sha256: 64 haneli onaltılık (hex) bir metin olmalıdır.`);
    }
    if (!pozitifTamSayiMi(set.boyut)) {
      hatalar.push(`${onek}.boyut: pozitif bir tam sayı olmalıdır.`);
    }
  });

  return hatalar;
}

/**
 * Bir mevzuat seti belgesi için hata mesajları dizisi döndürür. Parametre
 * anahtarlarının anlam doğrulaması (hangi anahtarlar zorunlu, aralıkları ne)
 * bu yardımcının değil, çağıranın sorumluluğundadır.
 */
export function mevzuatSetiDogrula(set, beklenenKod) {
  if (set === null || typeof set !== 'object' || Array.isArray(set)) {
    return ['Mevzuat seti bir nesne olmalıdır.'];
  }
  const hatalar = [];

  if (!kodGecerliMi(set.kod)) {
    hatalar.push('kod: boş olmayan bir metin olmalı ve yalnız A-Z, a-z, 0-9, ., _, - karakterlerini içermelidir.');
  }
  if (beklenenKod !== undefined && set.kod !== beklenenKod) {
    hatalar.push(`kod: beklenen '${metinGosterimi(beklenenKod)}' değeriyle eşleşmiyor.`);
  }
  if (typeof set.ad !== 'string') hatalar.push('ad: metin olmalıdır.');

  const baslangic = set.gecerlilik_baslangic;
  const bitis = set.gecerlilik_bitis;
  const baslangicGecerli = tarihGecerliMi(baslangic);
  const bitisGecerli = tarihGecerliMi(bitis);
  if (!baslangicGecerli) {
    hatalar.push('gecerlilik_baslangic: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.');
  }
  if (!bitisGecerli) {
    hatalar.push('gecerlilik_bitis: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.');
  }
  if (baslangicGecerli && bitisGecerli && baslangic > bitis) {
    hatalar.push('gecerlilik_baslangic, gecerlilik_bitis tarihinden sonra olamaz.');
  }

  if (!tarihGecerliMi(set.yayim_tarihi)) {
    hatalar.push('yayim_tarihi: YYYY-MM-DD biçiminde geçerli bir tarih olmalıdır.');
  }
  if (typeof set.kaynak !== 'string') hatalar.push('kaynak: metin olmalıdır.');
  if (typeof set.kaynak_url !== 'string') {
    hatalar.push('kaynak_url: metin olmalıdır.');
  } else if (set.kaynak_url !== '' && !httpUrlMi(set.kaynak_url)) {
    hatalar.push('kaynak_url: boş ya da http(s) mutlak bir URL olmalıdır.');
  }
  if (set.aciklama !== undefined && typeof set.aciklama !== 'string') {
    hatalar.push('aciklama: metin olmalıdır.');
  }

  const parametreler = set.parametreler;
  if (!duzNesneMi(parametreler)) {
    hatalar.push('parametreler: boş olmayan düz bir nesne olmalıdır.');
  } else {
    const anahtarlar = Object.keys(parametreler);
    if (anahtarlar.length === 0) hatalar.push('parametreler: boş olmayan düz bir nesne olmalıdır.');
    for (const anahtar of anahtarlar) {
      let deger;
      try {
        deger = parametreler[anahtar];
      } catch {
        hatalar.push(`parametreler.${anahtar}: sonlu ve negatif olmayan bir sayı olmalıdır (metin değil).`);
        continue;
      }
      if (typeof deger !== 'number' || !Number.isFinite(deger) || deger < 0) {
        hatalar.push(`parametreler.${anahtar}: sonlu ve negatif olmayan bir sayı olmalıdır (metin değil).`);
      }
    }
  }

  return hatalar;
}

/** `imza` ve `imza_algo` alanlarını içermeyen sığ bir kopya döndürür. */
export function guncellemeImzasiCikar(veri) {
  if (veri === null || typeof veri !== 'object') return {};
  const kopya = Array.isArray(veri) ? [...veri] : { ...veri };
  delete kopya.imza;
  delete kopya.imza_algo;
  return kopya;
}
