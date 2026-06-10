/**
 * app.js - Core Uygulama Kontrolörü ve MediaPipe Entegrasyonu
 */
import { 
  calculateEAR, 
  calculateMAR, 
  calculateEyebrowRaise, 
  calculateHeadPose, 
  LEFT_EYE_INDICES, 
  RIGHT_EYE_INDICES,
  sound
} from "./utils.js";
import { 
  initVirtualKeyboard, 
  updateFaceCursor, 
  triggerClickAtCursor, 
  initEditorControls 
} from "./browser.js";
import { 
  initGame, 
  setShipPositionFromYaw, 
  triggerShipShoot, 
  triggerShipShield, 
  togglePauseGame 
} from "./game.js";

// DOM Elemanları
const video = document.getElementById("webcam");
const canvasElement = document.getElementById("canvas-overlay");
const canvasCtx = canvasElement.getContext("2d");
const loadingOverlay = document.getElementById("loading-overlay");
const statusModel = document.getElementById("status-model");
const statusFps = document.getElementById("status-fps");

// MediaPipe Değişkenleri (Dinamik yüklenecek)
let FaceLandmarker = null;
let FilesetResolver = null;
let wasmUrl = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm";

// Durum Değişkenleri
let faceLandmarker = null;
let runningMode = "VIDEO";
let lastVideoTime = -1;
let smoothedX = window.innerWidth / 2;
let smoothedY = window.innerHeight / 2;
let activeTab = "calibration";
let fpsCounter = 0;
let lastFpsUpdateTime = 0;

// Kalibrasyon Ayarları (Varsayılanlar ve LocalStorage)
const settings = {
  earLeftThreshold: 0.25,
  earRightThreshold: 0.25,
  marThreshold: 0.30,
  eyebrowThreshold: 2.10,
  sensitivity: 1.5,
  smoothing: 0.15
};

// Jest Algılama Durum Makineleri (Edge Detection / Tek Seferlik Tetikleme için)
const gestureState = {
  leftEyeWasOpen: true,
  rightEyeWasOpen: true,
  mouthWasClosed: true,
  eyebrowsWereDown: true
};

// Yükleme mesajını ekranda güncelleyen yardımcı fonksiyonlar
function updateLoadingMessage(msg) {
  const p = loadingOverlay.querySelector("p");
  if (p) p.innerText = msg;
}

function showLoadingError(errMsg) {
  const p = loadingOverlay.querySelector("p");
  const spinner = loadingOverlay.querySelector(".spinner");
  if (p) {
    p.innerHTML = `<span style="color: var(--danger); font-weight: bold; display: block; margin-bottom: 10px;">⚠️ BAŞLATMA HATASI</span>` + 
                  `<span style="font-size: 13px; color: var(--text-muted); line-height: 1.5;">${errMsg}</span>`;
  }
  if (spinner) {
    spinner.style.borderLeftColor = "var(--danger)";
    spinner.style.animationPlayState = "paused";
  }
}

// Sayfa Yüklendiğinde Başlat
window.addEventListener("DOMContentLoaded", async () => {
  loadSettings();
  initTabs();
  initSliders();
  initTestZone();
  initEditorControls();
  initVirtualKeyboard((char) => {
    const textArea = document.getElementById("browser-text-area");
    if (textArea) {
      if (char === 'SPACE') {
        textArea.value += ' ';
      } else {
        textArea.value += char;
      }
    }
  });
  initGame();
  
  // 1. Kütüphaneleri Dinamik Yükle (Local-first, then CDN Fallbacks)
  try {
    updateLoadingMessage("1/3: Yapay Zeka kütüphaneleri yükleniyor...");
    try {
      // Önce yerel sunucudan yüklemeyi dene (offline / okul ağı uyumlu)
      const module = await import("./libs/vision_bundle.js");
      FaceLandmarker = module.FaceLandmarker;
      FilesetResolver = module.FilesetResolver;
      wasmUrl = "./libs";
      console.log("Kütüphaneler yerel diskten başarıyla yüklendi.");
    } catch (errLocal) {
      console.warn("Yerel kütüphane yüklenemedi, CDN'ler deneniyor...", errLocal);
      try {
        const module = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/vision_bundle.mjs");
        FaceLandmarker = module.FaceLandmarker;
        FilesetResolver = module.FilesetResolver;
        wasmUrl = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.8/wasm";
      } catch (err1) {
        console.warn("jsDelivr CDN engelli görünüyor, unpkg deneniyor...", err1);
        updateLoadingMessage("1/3: jsDelivr başarısız, unpkg CDN deneniyor...");
        const module = await import("https://unpkg.com/@mediapipe/tasks-vision@0.10.8/vision_bundle.mjs");
        FaceLandmarker = module.FaceLandmarker;
        FilesetResolver = module.FilesetResolver;
        wasmUrl = "https://unpkg.com/@mediapipe/tasks-vision@0.10.8/wasm";
      }
    }
  } catch (err) {
    console.error("Kütüphane Yükleme Hatası:", err);
    showLoadingError("Yapay zeka kütüphaneleri yüklenemedi. İnternet bağlantınızı veya okul/şirket güvenlik duvarı ayarlarını kontrol edin.");
    return;
  }

  // 2. Modeli ve Kamerayı Başlat
  try {
    await setupFaceLandmarker();
    await startCamera();
  } catch (err) {
    console.error("Yükleme Hatası:", err);
    showLoadingError(err.message || "Bilinmeyen bir hata oluştu.");
  }
});

