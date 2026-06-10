/**
 * utils.js - Matematiksel Hesaplamalar ve Ses Sentezleyici Yardımcıları
 */

// İki 3D nokta arasındaki Öklid Mesafesini hesaplar
export function getDistance(p1, p2) {
  if (!p1 || !p2) return 0;
  return Math.sqrt(
    Math.pow(p1.x - p2.x, 2) +
    Math.pow(p1.y - p2.y, 2) +
    Math.pow(p1.z - p2.z, 2)
  );
}

/**
 * EAR (Eye Aspect Ratio) Hesaplama
 * Sol veya Sağ göz kırpma oranını verir.
 * p1-p4 yatay köşeler, p2-p6 ve p3-p5 dikey çiftlerdir.
 */
export function calculateEAR(landmarks, eyeIndices) {
  // Gözün dikey mesafeleri
  const d1 = getDistance(landmarks[eyeIndices.top1], landmarks[eyeIndices.bottom1]);
  const d2 = getDistance(landmarks[eyeIndices.top2], landmarks[eyeIndices.bottom2]);
  
  // Gözün yatay mesafesi (genişlik)
  const dHorizontal = getDistance(landmarks[eyeIndices.leftCorner], landmarks[eyeIndices.rightCorner]);
  
  if (dHorizontal === 0) return 0;
  
  // EAR Formülü
  return (d1 + d2) / (2.0 * dHorizontal);
}

/**
 * MAR (Mouth Aspect Ratio) Hesaplama
 * Ağız açıklığını hesaplar.
 */
export function calculateMAR(landmarks) {
  // İç dudak dikey mesafesi (üst orta - alt orta)
  const dVertical = getDistance(landmarks[13], landmarks[14]);
  // Dudak köşeleri yatay mesafesi (sol köşe - sağ köşe)
  const dHorizontal = getDistance(landmarks[61], landmarks[291]);
  
  if (dHorizontal === 0) return 0;
  
  return dVertical / dHorizontal;
}

/**
 * Kaş Kaldırma Oranı Hesaplama
 * Kaşların gözlere olan mesafesini yüz yüksekliğine oranlayarak hesaplar.
 */
export function calculateEyebrowRaise(landmarks) {
  // Sol kaş (105) - Sol göz altı (145) mesafesi
  const leftDist = getDistance(landmarks[105], landmarks[145]);
  // Sağ kaş (334) - Sağ göz altı (374) mesafesi
  const rightDist = getDistance(landmarks[334], landmarks[374]);
  
  // Sol göz yatay genişliği (normalizasyon için)
  const eyeWidth = getDistance(landmarks[33], landmarks[133]);
  
  if (eyeWidth === 0) return 0;
  
  const averageDist = (leftDist + rightDist) / 2.0;
  
  // Kaş kaldırma oranını normalize et (göz genişliğine bölerek)
  // Normalde kaşlar serbestken oran ~1.6 - 1.8 civarıdır, kaldırıldığında 2.2+ üzerine çıkar
  return averageDist / eyeWidth;
}

/**
 * Kafa Dönüş Açılarını Hesaplama (Yaw, Pitch, Roll)
 * 3D yüz noktalarından yaklaşık değerler üretir.
 */
