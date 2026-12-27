# DMR-Personel

**Personel, puantaj, resmî ve gayrı resmî bordro yönetimi.** Yerel ağda çalışan, kurulumu kolay, tek sayfalık bir işletme uygulaması.

Tek çalışma zamanı bağımlılığı Express 5, veritabanı SQLite (`node:sqlite`). Derleme adımı, harici servis veya bulut hesabı gerekmez.

Depo: [github.com/msdemir79/DMR-Personel](https://github.com/msdemir79/DMR-Personel)

![Genel Bakış](docs/screenshots/02-genel-bakis.png)

## Öne çıkanlar

- **İki bordro türü:** Brüt maaş üzerinden SGK, gelir vergisi, damga vergisi ve BES hesaplayan **Resmî Bordro**; anlaşılan net maaş üzerinden çalışan **Gayrı Resmî Bordro**.
- **Güçlü resmî hesap motoru:** SGK tavanı yalnız prime esas kazancı sınırlar; gelir vergisi matrahı tavanlanmaz. Kümülatif gelir vergisi, asgari ücret gelir vergisi ve damga vergisi istisnaları, isteğe bağlı AGI, BES ve işveren maliyeti hesaplanır.
- **Kullanışlı puantaj ekranı:** Renk kodlu gün durumları, tek tıkla durum değiştirme, çift tıkla saat/not girişi, sabit personel sütunu, yalnız değişen personelin kaydedilmesi ve F2 kısayolu.
- **Dönem değiştirme güvenliği:** Kaydedilmemiş puantaj, ay/yıl değiştirilirken doğru (eski) döneme kaydedilir; yeni dönemin üzerine yazılmaz.
- **Gösterge panosu:** Dönemin çalışan/KPI özeti, iki bordro türünün toplamları, dönem kontrol listesi ve hızlı işlemler.
- **İzin, kıdem/ihbar, bordro kilidi, yazdırma ve bordro pusulası.**
- **Mobil uyumlu yeni arayüz:** Kenar menüsü, üst dönem/şube kontrolleri, kart tabanlı ekranlar, erişilebilir odak ve renkler.
- **Güvenlik:** `scrypt` parola özeti, HttpOnly oturum çerezi, 12 saatlik oturum süresi, kullanıcı silinince/yetkisi düşürülünce oturumun anında etkisizleşmesi, parola değişiminde diğer oturumların kapatılması, HTML kaçışı ve CSP başlığı.

## Ekran görüntüleri

| Puantaj | Resmî Bordro |
|---|---|
| ![Puantaj](docs/screenshots/04-puantaj.png) | ![Resmî bordro](docs/screenshots/06-bordro-resmi.png) |

| Gayrı Resmî Bordro | Mobil |
|---|---|
| ![Gayrı resmî bordro](docs/screenshots/05-bordro-gayri-resmi.png) | ![Mobil genel bakış](docs/screenshots/08-mobil-genel-bakis.png) |

> Ekran görüntülerindeki kişiler, tutarlar ve parametreler tamamen **örnek veridir**; `npm run gorsel` komutuyla üretilmiştir. Gerçek veri klasörünüzden alınmamıştır.

## Kurulum

Gereksinim: **Node.js 22.13 veya üzeri** (Node 24 LTS önerilir).

```bash
npm install
npm start
```

Sunucu varsayılan olarak `http://localhost:1510` adresini dinler. Windows'ta `start.bat` dosyasına çift tıklamak da yeterlidir.

İlk açılışta boş veritabanına bir yönetici hesabı oluşturulur:

| Kullanıcı adı | Parola |
|---|---|
| `admin` | `admin` |

**İlk girişten sonra “Parola Değiştir” ile parolayı mutlaka değiştirin.** Kullanıcı adları büyük/küçük harfe duyarlıdır.

### Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `1510` | HTTP portu |
| `DMR_DATA_DIR` | `./data` | `dmr.db` veritabanının tutulduğu klasör |
| `DMR_COOKIE_SECURE` | tanımsız | HTTPS arkasında `1` yapıldığında oturum çerezine `Secure` eklenir |

Uygulama `0.0.0.0` üzerinde dinler; varsayılan olarak düz HTTP kullanır. Güvenilmeyen ağlara açılacaksa HTTPS sonlandıran bir ters vekil (reverse proxy) arkasına alınmalıdır.

## Kullanım alanları

| Ekran | Ne yapar? |
|---|---|
| **Genel Bakış** | Seçili dönem/şube için çalışan sayıları, iki bordro türünün toplamı, ayar ve bordro durumu, hızlı eylemler |
| **Personel** | Arama, çalışan/işten ayrılan sekmeleri, sekmeli personel düzenleme formu (kimlik, çalışma, ücret, iletişim, not) |
| **Puantaj** | Aylık gün matrisi; `C,T,B,Y,S,U,M,D` kodları; eksik/FM1/FM2/bayram saatleri; özet sütunları; toplu kaydetme |
| **İzinler** | Yıllık izin bakiyesi ve dönemle kesişen izin kayıtları; izin eklendiğinde puantaja kod işleme |
| **Bordro** | Resmî/gayrı resmî profil seçimi, hesaplama, özet kartları, kilit açma/kapatma, ek ödeme-kesinti-avans, pusula yazdırma |
| **Kıdem / İhbar** | Seçilen tarihe göre kıdem ve ihbar tazminatı tahmini |
| **Ayarlar** | Firma/şube bilgileri, resmî bordro parametreleri, departmanlar, meslekler, kullanıcılar (yönetici) |

### Puantaj ipuçları

- Güne **tek tıklayınca** durum sırayla değişir: `C → T → B → Y → S → U → M → D → boş`.
- Güne **çift tıklayınca** gün durumu, eksik saat, FM1, FM2, bayram mesaisi ve not girebileceğiniz pencere açılır.
- Değişiklikler önce ekranda tutulur. **Kaydet (F2)** veya ekran değiştirme sırasında otomatik kayıt devreye girer.
- Kaydedilmiş bir bordro varsa puantaj kaydı mevcut profildeki bordroyu otomatik olarak yeniden hesaplar. Kilitli bordro satırları atlanır.
- Puantajda boş bırakılan günler maaştan otomatik düşülmez; yalnızca `U`, `M` ve ayara göre `D` günleri eksik gün sayılır. Hatalı/eksik girişe karşı ay sonunda kontrol edin.
- Hiç puantaj girilmemiş bir personelde resmî bordro prim günü 30 varsayılır; ay sonunda puantajı mutlaka kontrol edin.

## Bordro hesaplama yöntemi

### Resmî Bordro

1. **Brüt kazanç:** `brüt_maaş / gün bazı` üzerinden eksik gün, eksik saat ve mesai düzeltmeleriyle aylık hakediş hesaplanır; ek ödemeler eklenir.
2. **SGK matrahı:** `min(brüt kazanç, SGK tavanı)`. SGK işçi payı ve işsizlik işçi payı bu matrah üzerinden hesaplanır.
3. **Gelir vergisi matrahı:** `brüt kazanç − SGK işçi payı − işsizlik işçi payı`. SGK tavanı bu matrahı sınırlamaz.
4. **Kümülatif gelir vergisi:** Aynı personelin aynı yıldaki önceki resmî bordro satırlarındaki `gv_matrahi` toplamı esas alınarak dilimli vergi hesaplanır. Son vergi dilimi sınırsızdır. **Bu nedenle yılın aylarını Ocak'tan itibaren sırayla hesaplayın.**
5. **Asgari ücret istisnası:** Asgari ücretin aylık gelir vergisi matrahı ve kümülatif asgari matrah üzerinden hesaplanan vergi, gelir vergisinden düşülür. Damga vergisinde asgari ücret tutarına isabet eden kısım istisnadır.
6. **AGI (eski dönem):** Ayarlarda `agi_tutari` doluysa ve personel kartında “AGI dahil” işaretliyse, vergiden düşülecek tutar en fazla ödenecek gelir vergisi kadar uygulanır. Güncel mevzuatta kullanılmıyorsa boş/0 bırakın.
7. **BES:** `BES var` işaretli personelde SGK matrahı × BES oranı, asgari ücret × tavan oranıyla sınırlandırılarak netten düşülür.
8. **Net ve işveren maliyeti:** Net hak ediş; avans öncesi tutardır. Banka ödemesi = net − avans. İşveren maliyeti = brüt kazanç + işveren SGK payı (indirim sonrası) + işveren işsizlik payı.

Sonuçlar `bordro` tablosunda `gv_matrahi`, `asgari_gv_matrahi`, `gelir_vergisi_istisnasi`, `damga_vergisi_istisnasi`, `isveren_sgk`, `isveren_issizlik`, `isveren_maliyet` alanlarıyla birlikte saklanır.

> **Önemli:** Uygulama yasal oranları sabit kodlamaz. Asgari ücret, SGK tavanı, prim oranları, vergi dilimleri ve damga oranı her yıl değişir; Ayarlar ekranına o döneme ait güncel değerleri siz girmelisiniz. Uygulama bir mali müşavirlik/İK danışmanlığı hizmeti değildir; resmî bordro ve beyan öncesinde hesapları yetkili uzmanınıza doğrulatın.

### Gayrı Resmî Bordro

Bu tür, personel kartındaki **Net Maaş (gayrı resmî)** üzerinden çalışır. Gün/saat/mesai düzeltmeleri, ek ödeme, manuel kesinti ve avans uygulanır; **SGK, işsizlik, gelir vergisi, damga vergisi, BES ve işveren maliyeti hesaplanmaz.** Resmî bordro yerine kullanılamaz; resmî beyan ve yasal yükümlülükler için Resmî Bordro kullanılmalıdır.

### Dönem ve ayar sınırlaması

Ayarlar tek bir değer seti tutar. Farklı dönemlerin farklı resmî parametreleri varsa o döneme ait değerleri girip ilgili dönemi yeniden hesaplayın ve kilitleyin. Kümülatif vergi aynı yılın `bordro` satırlarından okunur; bir ayı değiştirdikten sonra sonraki ayları da yeniden hesaplamayı unutmayın.

## Veri, yedekleme ve güncelleme

- Veritabanı `data/dmr.db` dosyasıdır. Çalışırken `dmr.db-wal` ve `dmr.db-shm` eşlik dosyaları oluşabilir.
- **Yalnızca `dmr.db` dosyasını kopyalamayın.** Sunucuyu durdurup `data` klasörünün tamamını kopyalayın veya SQLite’ın çevrimiçi yedekleme (`VACUUM INTO` / backup API) yöntemini kullanın.
- `data/` klasörü Git tarafından yoksayılır. Gerçek personel verisi, TC kimlik numaraları, IBAN’lar, parola özetleri depoya eklenmez.
- Açılışta eski veritabanlarına yeni bordro kolonları otomatik eklenir (`PRAGMA user_version = 2`). Yine de büyük güncellemelerden önce yedek alın.
- Otomatik yedekleme ve denetim günlüğü bu sürümde yoktur.

## Testler

```bash
npm test                 # bordro motoru birim testleri (ağ/DB gerekmez)
npm run test:reconcile   # şablon karşılaştırması
npm run test:e2e         # uçtan uca API testleri — taze geçici veritabanı
npm run test:ui          # Chrome/Edge ile arayüz duman testi — taze geçici veritabanı
npm run test:all         # birim + şablon + uçtan uca
npm run gorsel           # UI testi + docs/screenshots görsellerini yeniden üretir
```

- E2E testleri gerçek veri klasörünüze **dokunmaz**; geçici klasörde sunucu başlatıp siler.
- UI testi Chrome veya Edge gerektirir. Tarayıcı otomatik bulunamazsa `CHROME_PATH` ortam değişkeniyle yol verin.
- UI testi kendi örnek verisini geçici veritabanına ekler; ekran görüntülerindeki kişi ve tutarlar bu örnek veridir.

## Proje yapısı

```text
server.js                 Express API, oturum ve yetki
db/index.js               SQLite bağlantısı, ayarlar, şema migrasyonu
db/schema.sql             Tablolar
lib/payroll.js            Resmî/gayrı resmî bordro, kıdem/ihbar
public/index.html         Uygulama iskeleti
public/app.js             Arayüz mantığı (vanilla JS)
public/styles.css         Tema ve mobil uyum
public/favicon.svg        Uygulama ikonu
test/                     Birim, E2E, şablon ve UI testleri
docs/screenshots/         README ekran görüntüleri
data/.gitkeep             Veri klasörü yer tutucusu (gerçek DB Git dışında)
```

## Sürüm

**v2.0.0** — DMR-Personel adıyla yenilenen arayüz, resmî ve gayrı resmî bordro profilleri, düzeltilmiş resmî bordro motoru, güvenli oturum yönetimi ve otomatik testler.

## Lisans

Bu depo `UNLICENSED` olarak işaretlenmiştir. Tüm hakları saklıdır.