// Ayarları Yerel Hafızadan Yükle
function loadSettings() {
  const saved = localStorage.getItem("mimik_control_settings");
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      Object.assign(settings, parsed);
    } catch (e) {
      console.warn("Kayıtlı ayarlar yüklenemedi, varsayılanlar kullanılacak.");
    }
  }
  updateSlidersUI();
}

// Ayarları Yerel Hafızaya Kaydet
function saveSettings() {
  localStorage.setItem("mimik_control_settings", JSON.stringify(settings));
  updateSlidersUI();
}

// Kaydırıcıları (Sliders) Oluştur ve Bağla
function initSliders() {
  const bindSlider = (id, key, multiplier = 1) => {
    const slider = document.getElementById(id);
    const display = document.getElementById(`${id}-val`);
    if (!slider) return;
    
    slider.addEventListener("input", (e) => {
      settings[key] = parseFloat(e.target.value) * multiplier;
      if (display) display.innerText = settings[key].toFixed(2);
      saveSettings();
    });
  };

  bindSlider("slider-ear-left-threshold", "earLeftThreshold");
  bindSlider("slider-ear-right-threshold", "earRightThreshold");
  bindSlider("slider-mar-threshold", "marThreshold");
  bindSlider("slider-eyebrow-threshold", "eyebrowThreshold");
  bindSlider("slider-sensitivity", "sensitivity");
  bindSlider("slider-smoothing", "smoothing");
}

// Arayüzdeki Kaydırıcıları Güncelle
function updateSlidersUI() {
  const updateVal = (id, val) => {
    const slider = document.getElementById(id);
    const display = document.getElementById(`${id}-val`);
    if (slider) slider.value = val;
    if (display) display.innerText = val.toFixed(2);
  };

  updateVal("slider-ear-left-threshold", settings.earLeftThreshold);
  updateVal("slider-ear-right-threshold", settings.earRightThreshold);
  updateVal("slider-mar-threshold", settings.marThreshold);
  updateVal("slider-eyebrow-threshold", settings.eyebrowThreshold);
  updateVal("slider-sensitivity", settings.sensitivity);
  updateVal("slider-smoothing", settings.smoothing);

  // Gösterge panellerindeki eşik çizgilerini (threshold lines) güncelle
  updateThresholdLines();
}

function updateThresholdLines() {
  // Eşik barlarını güncelle
  document.getElementById("threshold-line-left").style.left = `${settings.earLeftThreshold * 200}%`; // EAR max ~0.5
  document.getElementById("threshold-line-right").style.left = `${settings.earRightThreshold * 200}%`;
  document.getElementById("threshold-line-mar").style.left = `${(settings.marThreshold / 0.8) * 100}%`; // MAR max ~0.8
  document.getElementById("threshold-line-eyebrow").style.left = `${((settings.eyebrowThreshold - 1.2) / 1.6) * 100}%`; // Eyebrow range 1.2-2.8
}

// Tab Değişimi Yönetimi
function initTabs() {
  const buttons = document.querySelectorAll(".tab-btn");
  buttons.forEach(btn => {
    btn.addEventListener("click", () => {
      sound.playClick();
      buttons.forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      
      const tabId = btn.getAttribute("data-tab");
      activeTab = tabId;
      
      document.querySelectorAll(".tab-content").forEach(content => {
        content.classList.remove("active");
      });
      document.getElementById(`tab-${tabId}`).classList.add("active");
      
      // Floating imleci gizle/göster (Yalnızca klavye ve kalibrasyonda aktif kalsın)
      const cursor = document.getElementById("face-cursor");
      if (cursor) {
        if (activeTab === "game") {
          cursor.style.display = "none";
        } else {
          cursor.style.display = "block";
        }
      }
    });
  });
}

