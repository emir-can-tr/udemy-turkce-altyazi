# Katkı

Hata bulduysan ya da bir önerin varsa [yeni bir kayıt aç](../../issues/new/choose). Büyük bir değişikliğe başlamadan önce de oraya yaz, boşa uğraşmayasın.

## Kodu çalıştırma

Eklenti düz JavaScript'tir; `npm install` gerekmez.

1. Depoyu klonla.
2. `chrome://extensions` sayfasında **Geliştirici modu**nu aç, **Paketlenmemiş öğe yükle** ile `extension/` klasörünü seç.
3. Kodu değiştirdikçe aynı sayfada eklentinin yenile düğmesine, sonra Udemy sekmesinde yenile'ye bas.

## Göndermeden önce

- `npm test` geçmeli. Node.js 22 yeterli.
- Davranışı değiştirdiysen testini de ekle. `npm run e2e` gerçek Chromium'da çalışır; Playwright, ffmpeg ve openssl ister.
- `manifest.json` dosyasına `key` alanı ekleme. Eklentinin kimliği değişir, kullanıcıların kelimeleri ve anahtarları kaybolur.
- `manifest.json` dosyasına yeni bir izin ya da site eklersen sürüm kimseye kendiliğinden ulaşmaz, herkesin elle güncellemesi gerekir. Gerçekten gerekmiyorsa ekleme.
- API anahtarını koda, teste ya da kayda yazma.
