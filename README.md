# DMR-Personel

**Personel, puantaj, resmî ve gayrı resmî bordro yönetimi.** Yerel ağda çalışan, kurulumu kolay, tek sayfalık bir işletme uygulaması.

Sunucu Express 5, veritabanı SQLite (`node:sqlite`) kullanır; raporlar ExcelJS ve PDFKit ile üretilir. Derleme adımı, harici servis veya bulut hesabı gerekmez.

Depo: [github.com/msdemir79/DMR-Personel](https://github.com/msdemir79/DMR-Personel)

![Genel Bakış](docs/screenshots/02-genel-bakis.png)

## Öne çıkanlar

- **İki bordro türü:** Brüt maaş üzerinden SGK, gelir vergisi, damga vergisi ve BES hesaplayan **Resmî Bordro**; anlaşılan net maaş üzerinden çalışan **Gayrı Resmî Bordro**.
- **Güçlü resmî hesap motoru:** SGK tavanı yalnız prime esas kazancı sınırlar; gelir vergisi matrahı tavanlanmaz. Kümülatif gelir vergisi, asgari ücret gelir vergisi ve damga vergisi istisnaları, isteğe bağlı AGI, BES ve işveren maliyeti hesaplanır.
- **Kullanışlı puantaj ekranı:** Renk kodlu gün durumları, tek tıkla durum değiştirme, çift tıkla saat/not girişi, sabit personel sütunu, yalnız değişen personelin kaydedilmesi ve F2 kısayolu.
- **Puantaj hızlı işlemleri:** Satır seçimi, sağ tık menüsü, “İş günlerini doldur”, “Boşları C yap”, seçili/bu/tüm personel için “geldi yap” ve “temizle”.
- **Raporlar:** Puantaj, bordro, personel ve izin listeleri için CSV, Excel ve PDF dışa aktarma. Excel puantaj raporu gün gün matrisi, PDF puantaj raporu özet tabloyu içerir.
- **Personel detayı:** Ücret geçmişi, izin kayıtları, aylık puantaj özeti ve resmî/gayrı resmî bordronun yan yana karşılaştırması.
- **İzin onay akışı:** Tekli/toplu izin talepleri yönetici onayına düşer; onay ekranında seçilerek onaylanır ya da reddedilir. Onaylanan izin puantaja işlenir; izin devri (önceki yıldan kalan günler) desteklenir.
- **Güncellemeler:** Uygulama, GitHub’daki Ed25519 imzalı bildirimi denetler. Kullanıcı isterse yeni sürümü indirir, SHA-256 ile doğrular, sunucuyu kapatıp markalı splash/progress penceresiyle sessiz kurulumu çalıştırır ve yeni sürümü yeniden başlatır. Taşınabilir sürüm yalnız bildirilir.
- **Yasal parametre setleri:** Vergi dilimleri, SGK tavanı, asgari ücret, damga vergisi ve kıdem tavanı gibi resmî sabitler etkin tarihli, imzalı JSON setleri hâlinde GitHub’dan alınır. Yeni setler uygulamaya bildirilir; yönetici önizleyip onaylar. Eski bordro satırları hangi setle hesaplandığını taşır ve kendiliğinden değişmez.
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

| Personel Detayı | İzin Onayları |
|---|---|
| ![Personel detayı](docs/screenshots/09-personel-detayi.png) | ![İzin onayları](docs/screenshots/10-izin-onaylari.png) |

![Puantaj sağ tık menüsü](docs/screenshots/11-sag-tik-menusu.png)

| İzinler | İzin Devri / Aktarımı |
|---|---|
| ![İzinler](docs/screenshots/12-izinler.png) | ![İzin devri](docs/screenshots/13-izin-devri.png) |

| Güncellemeler | Yasal Parametre Önizlemesi |
|---|---|
| ![Güncellemeler](docs/screenshots/14-guncellemeler.png) | ![Yasal parametre önizlemesi](docs/screenshots/15-yasal-set-onizleme.png) |

> Ekran görüntülerindeki kişiler, tutarlar ve parametreler tamamen **örnek veridir**; `npm run gorsel` komutuyla üretilmiştir. Gerçek veri klasörünüzden alınmamıştır.

## Windows kurulumu (son kullanıcı)

En kolay yol hazır kurulum paketidir. Node.js kurmanız veya komut çalıştırmanız gerekmez; Node 24 çalışma zamanı, bağımlılıklar ve PDF yazı tipleri pakete dahildir.

1. [GitHub Releases](https://github.com/msdemir79/DMR-Personel/releases/latest) sayfasından **DMR-Personel-Setup-2.2.0.exe** dosyasını indirin.
2. Kurulum dosyasını çift tıklayıp sihirbazı izleyin. Yönetici (UAC) izni gerekmez; kurulum kullanıcı klasörüne yapılır.
3. İsterseniz “Masaüstünde kısayol oluştur” ve “Windows açılışında arka planda başlat” seçeneklerini işaretleyin.
4. Kurulum sonunda **DMR-Personel** açılır; tarayıcıda `http://localhost:1510` adresi gelir. Görev çubuğunun sağ tarafındaki sistem tepsisinde DMR-Personel simgesi görünür.

Sistem tepsisi simgesine sağ tıklayarak: **DMR-Personel'i Aç**, **Veri Klasörünü Aç**, **Sunucu Günlüğünü Aç** ve **Sunucuyu Durdur ve Çık** işlemlerini yapabilirsiniz. 1510 portu başka bir uygulama tarafından kullanılıyorsa başlatıcı 1511–1599 arasındaki ilk boş portu seçer; tarayıcı o adrese yönlendirilir.

- **Kurulum klasörü:** `%LOCALAPPDATA%\Programs\DMR-Personel`
- **Veriler ve veritabanı:** `%LOCALAPPDATA%\DMR-Personel\data\dmr.db`
- **Günlük:** `%LOCALAPPDATA%\DMR-Personel\logs\server.log`
- **Kaldırma:** Başlangıç menüsündeki “DMR-Personel'yi Kaldır” veya Windows Ayarlar → Uygulamalar. Kaldırma verilerinizi silmez; verileri de silmek için yukarıdaki veri klasörünü elle silin. Kaldırmadan önce tepsi menüsünden sunucuyu durdurun.
- Kurulum dosyası dijital olarak imzalanmamıştır; Windows SmartScreen ilk çalıştırmada “Daha fazla bilgi → Yine de çalıştır” isteyebilir. Dosyanın SHA-256 özetini GitHub sürüm notlarındaki `SHA256SUMS.txt` ile karşılaştırabilirsiniz.

### Taşınabilir ZIP

Kurulum yapmadan denemek için aynı sürümün **DMR-Personel-Portable-2.2.0.zip** dosyasını indirip bir klasöre çıkarın ve `DMR-Personel.exe` dosyasını çalıştırın. Bu sürümde veritabanı uygulamanın yanındaki `data` klasöründe tutulur (`portable.flag`). ZIP içinde `PORTABLE-OKU.txt` dosyası vardır.

### Kurulum paketini kendiniz üretmek

`installer\build.ps1` betiği Windows başlatıcıyı derler, Inno Setup 6 ile kurulum EXE'sini ve taşınabilir ZIP'i üretir:

```powershell
winget install --id JRSoftware.InnoSetup -e   # yalnızca geliştirici makinesinde bir kez
.\installer\build.ps1                          # testleri çalıştırır, dist\ altına paketleri yazar
```

Çıktılar `dist\DMR-Personel-Setup-<sürüm>.exe`, `dist\DMR-Personel-Portable-<sürüm>.zip` ve `dist\SHA256SUMS.txt` olur. `dist/` Git tarafından yoksayılır. Gerekenler: Node.js 22.13+, .NET Framework 4.x `csc.exe` ve Inno Setup 6. `-SkipTests`, `-SkipPortable`, `-SkipInstaller` seçenekleri kullanılabilir.

## Güncelleme ve yasal parametreler

### Uygulama güncellemesi

Sunucu açılışta ve 6 saatte bir GitHub’daki `guncellemeler/app.json` bildirimini arka planda denetler; kontrol asla açılışı engellemez. Yeni sürüm varsa Genel Bakış ekranında ve **Güncellemeler** menüsünde rozetle bildirilir. Kullanıcı **Güncellemeleri İndir** dediğinde:

1. Setup dosyası `%LOCALAPPDATA%\DMR-Personel\updates` klasörüne indirilir; ilerleme yüzdesi arayüzde gösterilir.
2. Dosya boyutu ve SHA-256 özeti, imzalı bildirimdeki değerlerle karşılaştırılır. Uyuşmazsa dosya kurulmaz.
3. **Kur ve Yeniden Başlat** onayından sonra güncelleyici geçici bir kopyadan açılır; eski sunucu ve tepsi uygulaması kapanır.
4. Markalı güncelleme penceresi “Kuruluyor…” durumunu ve hareketli ilerleme çubuğunu gösterirken Inno Setup `/VERYSILENT` ile arka planda çalışır. Masaüstü kısayolu ve başlangıçta otomatik başlatma tercihleri korunur.
5. Kurulum başarılıysa yeni sürüm başlatılır; değilse hata günlüğü gösterilir ve uygulama yeniden açılmaya çalışılır.

- Uygulama güncellemesini yalnız sunucu bilgisayarındaki yönetici başlatabilir; yerel ağdaki diğer kullanıcılar sadece bildirimi görür. Güncelleme sırasında diğer oturumlar kısa süreli kesilebilir.
- Güncelleme bildirimi Ed25519 ile imzalanır; açık anahtar `assets/guncelleme-acik-anahtar.pem` dosyasındadır. Yayınlarken imza özel anahtarınızı GitHub’a koymayın (aşağıya bakın).
- Taşınabilir ZIP sürümü kendini değiştirmez; yeni sürüm bildirilir. Kurulu güncelleme sistemi **v2.2.0’dan itibaren** çalışır. v2.1.1 ve öncesindeki bir kurulumun v2.2.0’a geçişi bir kez Setup dosyasıyla yapılır.
- Ayarlar ekranında güncelleme denetimi olmadığından “Şimdi Denetle” düğmesi **Güncellemeler** ekranındadır.

### Yasal parametre setleri

Yasal sabitler Ayarlar ekranındaki elle girilen değerlerden ayrıdır. Her set bir `gecerlilik_baslangic`–`gecerlilik_bitis` aralığı taşır ve şu anahtarları içerir: asgari ücret brüt, SGK tavanı, SGK/işsizlik oranları (işçi-işveren), gelir vergisi dilimleri ve oranları (beş dilimli tarifede 4. üst sınır ve 5. oran dâhil), damga vergisi oranı, kıdem tavanı; isteğe bağlı AGI, BES tavan oranı ve işveren SGK indirim puanı. Fazla mesai çarpanı, gün bazı, mazeret izni gibi şirket politikası ayarları bu setlere girmez.

- **İlk kurulum:** Resmî bordro için yasal set yoksa Genel Bakış ve Bordro ekranında **Yasal Sabitleri GitHub’dan Al** yönlendirmesi çıkar. Güncellemeler ekranındaki “Şimdi Denetle” ile yayınlanmış setler listelenir.
- **Önizleme ve onay:** Yönetici bir setin adını, kaynak bağlantısını, geçerlilik aralığını ve önceki sete göre değişen tüm değerleri görür. **Onayla ve Uygula** demeden hiçbir yasal değer değişmez. Normal kullanıcılar yalnızca “yeni set yayınlandı” bildirimini görür.
- **Etkin tarih:** Örneğin Temmuz 2026 bordrosu, `2026-07-01` ile başlayan seti kullanır; Ocak–Haziran bordrosu önceki sette kalır. Her bordro satırında kullanılan `mevzuat_kodu` saklanır. Kilitli bordro yeniden hesaplanmaz; yeni set sonradan geldiyse açık bordro dönemleri için önizleme sonrası “Maaş Hesapla” ile yeniden hesaplama yapılmalıdır.
- **Yeni set bildirimi:** Yeni bir yasal JSON GitHub’a eklendiğinde uygulama bir sonraki denetimde bunu uygulama güncellemesi gibi bildirir; set yönetici onayından sonra etkinleşir. Pasifleşen eski setler listede kalır.
- **Yayınlama:** `mevzuat/setler/` altına gerçek resmî değerleri içeren JSON dosyasını ekleyin, `mevzuat/ORNEK-set.json` şablonunu kullanın ve `node tools\mevzuat-yayinla.mjs` ile imzalı `mevzuat/index.json` dosyasını üretin. Ayrıntılar [mevzuat/README.md](mevzuat/README.md) içindedir.
- **2026 setleri:** Depoda `2026-1` (Ocak–Haziran) ve `2026-2` (Temmuz–Aralık) resmî değerleriyle hazırlanmıştır; kaynak bağlantıları set dosyalarındadır. 2026 gelir vergisi tarifesi beş dilimlidir (%15, %20, %27, %35, %40; son sınır 5.300.000 TL). İşveren SGK indirim puanı sektöre/teşvik şartına göre değiştiği için setlerde yoktur; uyguladıktan sonra **Ayarlar → İşveren SGK payı indirimi** alanını işletmenize göre kontrol edin (imalat 5, imalat dışı uygun özel sektör 2, uygun değilse 0). Resmî değerleri yayına almadan önce mali müşavirinizle doğrulamanız önerilir.
- **Yayın anahtarı:** Manifest imzası için Ed25519 özel anahtarı `%USERPROFILE%\.dmr-personel\guncelleme-imzalama-anahtari.pem` konumundadır; Git deposuna eklenmez. Bu dosyayı güvenli biçimde yedekleyin. Başka bir yol için `DMR_IMZA_ANAHTARI` kullanılabilir. Uygulama bildirimleri `tools/guncelleme-hazirla.mjs` ile imzalanır.
- **Uygulama sürümü bildirimi:** Bir release hazırlanırken `dist\DMR-Personel-Setup-<sürüm>.exe` üretildikten sonra `node tools\guncelleme-hazirla.mjs` komutu `guncellemeler/app.json` dosyasını boyut, SHA-256, sürüm notları ve imzayla günceller. Bu dosya GitHub’a gönderildikten sonra Setup dosyası da aynı sürüm etiketiyle Releases’a yüklenmelidir.

## Geliştirici kurulumu

Gereksinim: **Node.js 22.13 veya üzeri** (Node 24 LTS önerilir).

```bash
npm install
npm start
```

Sunucu varsayılan olarak `http://localhost:1510` adresini dinler. Windows'ta `start.bat` dosyasına çift tıklamak da yeterlidir.

İlk açılışta boş veritabanına bir yönetici hesabı oluşturulur (kurulum paketiyle de aynı):

| Kullanıcı adı | Parola |
|---|---|
| `admin` | `admin` |

**İlk girişten sonra “Parola Değiştir” ile parolayı mutlaka değiştirin.** Kullanıcı adları büyük/küçük harfe duyarlıdır.

### Ortam değişkenleri

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `1510` | HTTP portu |
| `DMR_HOST` | `0.0.0.0` | Sunucunun dinleyeceği adres (`127.0.0.1` yalnız bu bilgisayar için) |
| `DMR_DATA_DIR` | `./data` | `dmr.db` veritabanının tutulduğu klasör |
| `DMR_COOKIE_SECURE` | tanımsız | HTTPS arkasında `1` yapıldığında oturum çerezine `Secure` eklenir |
| `DMR_GUNCELLEME_URL` | GitHub `main` ham adresi | Güncelleme ve mevzuat bildirimlerinin taban URL’si (test/geliştirme) |
| `DMR_OTOMATIK_GUNCELLEME` | `1` | `0` yapılırsa yalnız elle denetim yapılır |
| `DMR_GUNCELLEME_KAPALI` | tanımsız | `1` yapılırsa güncelleme/mevzuat özelliği tamamen kapanır |
| `DMR_IMZA_ACIK_ANAHTARI` | gömülü açık anahtar | Test/geliştirme için farklı Ed25519 açık anahtar dosyası |

Uygulama `0.0.0.0` üzerinde dinler; varsayılan olarak düz HTTP kullanır. Güvenilmeyen ağlara açılacaksa HTTPS sonlandıran bir ters vekil (reverse proxy) arkasına alınmalıdır.

## Kullanım alanları

| Ekran | Ne yapar? |
|---|---|
| **Genel Bakış** | Seçili dönem/şube için çalışan sayıları, iki bordro türünün toplamı, ayar ve bordro durumu, hızlı eylemler |
| **Personel** | Arama, çalışan/işten ayrılan sekmeleri, CSV/Excel dışa aktarma; satıra tıklayınca personel detay sayfası |
| **Personel Detayı** | Ücret geçmişi (otomatik + manuel kayıt), izin kayıtları, bu ay puantaj özeti, resmî/gayrı resmî bordro karşılaştırması |
| **Puantaj** | Aylık gün matrisi; `C,T,B,Y,S,U,M,D` kodları; eksik/FM1/FM2/bayram saatleri; hızlı doldurma; sağ tık menüsü; CSV/Excel/PDF |
| **İzinler** | Yıllık izin bakiyesi (standart + devir + ek hak), bekleyen günler, izin kayıtları; tekli/toplu izin talebi; izin devri; CSV/Excel |
| **İzin Onayları** | Yöneticinin bekleyen talepleri inceleme, seçili talepleri toplu onaylama/reddetme ekranı (yalnız yönetici) |
| **Bordro** | Resmî/gayrı resmî profil seçimi, hesaplama, özet kartları, kilit açma/kapatma, ek ödeme-kesinti-avans, pusula yazdırma; CSV/Excel/PDF |
| **Güncellemeler** | Uygulama sürümünü denetleme, ilerlemeli indirme, SHA-256 doğrulama, onaylı kurulum; yasal parametre setlerini listeleme, önizleme ve uygulama |
| **Kıdem / İhbar** | Seçilen tarihe göre kıdem ve ihbar tazminatı tahmini |
| **Ayarlar** | Firma/şube bilgileri, resmî bordro parametreleri, departmanlar, meslekler, kullanıcılar (yönetici) |

### Puantaj ipuçları

- Güne **tek tıklayınca** durum sırayla değişir: `C → T → B → Y → S → U → M → D → boş`.
- Güne **çift tıklayınca** gün durumu, eksik saat, FM1, FM2, bayram mesaisi ve not girebileceğiniz pencere açılır.
- Değişiklikler önce ekranda tutulur. **Kaydet (F2)** veya ekran değiştirme sırasında otomatik kayıt devreye girer.
- Kaydedilmiş bir bordro varsa puantaj kaydı mevcut profildeki bordroyu otomatik olarak yeniden hesaplar. Kilitli bordro satırları atlanır.
- Puantajda boş bırakılan günler maaştan otomatik düşülmez; yalnızca `U`, `M` ve ayara göre `D` günleri eksik gün sayılır. Hatalı/eksik girişe karşı ay sonunda kontrol edin.
- Hiç puantaj girilmemiş bir personelde resmî bordro prim günü 30 varsayılır; ay sonunda puantajı mutlaka kontrol edin.

### Puantaj hızlı işlemleri ve sağ tık menüsü

- **Seçim:** Her personelin adının solundaki kutuyu işaretleyin. Başlıktaki kutu tüm personeli seçer. Seçili personel sayısı özet çiplerinde görünür.
- **İş günlerini doldur:** Tüm personelin boş hafta içi günlerini `C`, boş hafta sonu günlerini `T` yapar. Dolu günlere dokunmaz.
- **Boşları C yap:** Hangi gün olduğuna bakmadan tüm boş hücreleri `C` yapar.
- **Sağ tık menüsü:** Bir gün hücresine veya personel satırına sağ tıklayın:
  - **Bu personeli geldi yap / temizle** — yalnız sağ tıklanan personel.
  - **Seçili personeli geldi yap / temizle** — yalnız işaretli personeller (seçim yoksa seçenek devre dışıdır).
  - **Tümünü geldi yap / temizle** — dönemdeki tüm personel.
  - “Geldi yap” hafta içini `C`, hafta sonunu `T` yapar; saat ve notları korur. “Temizle” tüm günleri, saatleri ve notları siler (onay ister). İşlemler önce ekranda tutulur; **Kaydet (F2)** ile kalıcı olur.
- **Toplu izin:** Puantaj veya İzinler ekranından birden fazla personel seçip aynı tarih aralığı için toplu izin talebi oluşturun. Talepler yönetici onayına düşer.
- **Dışa aktarma:** Puantaj ekranındaki CSV/Excel/PDF düğmeleri sunucudan indirilebilir dosya üretir. Excel/CSV gün gün matrisi ve özet sütunlarını; PDF ise okunabilir bir özet tabloyu içerir.

### İzin onay akışı

1. Kullanıcı **İzin Talebi** veya **Toplu İzin** oluşturur. Talep `Onay bekliyor` durumundadır; puantajı ve izin bakiyesinin kullanılan kısmını değiştirmez. Bekleyen günler bakiyede ayrı sütunda görünür.
2. Yönetici kenar menüdeki **İzin Onayları** ekranında talepleri inceler; satırdaki **Onayla / Reddet** veya üstteki **Seçilenleri Onayla / Reddet** düğmesini kullanır. Menüde bekleyen talep sayısı rozet olarak görünür.
3. Onaylanan izin, ilgili tarih aralığındaki uygun puantaj günlerine tür kodunu işler ve yıllık izin bakiyesinden düşer; mevcut bordro varsa yeniden hesaplanır. Reddedilen izin puantajı değiştirmez.
4. Onaylanmış veya reddedilmiş bir kaydı yalnız yönetici silebilir. Normal kullanıcı yalnız kendi bekleyen talebini geri çekebilir.

### İzin devri / aktarımı

Yönetici, İzinler ekranındaki **İzin Devri** düğmesiyle önceki yıldan kalan günleri yeni yıla devredebilir. Pencerede her personel için önceki yıl kalanı, devredilecek gün ve ek hak alanları bulunur. Kaydedilen devir/ek günler yalnızca seçilen yılın toplam hakkına eklenir (`izin_hak` tablosu). Standart yıllık hak `Ayarlar → yıllık_izin_gun` değerinden gelir.

### Ücret geçmişi ve bordro karşılaştırması

- Personel listesinde bir satıra tıklayın: **Personel Detayı** açılır.
- Personel kartındaki net/brüt maaş değiştirildiğinde tarih, eski/yeni tutar ve kaynak bilgisiyle **ücret geçmişine** otomatik kayıt eklenir. “Ücret Kaydı Ekle” ile geçmişe elle kayıt eklenebilir; bu işlem personel kartındaki güncel maaşı değiştirmez.
- Detaydaki **Bordro Karşılaştırması** aynı personel ve dönem için Resmî Bordro ile Gayrı Resmî Bordroyu yan yana gösterir. Her iki tarafın avans öncesi toplam neti ve farkı hesaplanır; eksik profil varsa sayfadan o tür için hesaplama başlatılabilir.
- Ücret geçmişi kayıtları `ucret_gecmisi`, personel detayı ise mevcut tablolarla birlikte `ucret-gecmisi` ve `karsilastir` uçlarından beslenir.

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
- Açılışta eski veritabanlarına yeni bordro/izin kolonları ve `ucret_gecmisi`, `izin_hak` tabloları otomatik eklenir (`PRAGMA user_version = 3`). Bu sürümden önceki izin kayıtları `onaylandi` kabul edilir; mevcut personelin ücreti için başlangıç geçmiş kaydı üretilir. Yine de büyük güncellemelerden önce yedek alın.
- Otomatik yedekleme ve denetim günlüğü bu sürümde yoktur.

## Testler

```bash
npm test                 # bordro motoru + rapor üretici testleri (ağ/DB gerekmez)
npm run test:rapor       # CSV / Excel / PDF çıktı doğrulaması
npm run test:reconcile   # şablon karşılaştırması
npm run test:e2e         # uçtan uca API testleri — taze geçici veritabanı
npm run test:ui          # Chrome/Edge ile arayüz duman testi — taze geçici veritabanı
npm run test:guncelleme  # imza, manifest ve set doğrulama birim testleri
npm run test:guncelleme-e2e # sahte imzalı GitHub sunucusuyla güncelleme/mevzuat API testi
npm run test:guncelleme-ui  # Güncellemeler ekranı tarayıcı testi
npm run test:all         # birim + rapor + şablon + uçtan uca
npm run gorsel           # UI + güncelleme UI testleri ve docs/screenshots görselleri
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
lib/rapor.js              CSV, Excel (ExcelJS) ve PDF (PDFKit) rapor üreticileri
lib/guncelleme.js         İmza doğrulama, semver ve manifest/şema kontrolleri
lib/mevzuat.js            Etkin tarihli yasal set seçimi ve parametre doğrulama
assets/fonts/             PDF gömülü DejaVu Sans yazı tipleri ve lisansı
assets/guncelleme-acik-anahtar.pem  Güncelleme/mevzuat imza açık anahtarı
guncellemeler/            İmzalı uygulama güncelleme bildirimi ve sürüm notları
mevzuat/                  Yasal parametre setleri, imzalı dizin ve yayınlama notları
tools/                    Mevzuat/güncelleme yayınlama ve imzalama betikleri
public/index.html         Uygulama iskeleti
public/app.js             Arayüz mantığı (vanilla JS)
public/styles.css         Tema ve mobil uyum
public/favicon.svg        Uygulama ikonu
installer/                Windows kurulum dosyası, tepsi başlatıcısı, güncelleme penceresi ve derleme betiği
assets/licenses/          Node.js lisans metni
test/                     Birim, E2E, şablon ve UI testleri
docs/screenshots/         README ekran görüntüleri
data/.gitkeep             Veri klasörü yer tutucusu (gerçek DB Git dışında)
```

## Sürüm

**v2.2.0** — İmzalı güncelleme denetimi, kullanıcı onaylı indirme/kurulum, markalı splash + ilerleme çubuğu, etkin tarihli yasal parametre setleri, GitHub’dan ilk kurulumda yasal sabit alma ve yeni set bildirimleri.

**v2.1.1** — Windows kurulum paketi (Inno Setup), sistem tepsisi başlatıcısı ve taşınabilir ZIP; Node.js çalışma zamanı pakete dahil.

**v2.1.0** — Puantaj hızlı işlemleri, sağ tık menüsü, toplu izin, izin devri, yönetici izin onay ekranı, personel detay sayfası, ücret geçmişi, resmî/gayrı resmî bordro karşılaştırması ve CSV/Excel/PDF raporları.

## Lisans

Bu depo `UNLICENSED` olarak işaretlenmiştir. Tüm hakları saklıdır.

PDF raporlarında gömülü olarak kullanılan DejaVu Sans yazı tipleri kendi açık kaynak lisansına tabidir; lisans metni `assets/fonts/DejaVu-LICENSE.txt` dosyasındadır.