// Kalibrasyon Test Bölümü
function initTestZone() {
  const btnReset = document.getElementById("test-btn-reset");
  if (btnReset) {
    btnReset.addEventListener("click", () => {
      sound.playAlternativeClick();
      localStorage.removeItem("mimik_control_settings");
      
      settings.earLeftThreshold = 0.25;
      settings.earRightThreshold = 0.25;
      settings.marThreshold = 0.30;
      settings.eyebrowThreshold = 2.10;
      settings.sensitivity = 1.5;
      settings.smoothing = 0.15;
      
      updateSlidersUI();
      writeLog("Tüm ayarlar sıfırlandı!");
    });
  }

  // Test butonları için yerel tıklama olayları (jest harici fare ile de test edilebilmesi için)
  document.getElementById("test-btn-click").addEventListener("click", () => {
    sound.playClick();
    writeLog("Sol Göz Kırpma (Tıklama) simüle edildi.");
  });
  
  document.getElementById("test-btn-alt").addEventListener("click", () => {
    sound.playAlternativeClick();
    writeLog("Ağız Açma (Alternatif Tıklama) simüle edildi.");
  });
}

function writeLog(message) {
  const logDiv = document.getElementById("test-log");
  if (logDiv) {
    const timestamp = new Date().toLocaleTimeString();
    logDiv.innerHTML = `<strong>[${timestamp}]</strong> ${message}`;
  }
}

// MediaPipe Modelini Yükle
async function setupFaceLandmarker() {
  updateLoadingMessage("2/3: Yapay Zeka WebAssembly bileşenleri yükleniyor...");
  const vision = await FilesetResolver.forVisionTasks(wasmUrl);
  
  updateLoadingMessage("2/3: Yüz Tanıma Modeli indiriliyor (15 MB)...");
  try {
    // Önce yerel modeli yüklemeyi dene (Offline)
    faceLandmarker = await FaceLandmarker.createFromModelPath(
      vision,
      "./models/face_landmarker.task"
    );
    console.log("Model yerel diskten başarıyla yüklendi.");
  } catch (errModel) {
    console.warn("Yerel model yüklenemedi, Google Storage CDN deneniyor...", errModel);
    faceLandmarker = await FaceLandmarker.createFromModelPath(
      vision,
      "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task"
    );
  }
  
  // Model seçeneklerini ayarla
  faceLandmarker.setOptions({
    runningMode: runningMode,
    numFaces: 1,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputFaceBlendshapes: true
  });
  
  statusModel.innerText = "Model: Yüklendi";
  statusModel.classList.remove("warning");
  statusModel.classList.add("success");
}

// Web Kamerasını Başlat
function startCamera() {
  updateLoadingMessage("3/3: Kameraya bağlanılıyor (İzin isteği bekleniyor)...");
  
  const constraints = {
    video: {
      width: 640,
      height: 480,
      facingMode: "user"
    }
  };

  return new Promise((resolve, reject) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      reject(new Error("Tarayıcınız kamera erişimini desteklemiyor ya da güvensiz bağlantı (file://) kullanıyorsunuz. Lütfen http://localhost:8000 adresini açın."));
      return;
    }

    navigator.mediaDevices.getUserMedia(constraints)
      .then((stream) => {
        video.srcObject = stream;
        video.addEventListener("loadeddata", () => {
          loadingOverlay.classList.add("hidden");
          // Canvas boyutlarını kameraya eşitle
          canvasElement.width = video.videoWidth;
          canvasElement.height = video.videoHeight;
          
          // Algılama döngüsünü başlat
          requestAnimationFrame(predictWebcam);
          resolve();
        });
      })
      .catch((err) => {
        console.error("Webcam erişim hatası:", err);
        let errorMsg = "Kamera açılamadı. ";
        if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
          errorMsg += "Kamera erişim izni verilmedi. Lütfen tarayıcı adres satırının solundaki simgeden kamera iznini 'İzin ver' olarak değiştirin.";
        } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
          errorMsg += "Bilgisayarınızda kamera bulunamadı veya kamera şu an başka bir uygulama (örn. Teams, Zoom, Skype) tarafından kullanılıyor olabilir.";
        } else {
          errorMsg += err.message || "Bilinmeyen kamera hatası.";
        }
        reject(new Error(errorMsg));
      });
  });
}


