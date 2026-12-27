# Yasal Parametre Yayını

DMR-Personel resmî bordro sabitlerini bu klasördeki imzalı JSON setlerinden alır. Yeni dönem geldiğinde uygulamanın yeni sürümünü yayınlamanız gerekmez; yeni bir set yayınlamanız yeterlidir. Kullanıcıların uygulaması GitHub'daki `mevzuat/index.json` dosyasını periyodik olarak denetler ve yeni seti bildirir. Set ancak yöneticinin incelemesi ve onayıyla uygulanır.

## Yeni set yayınlama

1. `mevzuat/ORNEK-set.json` dosyasını kopyalayıp `mevzuat/setler/2026-2.json` gibi bir adla kaydedin.
2. `kod`, `ad`, `gecerlilik_baslangic`, `gecerlilik_bitis`, `yayim_tarihi`, `kaynak`, `kaynak_url` ve `parametreler` alanlarını **resmî kaynaklardan doğrulanmış** güncel değerlerle doldurun.
3. Depodan şu komutu çalıştırın:

   ```powershell
   node tools\mevzuat-yayinla.mjs
   ```

   Betik tüm setleri şemaya ve aralık kurallarına göre doğrular, `mevzuat/index.json` dosyasını yeniden üretir ve Ed25519 ile imzalar.
4. Değişiklikleri GitHub `main` dalına gönderin. Uygulama bir sonraki denetimde (veya **Güncellemeler → Şimdi Denetle** ile hemen) yeni seti görür.

## Zorunlu parametre anahtarları

`asgari_ucret_brut_1`, `sgk_tavan_1`, `sgk_isci_oran`, `sgk_issizlik_oran`, `sgk_isveren_oran`, `isveren_issizlik_oran`, `damga_oran`, `vergi_dilimi_1`, `vergi_dilimi_oran_1`, `vergi_dilimi_2`, `vergi_dilimi_oran_2`, `vergi_dilimi_3`, `vergi_dilimi_oran_3`, `vergi_dilimi_oran_4`, `vergi_dilimi_4`, `vergi_dilimi_oran_5`, `kidem_tavan`.

Beş dilimli tarife için `vergi_dilimi_4` (4. dilim üst sınırı) ve `vergi_dilimi_oran_5` (5. dilim oranı) birlikte girilir. Dört dilimli eski setlerde bu iki alan boş bırakılabilir. İsteğe bağlı: `agi_tutari`, `bes_tavan_oran`, `sgk_indirim_oran`.

- Gelir vergisi tarifesi yıllıktır; altı aylık sette tarife değişmediyse aynı dilimleri tekrar yazın.
- Asgari ücret, SGK tavanı ve kıdem tavanı gibi dönem içinde değişen sabitler için yeni bir `gecerlilik_baslangic`/`gecerlilik_bitis` aralığı kullanın.
- `sgk_indirim_oran` sektöre ve teşvik şartına göre değişir (ör. 2026 imalat 5, imalat dışı uygun özel sektör 2, uygun değilse 0). Bu nedenle resmî setlerde opsiyoneldir; verilmezse Ayarlar ekranındaki manuel değer kullanılır.
- Setlerin geçerlilik aralıkları çakışmamalıdır. Yeni set uygulandığında çakışan eski etkin setler otomatik pasifleşir.
- Fazla mesai çarpanı, gün bazı, mazeret izni gibi şirket politikası ayarları bu dosyalara yazılmaz; bunlar Ayarlar ekranında kalır.
- `ORNEK-set.json` yalnızca şablondur ve `setler/` klasöründe olmadığı için yayınlanmaz.

## İmza anahtarı

Yayınlama betiği özel anahtarı `%USERPROFILE%\.dmr-personel\guncelleme-imzalama-anahtari.pem` dosyasından okur. Bu dosyayı **GitHub'a yüklemeyin**, yedeğini güvenli tutun. Farklı bir yol kullanmak için `DMR_IMZA_ANAHTARI` ortam değişkenini ayarlayın. Uygulamadaki açık anahtar `assets/guncelleme-acik-anahtar.pem` dosyasındadır.
