# Turist Rehberi PWA

Altı araştırma başlığı olan, telefona yüklenip tam ekran çalışan turist rehberi uygulaması.
Cevaplar uygulama içinde üretilir, kopyala yapıştır yoktur. Sonuçlar telefondaki stokta saklanır.

## Kurulum

1. GitHub'da **private** bir repo aç.
2. Bu klasörün **içindekileri** repo köküne yükle. `index.html` kökte olmalı.
3. Vercel'de **Add New > Project** ile repoyu içe aktar. Framework seçimi gerekmez, ayarları olduğu gibi bırakıp Deploy de.
4. Vercel projesinde **Settings > Environment Variables** bölümüne şunu ekle:
   - Name: `MODEL_API_KEY`
   - Value: Meta Model API anahtarın
5. **Deployments** sekmesinden son yayını **Redeploy** et. Ortam değişkeni ancak yeni yayında devreye girer.
6. Vercel'in verdiği adresi telefonda Chrome ile aç. **Uygulamayı yükle** çıkarsa onu seç, çıkmazsa menüden **Ana ekrana ekle** de.
7. Kardeşine de aynı adresi gönder, o da yüklesin. Stok herkesin kendi telefonunda durur.

## Önemli

- API anahtarını koda, repoya veya sohbete yazma. Sadece Vercel ortam değişkenine gir.
- Uygulamada PIN yok. Adresi bilen herkes kullanabilir ve kullanım senin API hesabına yazılır. Adresi herkese açık paylaşma.
- Yeni araştırma internet ister. Stok çevrimdışı okunur.
- Skill içerikleri `lib/skills.js` içinde arka uçtadır, ekranda görünmez. Güncellemek istersen o dosyayı düzenleyip repoya gönder, Vercel kendiliğinden yeniden yayınlar.

## Sorun çıkarsa

- **API anahtarı geçersiz:** Vercel'deki `MODEL_API_KEY` değerini ve Redeploy yapıldığını kontrol et.
- **Yükle seçeneği çıkmıyor:** Adresi Chrome ile açtığından emin ol, sayfayı bir kez yenile. Yine çıkmazsa Ana ekrana ekle kullan.
- **Cevap gelmiyor:** Vercel'de **Logs** bölümünden `/api/ask` hatasına bak.