// Döngüsel Algılama Fonksiyonu (Webcam Loop)
function predictWebcam() {
  if (!video.videoWidth || !video.videoHeight || !faceLandmarker) {
    requestAnimationFrame(predictWebcam);
    return;
  }
  
  // Kare değişti mi kontrolü
  let startTimeMs = performance.now();
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    
    // Yüz tespiti yap
    const results = faceLandmarker.detectForVideo(video, startTimeMs);
    
    // Canvas'ı temizle
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);
    
    if (results.faceLandmarks && results.faceLandmarks.length > 0) {
      const landmarks = results.faceLandmarks[0];
      
      // 1. Yüz hatlarını çiz (Neon Çizgiler)
      drawFaceMeshOverlay(landmarks);
      
      // 2. Canlı verileri hesapla
      const earLeft = calculateEAR(landmarks, LEFT_EYE_INDICES);
      const earRight = calculateEAR(landmarks, RIGHT_EYE_INDICES);
      const mar = calculateMAR(landmarks);
      const eyebrowRaise = calculateEyebrowRaise(landmarks);
      const pose = calculateHeadPose(landmarks);
      
      // 3. Göstergeleri güncelle
      updateGaugesUI(earLeft, earRight, mar, eyebrowRaise, pose);
      
      // 4. İmleç Konumunu Hesapla ve Güncelle (Yaw, Pitch kullanarak)
      if (activeTab !== "game") {
        updateCursorCoordinates(pose.yaw, pose.pitch);
      } else {
        // Oyun aktifse geminin hedefini yönlendir
        setShipPositionFromYaw(pose.yaw);
      }
      
      // 5. Jest Algılama Mantığını Çalıştır (State Machine ile)
      processGestures(earLeft, earRight, mar, eyebrowRaise);
    }
  }
  
  // FPS Güncelleme
  updateFPS();
  
  requestAnimationFrame(predictWebcam);
}

// FPS Sayacını Güncelle
function updateFPS() {
  fpsCounter++;
  const now = performance.now();
  if (now - lastFpsUpdateTime >= 1000) {
    statusFps.innerText = `FPS: ${fpsCounter}`;
    fpsCounter = 0;
    lastFpsUpdateTime = now;
  }
}

// Göz, dudak ve kafa açılarını HTML barlarında gösterir
function updateGaugesUI(earLeft, earRight, mar, eyebrowRaise, pose) {
  // EAR Sol
  document.getElementById("val-ear-left").innerText = earLeft.toFixed(2);
  const leftPct = Math.min(100, Math.max(0, (0.5 - earLeft) * 200)); // Göz kapandıkça bar dolar
  document.getElementById("bar-ear-left").style.width = `${leftPct}%`;
  document.getElementById("bar-ear-left").style.backgroundColor = earLeft < settings.earLeftThreshold ? "var(--accent)" : "";

  // EAR Sağ
  document.getElementById("val-ear-right").innerText = earRight.toFixed(2);
  const rightPct = Math.min(100, Math.max(0, (0.5 - earRight) * 200));
  document.getElementById("bar-ear-right").style.width = `${rightPct}%`;
  document.getElementById("bar-ear-right").style.backgroundColor = earRight < settings.earRightThreshold ? "var(--accent)" : "";

  // MAR Ağız
  document.getElementById("val-mar").innerText = mar.toFixed(2);
  const marPct = Math.min(100, (mar / 0.8) * 100);
  document.getElementById("bar-mar").style.width = `${marPct}%`;
  document.getElementById("bar-mar").style.backgroundColor = mar > settings.marThreshold ? "var(--accent)" : "";

  // Kaş Kaldırma
  document.getElementById("val-eyebrow").innerText = eyebrowRaise.toFixed(2);
  // Kaş aralığı ~1.2 (düşük) ile ~2.8 (yüksek) arasını ölçekle
  const eyebrowPct = Math.min(100, Math.max(0, ((eyebrowRaise - 1.2) / 1.6) * 100));
  document.getElementById("bar-eyebrow").style.width = `${eyebrowPct}%`;
  document.getElementById("bar-eyebrow").style.backgroundColor = eyebrowRaise > settings.eyebrowThreshold ? "var(--accent)" : "";

  // Açı Değerleri
  document.getElementById("val-yaw").innerText = `${pose.yaw.toFixed(1)}°`;
  document.getElementById("val-pitch").innerText = `${pose.pitch.toFixed(1)}°`;
}