export function calculateHeadPose(landmarks) {
  if (!landmarks || landmarks.length < 300) {
    return { yaw: 0, pitch: 0, roll: 0 };
  }

  // Gözler arası orta nokta
  const midEyeX = (landmarks[33].x + landmarks[263].x) / 2;
  const midEyeY = (landmarks[33].y + landmarks[263].y) / 2;
  
  // Gözler arası yatay mesafe
  const eyeWidth = Math.abs(landmarks[263].x - landmarks[33].x);
  
  // Yüz yüksekliği (Alın 10 - Çene 152)
  const faceHeight = Math.abs(landmarks[152].y - landmarks[10].y);

  // 1. YAW (Kafanın Sağa/Sola Dönüşü)
  // Burun ucu (4) x pozisyonunun gözlerin merkezine göre sapması
  const dxYaw = landmarks[4].x - midEyeX;
  let yaw = (dxYaw / eyeWidth) * -120; // Dereceye yaklaştırmak için ölçeklendiriyoruz
  
  // Sınırlandırma
  yaw = Math.max(-45, Math.min(45, yaw));

  // 2. PITCH (Kafanın Yukarı/Aşağı Eğimi)
  // Burun ucu (4) y pozisyonunun gözlerin merkezine göre sapması
  // Nötr konumda burun gözlerin biraz altındadır (yaklaşık y farkı: faceHeight * 0.25)
  const dyPitch = landmarks[4].y - midEyeY;
  const neutralOffset = faceHeight * 0.18;
  let pitch = ((dyPitch - neutralOffset) / faceHeight) * 150;
  
  pitch = Math.max(-35, Math.min(35, pitch));

  // 3. ROLL (Kafanın Sağa/Sola Yatması)
  // Gözleri birleştiren çizginin açısı
  const dxRoll = landmarks[263].x - landmarks[33].x;
  const dyRoll = landmarks[263].y - landmarks[33].y;
  let roll = Math.atan2(dyRoll, dxRoll) * (180 / Math.PI);
  
  // Kamera ters görüntülendiği için roll açısını çevir
  roll = -roll;
  roll = Math.max(-30, Math.min(30, roll));

  return { yaw, pitch, roll };
}

/**
 * Web Audio API Ses Sentezleyicisi (Synthesizer)
 * Oyun ve UI etkileşimleri için retro ses efektleri üretir.
 */
class SoundEffects {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playTone(freqStart, freqEnd, duration, type = 'sine', volume = 0.1) {
    if (!this.enabled) return;
    try {
      this.init();
      
      const osc = this.ctx.createOscillator();
      const gainNode = this.ctx.createGain();
      
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, this.ctx.currentTime);
      
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(freqEnd, this.ctx.currentTime + duration);
      }
      
      gainNode.gain.setValueAtTime(volume, this.ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
      
      osc.connect(gainNode);
      gainNode.connect(this.ctx.destination);
      
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {
      console.warn("Audio Context başlatılamadı:", e);
    }
  }

  playClick() {
    // Kısa yüksek frekanslı bip sesi
    this.playTone(600, 800, 0.08, 'sine', 0.15);
  }

  playAlternativeClick() {
    // Biraz daha kalın ve farklı tınıda bip sesi
    this.playTone(400, 300, 0.12, 'triangle', 0.15);
  }

  playLaser() {
    // Frekansı hızla düşen lazer sesi
    this.playTone(880, 110, 0.25, 'sawtooth', 0.08);
  }

  playShield() {
    // Yükselen synth sesi
    this.playTone(150, 440, 0.35, 'triangle', 0.12);
  }

  playExplosion() {
    // Kalın frekans gürültüsü
    this.playTone(120, 10, 0.45, 'triangle', 0.25);
  }

  playGameOver() {
    // Karamsar düşen tonlar
    this.playTone(300, 100, 0.6, 'sawtooth', 0.15);
    setTimeout(() => {
      this.playTone(200, 80, 0.8, 'sawtooth', 0.15);
    }, 250);
  }

  playSuccess() {
    // Neşeli çift bip sesi
    this.playTone(523.25, 523.25, 0.1, 'sine', 0.12); // C5
    setTimeout(() => {
      this.playTone(659.25, 659.25, 0.15, 'sine', 0.12); // E5
    }, 100);
  }

  toggleSound(state) {
    this.enabled = state;
  }
}

export const sound = new SoundEffects();

// Göz indeksleri tanımlamaları (Sol/Sağ göz noktaları)
export const LEFT_EYE_INDICES = {
  leftCorner: 33,
  rightCorner: 133,
  top1: 160,
  bottom1: 144,
  top2: 158,
  bottom2: 153
};

export const RIGHT_EYE_INDICES = {
  leftCorner: 362,
  rightCorner: 263,
  top1: 385,
  bottom1: 380,
  top2: 387,
  bottom2: 373
};
