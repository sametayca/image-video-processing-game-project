# Mimik Kontrol - Temassız Engelsiz Arayüz

Bu proje, fiziksel engelleri olan bireylerin bilgisayar arayüzlerini ve oyunları sadece yüz hareketleri (kafa yönü, göz kırpma, ağız açma, kaş kaldırma) ile temassız olarak kontrol etmesini sağlayan tarayıcı tabanlı, gerçek zamanlı ve yüksek performanslı bir erişilebilirlik uygulamasıdır.

Uygulama, **MediaPipe Face Landmarker** kütüphanesini kullanarak WebAssembly (WASM) desteğiyle doğrudan istemci (tarayıcı) tarafında 30-60 FPS hızla çalışır ve hiçbir sunucu/backend kurulumu gerektirmez.

---

## 🚀 Özellikler

1. **Siber Yüz Mesh Takibi:** Kameradan gelen görüntü üzerinde siber punk tarzında göz, kaş, dudak konturları çizilir ve burun ucunda yeşil bir nişangah gösterilir.
2. **Kafa Açılarıyla Pürüzsüz İmleç Kontrolü:** Kafa sağa-sola döndürüldüğünde (Yaw) ve yukarı-aşağı eğildiğinde (Pitch) ekrandaki kırmızı imleç hareket ettirilir. Titremeleri önlemek için **Üstel Hareketli Ortalama (EMA)** filtresi uygulanmıştır.
3. **Temassız Tıklama (Wink & Mouth Click):**
   * **Sol Göz Kırpma:** Sol tıklama eylemini tetikler.
   * **Ağız Açma (MAR):** Alternatif tıklama veya oyun ateşleme eylemini tetikler.
   * **Sağ Göz Kırpma:** Oyunda kalkan açma eylemini tetikler.
   * **Kaş Kaldırma:** Oyunu duraklatıp devam ettirme eylemini tetikler.
4. **Sanal Konuşan Klavye (Text-to-Speech):** İmleci harflerin üzerine getirip sol göz kırparak veya ağız açarak yazı yazabilir, hızlı hazır cümleleri kullanabilir ve **Seslendir** butonuyla metni tarayıcının Türkçe ses motoruyla seslendirebilirsiniz.
5. **Uzay Savaşçısı Oyunu:** Kafa eğimiyle gemiyi sağa-sola kaçırdığınız, ağzınızı açarak lazer mermisi sıktığınız ve sağ gözünüzü kırparak mor siber kalkan açtığınız eğlenceli retro arcade oyunu.

---

## 🛠️ Matematiksel Eşikler ve Algoritmalar

* **EAR (Eye Aspect Ratio):** Gözün dikey noktaları arasındaki mesafenin, yatay köşeleri arasındaki mesafeye oranıdır. Göz kırpıldığında bu değer ~0.25'in altına düşer.
* **MAR (Mouth Aspect Ratio):** İç dudak dikey açıklığının yatay genişliğine oranıdır. Ağız açıldığında bu değer ~0.30'un üzerine çıkar.
* **Kafa Açıları (Yaw, Pitch, Roll):** Burun ucunun (Landmark 4) gözlerin merkezine ve yüzün dikey boyutlarına göre orantısal kaymasından hesaplanır.

---

## 📦 Kurulum ve Çalıştırma

Tarayıcı güvenlik politikaları (HTML5 `getUserMedia` API kısıtlamaları) nedeniyle, kameranın açılabilmesi için uygulamanın yerel bir web sunucusu üzerinden sunulması gerekmektedir. Dosyayı doğrudan çift tıklayarak (`file://` protokolüyle) açarsanız tarayıcı kamera erişimine izin vermeyecektir.

Uygulamayı çalıştırmak için aşağıdaki adımları izleyin:

### 1. Yöntem: Python ile Çalıştırma (Önerilen)
Bilgisayarınızda Python yüklü ise terminalde/komut satırında proje klasörüne gidin ve şu komutu çalıştırın:

```bash
python -m http.server 8000
```

Ardından tarayıcınızdan şu adrese gidin:
👉 [http://localhost:8000](http://localhost:8000)

### 2. Yöntem: VS Code kullananlar için
Eğer VS Code kullanıyorsanız, **Live Server** eklentisini kurup alt bardaki **"Go Live"** butonuna basarak projeyi anında tarayıcıda açabilirsiniz.

### 3. Yöntem: Node.js ile Çalıştırma
Eğer Node.js yüklü ise proje klasöründe şu komutu çalıştırabilirsiniz:

```bash
npx live-server
```

---

## ⚙️ Kalibrasyon Tavsiyeleri

1. Kamera açıldığında yüzünüzün net göründüğü, **iyi aydınlatılmış** bir ortamda bulunun.
2. Kalibrasyon sekmesindeki canlı veri göstergelerini izleyin:
   * Normal dururken göz kırptığınızda EAR değerinin nereye düştüğünü görün ve eşik kaydırıcısını bu değerin hemen üstüne ayarlayın.
   * Ağzınızı açtığınızda MAR değerinin kaç olduğunu görün ve ağız eşiğini buna göre kalibre edin.
3. Kafa hareketlerinizin hızı yetersiz veya çok hızlı gelirse **İmleç Hassasiyeti (Sensitivity)** ayarını değiştirin.
4. İmlecin daha pürüzsüz kayması için **Düzgünleştirme Filtresi (Smoothing)** değerini artırabilirsiniz (daha pürüzsüz ama hafif gecikmeli olur).