// Kafa açılarını ekran piksel koordinatlarına dönüştürür ve yumuşatır (smoothing)
function updateCursorCoordinates(yaw, pitch) {
  const screenW = window.innerWidth;
  const screenH = window.innerHeight;
  
  // Yaw -> Yatayda İmleç Hareketi. Sağa döndükçe kafa imleç sağa gider.
  // Pitch -> Dikeyde İmleç Hareketi. Kafa yukarı kalktıkça imleç yukarı gider (pitch azalır/artar)
  const sensitivityX = settings.sensitivity * (screenW / 45); // Kafa dönüş açısına göre çarpan
  const sensitivityY = settings.sensitivity * (screenH / 30);
  
  // Kameradan gelen açıları ekran merkezine göre konumlandır
  // Kafa sağa döndüğünde yaw negatif, sola döndüğünde pozitif olur. Ters eşle.
  const targetX = screenW / 2 - (yaw * sensitivityX);
  const targetY = screenH / 2 + (pitch * sensitivityY);
  
  // Yumuşatma filtresi (Exponential Moving Average)
  smoothedX += (targetX - smoothedX) * settings.smoothing;
  smoothedY += (targetY - smoothedY) * settings.smoothing;
  
  // Ekran dışına çıkmasını engelle (clamp)
  const clampedX = Math.max(0, Math.min(screenW, smoothedX));
  const clampedY = Math.max(0, Math.min(screenH, smoothedY));
  
  // browser.js'deki cursor taşıma fonksiyonunu çağır
  updateFaceCursor(clampedX, clampedY);
}

/**
 * Yüz Jestleri Algılama ve Yönlendirme (Edge Detection)
 */
function processGestures(earLeft, earRight, mar, eyebrowRaise) {
  // Gözlerin ikisi birden kapalıysa buna göz kırpma (wink) dememek gerekir. Göz kırpma tek gözle yapılır.
  const isBothEyesClosed = earLeft < settings.earLeftThreshold && earRight < settings.earRightThreshold;

  // 1. SOL GÖZ KIRPMA (Sol Tıklama)
  if (!isBothEyesClosed && earLeft < settings.earLeftThreshold) {
    if (gestureState.leftEyeWasOpen) {
      // Düşen kenar yakalandı (Açık durumdan kapalı duruma geçiş)
      gestureState.leftEyeWasOpen = false;
      triggerGestureAction("click_left");
    }
  } else {
    gestureState.leftEyeWasOpen = true;
  }

  // 2. SAĞ GÖZ KIRPMA (Sağ Tıklama / Kalkan)
  if (!isBothEyesClosed && earRight < settings.earRightThreshold) {
    if (gestureState.rightEyeWasOpen) {
      gestureState.rightEyeWasOpen = false;
      triggerGestureAction("click_right");
    }
  } else {
    gestureState.rightEyeWasOpen = true;
  }

  // 3. AĞIZ AÇMA (Ateş etme / Alternatif tıklama)
  if (mar > settings.marThreshold) {
    if (gestureState.mouthWasClosed) {
      gestureState.mouthWasClosed = false;
      triggerGestureAction("mouth_open");
    }
  } else {
    gestureState.mouthWasClosed = true;
  }

  // 4. KAŞ KALDIRMA (Oyunu duraklatma)
  if (eyebrowRaise > settings.eyebrowThreshold) {
    if (gestureState.eyebrowsWereDown) {
      gestureState.eyebrowsWereDown = false;
      triggerGestureAction("eyebrow_raise");
    }
  } else {
    gestureState.eyebrowsWereDown = true;
  }
}

