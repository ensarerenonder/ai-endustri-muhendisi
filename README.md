# ⚙️ AI Endüstri Mühendisi

Üretim problemini kendi cümlelerinle yaz; hesaplayıp grafikle göstersin.

**Canlı site:** https://ai-endustri-muhendisi.vercel.app

## Nasıl çalışır?

**Gemini okur, Python hesaplar.** Gemini yazdığın metni ya da yüklediğin dosyayı sayısal bir modele çevirir. Üretim optimizasyonu, ABC, hat, OEE ve CPM hesapları Python’da, EOQ ve M/M/1 hesapları tarayıcıda yapılır. Üretim planında okunan veriler ekranda gösterilir, böylece doğrulayabilirsin.

Teorik sorulara verilen sohbet cevapları doğrudan Gemini’den gelir.

## Modüller

| Modül | Ne yapar? |
|---|---|
| Üretim | Tam sayılı programlama ile en kârlı üretim planı ve darboğaz analizi |
| EOQ | Ekonomik sipariş miktarı, yeniden sipariş noktası, maliyet eğrisi |
| ABC | Envanteri yıllık değere göre sınıflandırma, Pareto grafiği |
| Hat Analizi | Takt süresi, darboğaz analizi ve RPW ile hat dengeleme |
| OEE | Kullanılabilirlik, performans ve kalite |
| CPM | Kritik yol, bolluklar, Gantt şeması |
| M/M/1 | Kuyruk uzunluğu ve bekleme süreleri |

Ayrıca:

- **“Ya şöyle olsaydı?” paneli:** kapasite ve birim kârı kaydırıcıyla değiştirip yeni planı gör. Gemini kotası harcamaz.
- Her modül için örnek soru ve Excel şablonu
- Görsel, PDF, Excel, CSV ve TXT yükleme
- PDF raporu; üretim ve ABC sonuçları için Excel çıktısı

## Örnek

> Bir tişörtten 120 TL, bir pantolondan 300 TL kâr ediyorum. Dikiş 100 saat, ütü 60 saat çalışabiliyor. Tişört: dikiş 1, ütü 0.5 saat. Pantolon: dikiş 2, ütü 1.5 saat. En fazla 50 tişört satabiliyorum.

Sonuç: **48 tişört, 24 pantolon, 12.960 TL kâr.** Darboğaz ütü: 1 saat ek kapasite +240 TL getirir.

## Teknolojiler

Next.js, TypeScript, Tailwind CSS, FastAPI, PuLP, Google Gemini. Arayüz Vercel’de, sunucu Render’da çalışır.

## Kendi bilgisayarında çalıştırma

Sunucu:

```bash
pip install -r requirements.txt
export GEMINI_API_KEY="anahtarin"   # PowerShell: $env:GEMINI_API_KEY="anahtarin"
uvicorn main:app --reload
```

Arayüz (ayrı bir terminalde, proje klasöründe `.env.local` dosyasına `NEXT_PUBLIC_API_URL=http://localhost:8000` yazdıktan sonra):

```bash
npm install
npm run dev
```

## Sınırlar

- RPW sezgisel bir yöntemdir; en az istasyon sayısını her zaman garanti etmez.
- Yapay zeka sayıları yanlış okuyabilir. Sonuçları kullanmadan önce kontrol et.
- Ücretsiz sunucu uykudaysa ilk istek yaklaşık bir dakika sürebilir.
