![Udemy Türkçe Altyazı](docs/gorseller/kapak.png)

Türkçe altyazısı olmayan Udemy derslerinde İngilizce altyazıyı Türkçeye çevirip videonun üstünde gösteren ücretsiz Chrome eklentisi. Hesap açman gerekmez, kurunca çalışır.

### [⬇️ Son sürümü indir (zip)](../../releases/latest/download/udemy-turkce-altyazi.zip)

[Kurulum](#kurulum) · [Ayrıntılı rehber](docs/REHBER.md) · [Sorun bildir](../../issues)

![Tanıtım videosu: eklenti açılınca İngilizce altyazının yerine Türkçesi gelir](docs/gorseller/tanitim.webp)

Sesli hâli için [videoyu indir](docs/tanitim.mp4?raw=true) (MP4, 7 MB).

## Neler yapar?

İngilizce bir kelimenin üstüne gelince video durur ve anlamı çıkar. İmleci çekince video sürer.

![Kelimenin üstüne gelince video durur, anlam kartı açılır; imleç çekilince video sürer](docs/gorseller/demo.gif)

| Yalnızca Türkçe | Türkçe + İngilizce |
| --- | --- |
| ![Videoda yalnızca Türkçe altyazı](docs/gorseller/turkce.webp) | ![Üstte İngilizce, altta Türkçe altyazı](docs/gorseller/cift.webp) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/gorseller/menu-koyu.webp" />
  <img align="right" width="300" src="docs/gorseller/menu.webp" alt="Eklentinin menüsü: görünüm, altyazı hızı, çeviren, yazı boyutu ve arka plan opaklığı" />
</picture>

- **Kelimenin anlamı:** Kartta kelimenin o cümledeki anlamı, bir örnek kullanım ve diğer anlamları yazar.
- **Kelime listesi:** Öğrenmek istediğin kelimeyi, geçtiği cümleyle birlikte saklarsın.
- **Okunabilir hız:** Çok hızlı geçen kısa satırları birleştirip ekranda daha uzun tutar.
- **Terimler:** "Şu kelime İngilizce kalsın" ya da "hep şöyle çevrilsin" diyebilirsin. Yazılım derslerinde props, hook, commit gibi terimler kendiliğinden İngilizce kalır.
- **İki çeviri seçeneği:** Google Çeviri anahtarsız çalışır. Kendi Gemini anahtarını eklersen çeviri dersin tamamına bakılarak yapılır.
- **Görünüm ayarları:** Yazı boyutunu ve arka plan opaklığını sayı girerek ayarlarsın.
- **Otomatik güncelleme:** Bir kez izin verirsen yeni sürümler kendiliğinden kurulur. Kelimelerin, terimlerin ve anahtarların yerinde kalır.

<br clear="right" />

## Kurulum

Chrome 123 veya daha yenisi gerekir.

1. **[Zip dosyasını indir](../../releases/latest/download/udemy-turkce-altyazi.zip)** ve kalıcı bir klasöre çıkar. Bu klasörü sonradan silersen eklenti çalışmaz.
2. Chrome'un adres çubuğuna `chrome://extensions` yaz ve Enter'a bas.
3. Sağ üstten **Geliştirici modu**nu aç **(1)**, sonra **Paketlenmemiş öğe yükle**'ye bas **(2)**. Bu mod açık kalsın; kapatırsan Chrome eklentiyi durdurur.
4. Çıkardığın `udemy-turkce-altyazi` klasörünü seç. İçinde `manifest.json` olan klasör olmalı.

![Chrome'un Uzantılar sayfasında Geliştirici modu ve Paketlenmemiş öğe yükle düğmeleri](docs/gorseller/kurulum.webp)

Kurulum bitince kısa bir rehber açılır. Udemy'de bir ders aç; ders zaten açıksa sayfayı yenile. Çeviri kendiliğinden başlar.

Yeni sürümlerin kendiliğinden kurulması için [otomatik güncellemeyi aç](docs/REHBER.md#güncelleme). Gemini anahtarı ekleme ve sorun giderme de [rehberde](docs/REHBER.md).

## Bilmen gerekenler

- Derste İngilizce altyazı yoksa çeviri yapılamaz. Derste zaten Türkçe altyazı varsa eklenti karışmaz.
- Çeviriyi makine yapar; hata olabilir.
- Google Çeviri'ye, anahtar istemeyen ama resmî olarak belgelenmemiş bir adresten ulaşılır. Google bu adresi sınırlayabilir ya da kapatabilir. O zaman Gemini seçeneğini kullanabilirsin.
- Bu proje bağımsızdır; Udemy ya da Google ile bir bağlantısı yoktur.

## Gizlilik

- Altyazı metni ve üstüne geldiğin kelimeler Google Çeviri'ye gönderilir.
- Gemini'yi seçersen altyazı metni, kursun adresteki adı ve terimlerin Gemini'ye de gider. Ücretsiz kullanımda Google bu metni ürünlerini geliştirmek için kullanabilir.
- Udemy hesabına ait bilgi hiçbir yere gönderilmez. Eklentinin sunucusu yoktur, kullanımını izlemez.
- Yeni sürüm çıktı mı diye üç saatte bir GitHub'a sorulur. Otomatik güncellemeyi açarsan eklenti yalnızca seçtiğin kendi klasörüne yazar ve dosyaları bu deponun yayımladığı sürümden alır. Yeni izin isteyen sürüm kendiliğinden kurulmaz.
- Ayarların, kelime listen ve API anahtarların yalnızca kendi Chrome profilinde durur. Anahtarlar şifrelenmeden saklanır ve yalnızca Google'a gönderilir.

## Geliştirme

Eklenti düz JavaScript'tir; derleme adımı ve bağımlılığı yoktur. Kaynak `extension/` klasöründedir.

| Komut | Ne yapar |
| --- | --- |
| `npm test` | Birim testleri |
| `npm run e2e` | Gerçek Chromium'da, taklit bir ders sayfasıyla uçtan uca testler (Playwright, ffmpeg, openssl gerekir) |
| `npm run gorseller` | Bu sayfadaki görselleri yeniden üretir |
| `npm run paketle` | `dist/udemy-turkce-altyazi.zip` dosyasını hazırlar |

Yeni sürüm yayımlamak için `manifest.json` ve `package.json` içindeki sürümü yükselt, [CHANGELOG.md](CHANGELOG.md) dosyasına bir başlık ekle. Değişiklikler `main` dalına girince GitHub'da **Actions > Sürüm > Run workflow**'a bas. GitHub testleri gerçek tarayıcıda da çalıştırır, hepsi geçerse zip'i yayımlar. Otomatik güncellemeyi açmış kullanıcılara sürüm birkaç saat içinde ulaşır.

Katkı vermek istersen [CONTRIBUTING.md](CONTRIBUTING.md) dosyasına bak.

Görseller, örnek bir ders sayfasında çekildi.

## Lisans

Kod [MIT](LICENSE) lisanslıdır.

---

<a href="https://emircan.tr"><img src="docs/gorseller/imza.png" height="39" alt="Made by EC" /></a>