// Algılanan jestin aktif modüle göre tetikleyeceği eylem
function triggerGestureAction(gesture) {
  if (activeTab === "calibration") {
    // Kalibrasyon Modunda sadece ekrana log yazarız
    if (gesture === "click_left") {
      sound.playClick();
      writeLog("Sol Göz Kırpma Tetiklendi! (Sol Tıklama)");
    } else if (gesture === "click_right") {
      sound.playAlternativeClick();
      writeLog("Sağ Göz Kırpma Tetiklendi! (Alternatif Eylem)");
    } else if (gesture === "mouth_open") {
      sound.playSuccess();
      writeLog("Ağız Açma Tetiklendi! (Ateş / Tıkla)");
    } else if (gesture === "eyebrow_raise") {
      sound.playTone(400, 600, 0.15, 'sine', 0.1);
      writeLog("Kaş Kaldırma Tetiklendi! (Duraklat)");
    }
  }
  
  else if (activeTab === "browser") {
    // Sanal Tarayıcı/Klavye Modu
    if (gesture === "click_left") {
      // Sol göz kırpma -> imlecin altındaki tuşu tıkla
      const clicked = triggerClickAtCursor("primary");
      if (clicked) writeLog(`Temassız Tıklama: "${clicked}"`);
    } else if (gesture === "mouth_open") {
      // Ağız açma -> alternatif olarak tıkla
      const clicked = triggerClickAtCursor("secondary");
      if (clicked) writeLog(`Temassız Tıklama (Alternatif): "${clicked}"`);
    }
  }
  
  else if (activeTab === "game") {
    // Uzay Oyunu Modu
    if (gesture === "mouth_open") {
      triggerShipShoot(); // Lazer ateşle
    } else if (gesture === "click_right") {
      triggerShipShield(); // Kalkan aktif et
    } else if (gesture === "eyebrow_raise") {
      togglePauseGame(); // Oyunu duraklat/başlat
    }
  }
}

// Kameradaki yüz görseli üstüne siber tarzda izleme çizgileri çizer
function drawFaceMeshOverlay(landmarks) {
  // Göz Konturları
  drawLoop(landmarks, [33, 160, 158, 133, 153, 144], "rgba(0, 242, 254, 0.7)", 1.5); // Sol göz
  drawLoop(landmarks, [362, 385, 387, 263, 373, 380], "rgba(0, 242, 254, 0.7)", 1.5); // Sağ göz
  
  // Dudak Konturu (Dış)
  drawLoop(landmarks, [61, 37, 0, 267, 291, 321, 17, 91], "rgba(161, 44, 255, 0.6)", 1.5);
  
  // Kaşlar
  drawPath(landmarks, [70, 63, 105, 66, 107], "rgba(0, 242, 254, 0.6)", 2); // Sol kaş
  drawPath(landmarks, [300, 293, 334, 296, 336], "rgba(0, 242, 254, 0.6)", 2); // Sağ kaş

  // Burun ucu ve hedef nişangahı (Landmark 4)
  const nose = landmarks[4];
  const nx = nose.x * canvasElement.width;
  const ny = nose.y * canvasElement.height;
  
  canvasCtx.save();
  canvasCtx.shadowBlur = 6;
  canvasCtx.shadowColor = "#39ff14";
  canvasCtx.strokeStyle = "#39ff14";
  canvasCtx.fillStyle = "rgba(57, 255, 20, 0.8)";
  canvasCtx.lineWidth = 1;
  
  // Burun ucuna küçük bir hedef dairesi çiz
  canvasCtx.beginPath();
  canvasCtx.arc(nx, ny, 5, 0, Math.PI * 2);
  canvasCtx.fill();
  canvasCtx.stroke();
  
  // Çapraz çizgiler (hedef imleci görüntüsü)
  canvasCtx.beginPath();
  canvasCtx.moveTo(nx - 8, ny);
  canvasCtx.lineTo(nx + 8, ny);
  canvasCtx.moveTo(nx, ny - 8);
  canvasCtx.lineTo(nx, ny + 8);
  canvasCtx.stroke();
  canvasCtx.restore();
}

// Landmark dizisini kapalı bir döngü olarak çizer
function drawLoop(landmarks, indices, color, lineWidth) {
  canvasCtx.save();
  canvasCtx.strokeStyle = color;
  canvasCtx.lineWidth = lineWidth;
  canvasCtx.beginPath();
  
  indices.forEach((idx, i) => {
    const pt = landmarks[idx];
    const x = pt.x * canvasElement.width;
    const y = pt.y * canvasElement.height;
    if (i === 0) canvasCtx.moveTo(x, y);
    else canvasCtx.lineTo(x, y);
  });
  
  canvasCtx.closePath();
  canvasCtx.stroke();
  canvasCtx.restore();
}

// Landmark dizisini açık bir çizgi olarak çizer
function drawPath(landmarks, indices, color, lineWidth) {
  canvasCtx.save();
  canvasCtx.strokeStyle = color;
  canvasCtx.lineWidth = lineWidth;
  canvasCtx.beginPath();
  
  indices.forEach((idx, i) => {
    const pt = landmarks[idx];
    const x = pt.x * canvasElement.width;
    const y = pt.y * canvasElement.height;
    if (i === 0) canvasCtx.moveTo(x, y);
    else canvasCtx.lineTo(x, y);
  });
  
  canvasCtx.stroke();
  canvasCtx.restore();
}
