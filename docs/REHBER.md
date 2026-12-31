# Rehber

[Kurulum](#kurulum) · [Güncelleme](#güncelleme) · [Menü](#menü) · [Kelime kartı](#kelime-kartı-ve-kelime-listesi) · [Terimler](#terimler) · [Gemini](#gemini-ile-çeviri) · [Sorun giderme](#sorun-giderme) · [Kaldırma](#kaldırma)

## Kurulum

1. [Zip dosyasını indir](../../../releases/latest/download/udemy-turkce-altyazi.zip).
2. Kalıcı bir klasöre çıkar; örneğin Belgeler'e. Chrome eklentiyi her açılışta bu klasörden okur, bu yüzden klasörü sonradan silme ya da taşıma.
3. Chrome'un adres çubuğuna `chrome://extensions` yaz ve Enter'a bas.
4. Sağ üstten **Geliştirici modu**nu aç **(1)** ve açık bırak. Kapatırsan Chrome, klasörden yüklenen eklentileri durdurur.
5. **Paketlenmemiş öğe yükle**'ye bas **(2)** ve çıkardığın `udemy-turkce-altyazi` klasörünü seç.

![Uzantılar sayfasında basılacak iki yer](gorseller/kurulum.webp)

Eklenti simgesi hep görünsün istersen Chrome'un sağ üstündeki yapboz simgesine bas, **Udemy Türkçe Altyazı**'nın yanındaki raptiyeye tıkla.

Açık Udemy sekmelerin varsa bir kez yenile.

## Güncelleme

### Otomatik

1. Yeni sürüm çıkınca eklenti menüsünün altında **Sürüm … çıktı, güncelle** yazar; ona bas. Beklemeden açmak istersen eklentideki **Rehber** sayfasından **Güncelleme**'ye git.
2. **Klasörü seç ve aç**'a bas ve kurulumda seçtiğin `udemy-turkce-altyazi` klasörünü göster. Chrome izin isteyince onayla.
3. Tarayıcıyı kapatıp açtıktan sonraki ilk güncellemede Chrome izni yeniden sorar. **Her ziyarette izin ver**'i seç; bundan sonra sormaz.

![Güncelleme sayfası: kurulu sürüm ve otomatik güncelleme düğmesi](gorseller/guncelleme-sayfasi.webp)

Yeni sürüm, açık bir Udemy sekmesi yokken kendiliğinden kurulur. Kelime listen, terimlerin, anahtarların ve ayarların yerinde kalır. Vazgeçersen aynı sayfada **Kapat**'a bas.

Yeni sürüm fazladan izin istiyorsa ya da Chrome'un o sürüm için eskiyse kendiliğinden kurulmaz. **Güncelle**'ye basınca nedeni yazar.

### Elle

1. Yeni zip'i indir ve eski klasörün **üstüne** çıkar.
2. `chrome://extensions` sayfasında eklentinin yenile düğmesine bas.
3. Udemy sekmesini yenile.

<img src="gorseller/guncelleme.webp" width="430" alt="Uzantılar sayfasındaki eklenti kartında yenile düğmesi işaretli" />

Güncellemek için eklentiyi kaldırma. Kaldırırsan kelime listen, terimlerin ve anahtarların silinir.

## Menü

Bir ders açıkken eklenti simgesine bas. Üstte çevirinin durumu yazar.

<img src="gorseller/menu.webp" width="348" alt="Eklentinin menüsü" />

| Ayar | Ne işe yarar |
| --- | --- |
| **Görünüm** | Yalnızca Türkçe ya da Türkçe + İngilizce (üstte küçük İngilizce, altta büyük Türkçe) |
| **Altyazı hızı** | Normal, Udemy'nin kısa satırlarını izler. Yavaş, satırları birleştirip ekranda daha uzun tutar |
| **Çeviren** | Google Çeviri ya da [Gemini](#gemini-ile-çeviri) |
| **Yazı boyutu** | 10–80 piksel. Tam ekranda videoyla birlikte büyür |
| **Arka plan opaklığı** | %0 saydam, %100 siyah |

## Kelime kartı ve kelime listesi

1. Menüden **Türkçe + İngilizce** görünümünü seç.
2. İngilizce satırdaki bir kelimenin üstüne gel. Video durur; kelimenin o cümledeki anlamı, bir örnek ve diğer anlamları çıkar.
3. Kelimeyi saklamak için **Listeye ekle**'ye bas.
4. İmleci çek. Video kaldığı yerden sürer.

![Kelime kartı](gorseller/kart.webp)

Sakladığın kelimeler, geçtikleri cümleyle birlikte menüdeki **Kelime listem** sayfasındadır.

![Kelime listem sayfası](gorseller/kelimeler.webp)

## Terimler

Yanlış çevrilen bir terimi ya da özel ismi iki yerden düzeltebilirsin:

- **Kelime kartından:** **İngilizce kalsın** ya da **Hep şöyle çevir…**. Kuralı kaldırmak için **Normal çevir**'e bas.
- **Terimlerim sayfasından:** "Spring Boot" gibi birden çok kelimelik sözler de eklenir. Türkçesini boş bırakırsan söz İngilizce kalır.

![Terimlerim sayfası](gorseller/terimler.webp)

Kural bütün derslerde geçerlidir. Açık derste yalnızca o terimin geçtiği satırlar yeniden çevrilir.

## Gemini ile çeviri

Gemini kursun adını, dersin tamamını ve terimlerini birlikte gördüğü için bağlamı Google Çeviri'den daha iyi yakalar. Kullanmak zorunda değilsin.

1. [Google AI Studio](https://aistudio.google.com/apikey)'da oturum aç ve bir API anahtarı oluştur.
2. Eklenti menüsünde **Çeviren: Gemini**'yi seç, **Anahtarlarım**'a bas.
3. Anahtarı yapıştır, **Ekle ve dene**'ye bas. Çalışıp çalışmadığı yanında yazar.

![Gemini anahtarlarım sayfası](gorseller/anahtarlar.webp)

- Birden çok anahtarı alt alta yapıştırabilirsin. Yukarıdan aşağıya kullanılırlar; birinin sınırı dolunca sıradakine geçilir.
- Google sınırı proje başına sayar. Aynı projeden alınan ikinci anahtar ek kota getirmez.
- Anahtarlarını Google'ın [API kullanım şartlarına](https://developers.google.com/terms) uygun kullanmak sana aittir. Bu şartlar, kota sınırlarını dolanmaya izin vermez.
- Gemini'nin çevirisi gelene kadar Google çevirisi gösterilir. Bütün anahtarların sınırı dolarsa Google çevirisi kalır, menüde nedeni yazar.
- Anahtarını kimseyle paylaşma.

## Sorun giderme

| Ne oluyor? | Ne yapmalısın? |
| --- | --- |
| "Manifest dosyası eksik" uyarısı çıkıyor | Bir üst klasörü seçmişsindir. İçinde `manifest.json` olan `udemy-turkce-altyazi` klasörünü seç |
| Eklenti kendiliğinden kapandı, açılmıyor | `chrome://extensions` sayfasında **Geliştirici modu**nun açık olduğuna bak |
| Güncelleme sayfası "eklentinin kurulu olduğu klasör değil" diyor | Zip'i birden çok yere çıkarmış olabilirsin. `chrome://extensions` sayfasında eklentinin **Ayrıntılar**'ına bas; hangi klasörden yüklendiği orada yazar |
| Altyazı hiç çıkmıyor | Udemy sayfasını yenile, sonra eklenti simgesine basıp durumu oku |
| "Bu derste İngilizce altyazı yok" | Çevrilecek metin olmadığı için bu ders çevrilemez |
| "Bu derste zaten Türkçe altyazı var" | Oynatıcının altyazı menüsünden Türkçeyi seç |
| Google geçici olarak sınırladı | Birkaç dakika bekleyip **Tekrar dene**'ye bas ya da Gemini'yi seç |
| "Gemini kullanım sınırı doldu" | Sınır yenilenince kendiliğinden yeniden denenir. O zamana kadar Google çevirisi gösterilir |
| "Gemini API anahtarı geçersiz" | Anahtarı **Anahtarlarım** sayfasından silip yeniden kopyala |
| Kelimenin üstüne gelince bir şey olmuyor | Menüde **Türkçe + İngilizce** görünümü seçili olmalı |

Çözülmezse [sorun bildir](../../../issues). Chrome sürümünü, eklenti sürümünü ve menüde yazan mesajı ekle. API anahtarını yazma.

## Kaldırma

`chrome://extensions` sayfasında eklentinin **Kaldır** düğmesine bas, sonra klasörü sil. Kelime listen, terimlerin, anahtarların ve saklanan çeviriler de silinir.

---

<a href="https://emircan.tr"><img src="gorseller/imza.png" height="39" alt="Made by EC" /></a>
