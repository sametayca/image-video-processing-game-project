/**
 * game.js - Mimik Kontrollü Uzay Oyunu (Space Shooter - Gelişmiş Sürüm)
 */
import { sound } from './utils.js';

let canvas = null;
let ctx = null;
let gameInterval = null;
let lastSpawnTime = 0;
let isPlaying = false;
let isPaused = false;
let screenShakeDuration = 0; // Ekran sarsıntı süresi (kare sayısı)

// Oyun Durumu
const state = {
  score: 0,
  lives: 3,
  shield: 100,
  shieldActive: false,
  shieldTimeLeft: 0, // ms
  level: 1,
  doubleShotTimeLeft: 0, // ms (çift namlulu güçlendirici süresi)
  bullets: [],
  enemies: [],
  particles: [],
  thrusterParticles: [], // Gemi arkası alev izi
  powerups: [],          // Düşen güçlendiriciler (Can, Kalkan, Çift Lazer, Bomba)
  boss: null,            // Level 3 Boss düşmanı
  bossBullets: [],       // Boss'un attığı mermiler
  stars: [],             // Parallaks yıldız arka planı
  floatingTexts: []      // Yüzen puan/seviye bildirim yazıları
};

// Oyun Nesneleri Boyutları ve Sabitler
const SHIP_WIDTH = 40;
const SHIP_HEIGHT = 45;
let enemySpawnInterval = 1600; // ms (Seviye arttıkça düşecektir)

// Gemi konumu interpolation
let shipTargetX = 0;
let shipCurrentX = 0;

// Hazır Güçlendirici Tipleri
const POWERUP_TYPES = {
  HEAL: { label: "H", color: "#39ff14", text: "+1 CAN!" },             // Can yenileme (Yeşil)
  SHIELD: { label: "S", color: "#a12cff", text: "+%30 KALKAN!" },       // Kalkan doldurma (Mor)
  DOUBLE: { label: "D", color: "#00f2fe", text: "ÇİFT LAZER!" },         // 4'lü Lazer gücü (Mavi)
  BOMB: { label: "B", color: "#ff0055", text: "KOZMIK BOMBA!" }         // Ekrandaki tüm düşmanları yok etme (Pembe)
};

export function initGame() {
  canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  
  ctx = canvas.getContext('2d');
  shipTargetX = canvas.width / 2;
  shipCurrentX = canvas.width / 2;
  
  // Arayüz butonları
  const startBtn = document.getElementById('game-start-btn');
  const restartBtn = document.getElementById('game-restart-btn');
  
  startBtn.addEventListener('click', () => {
    sound.playSuccess();
    document.getElementById('game-start-screen').classList.add('hidden');
    startGame();
  });
  
  restartBtn.addEventListener('click', () => {
    sound.playSuccess();
    document.getElementById('game-over-screen').classList.add('hidden');
    startGame();
  });
  
  // Yıldızları önceden oluştur
  initStars();
}

// Parallaks yıldızları başlatır (Derinlik hissi için 3 farklı hızda)
function initStars() {
  state.stars = [];
  for (let i = 0; i < 40; i++) {
    state.stars.push({
      x: Math.random() * 650,
      y: Math.random() * 400,
      size: 0.5 + Math.random() * 1.5, // Yakın yıldızlar daha büyük
      speed: 0.5 + Math.random() * 2.0 // Yakın yıldızlar daha hızlı
    });
  }
}

function startGame() {
  // Oyun durumunu sıfırla
  state.score = 0;
  state.lives = 3;
  state.shield = 100;
  state.shieldActive = false;
  state.shieldTimeLeft = 0;
  state.level = 1;
  state.doubleShotTimeLeft = 0;
  state.bullets = [];
  state.enemies = [];
  state.particles = [];
  state.thrusterParticles = [];
  state.powerups = [];
  state.boss = null;
  state.bossBullets = [];
  state.floatingTexts = [];
  enemySpawnInterval = 1600;
  screenShakeDuration = 0;
  
  initStars();
  updateUIPanels();
  
  shipTargetX = canvas.width / 2;
  shipCurrentX = canvas.width / 2;
  
  isPlaying = true;
  isPaused = false;
  lastSpawnTime = Date.now();
  
  addFloatingText(canvas.width / 2, canvas.height / 2, "GÖREV BAŞLADI!", "#00f2fe");
  
  if (gameInterval) cancelAnimationFrame(gameInterval);
  gameLoop();
}

function stopGame() {
  isPlaying = false;
  document.getElementById('game-over-screen').classList.remove('hidden');
  document.getElementById('game-final-score').innerText = state.score;
  sound.playGameOver();
}

// Oyunu Duraklat / Başlat (Kaş kaldırma ile)
export function togglePauseGame() {
  if (!isPlaying) return;
  isPaused = !isPaused;
  sound.playAlternativeClick();
}

// Ana Oyun Döngüsü
function gameLoop() {
  if (!isPlaying) return;
  
  if (!isPaused) {
    updateGame();
  }
  
  drawGame();
  gameInterval = requestAnimationFrame(gameLoop);
}

// Yatay kafa açısına göre (Yaw) geminin hedefini belirler
export function setShipPositionFromYaw(yaw) {
  if (!isPlaying || isPaused) return;
  
  const limit = 20; // 20 derece kafa eğmek tam genişliği tarar
  const clampedYaw = Math.max(-limit, Math.min(limit, yaw));
  
  // Oranı hesapla (0 ile 1 arası)
  const ratio = (clampedYaw + limit) / (limit * 2);
  
  const padding = SHIP_WIDTH;
  shipTargetX = padding + ratio * (canvas.width - padding * 2);
}

// Ateş Etme Tetikleyicisi (Ağız Açma)
let lastShootTime = 0;
export function triggerShipShoot() {
  if (!isPlaying || isPaused) return;
  
  const now = Date.now();
  if (now - lastShootTime > 220) { // Saniyede ~4-5 atış
    sound.playLaser();
    
    const isDouble = state.doubleShotTimeLeft > 0;
    
    if (isDouble) {
      // Çift lazer güçlendirici aktifken 4 namlu ateşle!
      state.bullets.push({ x: shipCurrentX - 16, y: canvas.height - SHIP_HEIGHT - 5, speed: 10, size: 3 });
      state.bullets.push({ x: shipCurrentX - 8, y: canvas.height - SHIP_HEIGHT - 5, speed: 10, size: 3 });
      state.bullets.push({ x: shipCurrentX + 8, y: canvas.height - SHIP_HEIGHT - 5, speed: 10, size: 3 });
      state.bullets.push({ x: shipCurrentX + 16, y: canvas.height - SHIP_HEIGHT - 5, speed: 10, size: 3 });
    } else {
      // Standart Çift Lazer
      state.bullets.push({ x: shipCurrentX - 10, y: canvas.height - SHIP_HEIGHT - 5, speed: 9, size: 2 });
      state.bullets.push({ x: shipCurrentX + 10, y: canvas.height - SHIP_HEIGHT - 5, speed: 9, size: 2 });
    }
    
    lastShootTime = now;
  }
}

// Kalkan Aktifleştirici (Sağ Göz Kırpma)
export function triggerShipShield() {
  if (!isPlaying || isPaused || state.shieldActive) return;
  if (state.shield < 30) {
    sound.playAlternativeClick(); // Yetersiz enerji bip sesi
    addFloatingText(shipCurrentX, canvas.height - SHIP_HEIGHT - 20, "KALKAN ENERJİSİ DÜŞÜK!", "#ff0055");
    return;
  }
  
  sound.playShield();
  state.shieldActive = true;
  state.shieldTimeLeft = 3000; // 3 saniye kalkan
}

// Yüzen neon yazılar ekler (Skor, Güçlendirici veya Seviye Bildirimleri için)
function addFloatingText(x, y, text, color) {
  state.floatingTexts.push({
    x,
    y,
    text,
    color,
    life: 50 // 50 kare boyunca görüntülenecek
  });
}

function updateGame() {
  // Gemi konumu yumuşak takip (lerp)
  shipCurrentX += (shipTargetX - shipCurrentX) * 0.22;
  
  const now = Date.now();
  
  // 1. Ekran Sarsıntısı Güncelleme
  if (screenShakeDuration > 0) {
    screenShakeDuration--;
  }

  // 2. Güçlendirici Zamanlayıcıları
  if (state.doubleShotTimeLeft > 0) {
    state.doubleShotTimeLeft -= 1000 / 60;
  }

  // 3. Kalkan Zamanlayıcıları
  if (state.shieldActive) {
    state.shieldTimeLeft -= 1000 / 60;
    state.shield -= 0.45; // Kalkan devredeyken enerjiyi tüket
    if (state.shieldTimeLeft <= 0 || state.shield <= 0) {
      state.shieldActive = false;
      state.shieldTimeLeft = 0;
      if (state.shield < 0) state.shield = 0;
    }
  } else {
    // Kalkan kapalıyken yavaş yavaş şarj et
    if (state.shield < 100) {
      state.shield += 0.08;
    }
  }

  // 4. Yıldızları Kaydır (Parallaks efekti için her biri kendi hızında aşağı kayar)
  state.stars.forEach(star => {
    star.y += star.speed;
    if (star.y > canvas.height) {
      star.y = 0;
      star.x = Math.random() * canvas.width;
    }
  });

  // 5. Gemi Arkası Alev İzleri (Thruster Particles)
  if (Math.random() < 0.6) {
    state.thrusterParticles.push({
      x: shipCurrentX + (Math.random() - 0.5) * 12,
      y: canvas.height - 15,
      vx: (Math.random() - 0.5) * 1.0,
      vy: 2 + Math.random() * 3,
      radius: 2 + Math.random() * 3,
      alpha: 1.0,
      color: Math.random() < 0.6 ? '#ff6600' : '#ffaa00'
    });
  }
  
  // Thruster patiküllerini güncelle
  for (let i = state.thrusterParticles.length - 1; i >= 0; i--) {
    const p = state.thrusterParticles[i];
    p.x += p.vx;
    p.y += p.vy;
    p.alpha -= 0.04;
    p.radius = Math.max(0.1, p.radius - 0.1);
    if (p.alpha <= 0 || p.y > canvas.height) {
      state.thrusterParticles.splice(i, 1);
    }
  }

  // 6. Seviye Kontrolü (Her 150 puanda bir seviye atla, maks Level 4)
  const targetLevel = Math.min(4, Math.floor(state.score / 150) + 1);
  if (targetLevel > state.level) {
    state.level = targetLevel;
    sound.playSuccess();
    addFloatingText(canvas.width / 2, canvas.height / 2, `SEVİYE ${state.level}!`, "#39ff14");
    
    // Zorluğu artır
    enemySpawnInterval = Math.max(800, 1600 - (state.level - 1) * 250);
  }

  // 7. Düşman Yaratma Döngüsü
  // Seviye 3'te Boss dövüşü başlar. Boss varken normal düşmanlar daha az sıklıkla gelir.
  const canSpawnNormal = !state.boss;
  if (canSpawnNormal && (now - lastSpawnTime > enemySpawnInterval)) {
    spawnEnemy();
    lastSpawnTime = now;
  }

  // 8. Level 3 Boss Düşman Yönetimi
  if (state.level >= 3 && !state.boss && state.score < 450) {
    // Boss canlandır!
    state.boss = {
      x: canvas.width / 2,
      y: -60,
      targetY: 70,
      hp: 15,
      maxHp: 15,
      direction: 1.8,
      lastShootTime: 0
    };
    sound.playSuccess();
    addFloatingText(canvas.width / 2, canvas.height / 2 - 30, "🚨 UYARI: ANA GEMİ YAKLAŞIYOR!", "#ff0055");
  }

  // Boss Hareket & Silah Güncellemesi
  if (state.boss) {
    const boss = state.boss;
    
    // Giriş animasyonu (Yukarıdan aşağı yavaşça iner)
    if (boss.y < boss.targetY) {
      boss.y += 1;
    } else {
      // Sağa sola gezinme hareketi
      boss.x += boss.direction;
      if (boss.x < 50 || boss.x > canvas.width - 50) {
        boss.direction *= -1; // Yön değiştir
      }
      
      // Mermi ateşle (1.4 saniyede bir)
      if (now - boss.lastShootTime > 1400) {
        sound.playAlternativeClick();
        state.bossBullets.push({
          x: boss.x - 20,
          y: boss.y + 10,
          vy: 4
        });
        state.bossBullets.push({
          x: boss.x + 20,
          y: boss.y + 10,
          vy: 4
        });
        boss.lastShootTime = now;
      }
    }
  }

  // Boss mermilerini güncelle
  for (let i = state.bossBullets.length - 1; i >= 0; i--) {
    const bullet = state.bossBullets[i];
    bullet.y += bullet.vy;
    
    // Oyuncu gemisiyle boss mermisi çarpışma testi
    const distToShipX = Math.abs(bullet.x - shipCurrentX);
    const distToShipY = Math.abs(bullet.y - (canvas.height - SHIP_HEIGHT / 2));
    
    if (distToShipX < (SHIP_WIDTH / 2 + 5) && distToShipY < (SHIP_HEIGHT / 2 + 5)) {
      state.bossBullets.splice(i, 1);
      createExplosion(bullet.x, bullet.y, '#a12cff', 8);
      
      if (state.shieldActive) {
        sound.playAlternativeClick();
      } else {
        sound.playExplosion();
        state.lives--;
        screenShakeDuration = 12; // Sarsıntı
        if (state.lives <= 0) {
          stopGame();
          return;
        }
      }
      updateUIPanels();
      continue;
    }
    
    if (bullet.y > canvas.height) {
      state.bossBullets.splice(i, 1);
    }
  }

  // 9. Mermileri Güncelle
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    state.bullets[i].y -= state.bullets[i].speed;
    if (state.bullets[i].y < 0) {
      state.bullets.splice(i, 1);
    }
  }

  // 10. Düşmanları Güncelle
  for (let i = state.enemies.length - 1; i >= 0; i--) {
    const enemy = state.enemies[i];
    enemy.y += enemy.speed;
    
    // Gemiyle düşman çarpışma testi
    const distToShipX = Math.abs(enemy.x - shipCurrentX);
    const distToShipY = Math.abs(enemy.y - (canvas.height - SHIP_HEIGHT / 2));
    
    if (distToShipX < (SHIP_WIDTH / 2 + enemy.radius) && distToShipY < (SHIP_HEIGHT / 2 + enemy.radius)) {
      state.enemies.splice(i, 1);
      createExplosion(enemy.x, enemy.y, enemy.color, 18);
      
      if (state.shieldActive) {
        sound.playAlternativeClick();
      } else {
        sound.playExplosion();
        state.lives--;
        screenShakeDuration = 15; // Ekran sarsılsın
        if (state.lives <= 0) {
          stopGame();
          return;
        }
      }
      updateUIPanels();
      continue;
    }
    
    if (enemy.y > canvas.height + 20) {
      state.enemies.splice(i, 1);
    }
  }
  
  // 11. Güçlendiricileri (Powerups) Güncelle
  for (let i = state.powerups.length - 1; i >= 0; i--) {
    const pu = state.powerups[i];
    pu.y += pu.speed;
    
    // Oyuncu ile çarpışma testi (güçlendiriciyi alma)
    const dx = pu.x - shipCurrentX;
    const dy = pu.y - (canvas.height - SHIP_HEIGHT / 2);
    const dist = Math.sqrt(dx*dx + dy*dy);
    
    if (dist < SHIP_WIDTH / 2 + 12) {
      // Güçlendiriciyi topla!
      collectPowerup(pu);
      state.powerups.splice(i, 1);
      continue;
    }
    
    // Ekrandan çıkarsa sil
    if (pu.y > canvas.height + 20) {
      state.powerups.splice(i, 1);
    }
  }
  
  // 12. Oyuncu Lazerlerinin Çarpışmaları (Düşmanlar ve Boss ile)
  for (let b = state.bullets.length - 1; b >= 0; b--) {
    const bullet = state.bullets[b];
    let bulletRemoved = false;
    
    // A. Boss ile çarpışma testi
    if (state.boss) {
      const boss = state.boss;
      const dx = bullet.x - boss.x;
      const dy = bullet.y - boss.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      if (boss.y > 0 && dist < 45) { // Boss aktif ve menzildeyse
        boss.hp--;
        createExplosion(bullet.x, bullet.y, '#00f2fe', 4);
        sound.playExplosion();
        state.bullets.splice(b, 1);
        bulletRemoved = true;
        
        // Boss öldü mü?
        if (boss.hp <= 0) {
          sound.playGameOver(); // Boss ölüm sesi
          createExplosion(boss.x, boss.y, '#a12cff', 45);
          
          // Büyük ödül
          state.score += 100;
          addFloatingText(boss.x, boss.y, "+100 PUAN!", "#39ff14");
          
          // Kesinlikle kozmik bomba veya can düşür
          spawnSpecificPowerup(boss.x, boss.y, Math.random() < 0.5 ? "HEAL" : "BOMB");
          
          state.boss = null;
          updateUIPanels();
        }
      }
    }
    
    if (bulletRemoved) continue;
    
    // B. Normal Düşmanlar ile çarpışma testi
    for (let e = state.enemies.length - 1; e >= 0; e--) {
      const enemy = state.enemies[e];
      
      const dx = bullet.x - enemy.x;
      const dy = bullet.y - enemy.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      
      if (dist < enemy.radius + 4) {
        // Çarpışma!
        createExplosion(enemy.x, enemy.y, enemy.color, 12);
        sound.playExplosion();
        
        state.score += 10;
        
        // Puan yüzen yazısını ekle
        addFloatingText(enemy.x, enemy.y, "+10", enemy.color);
        
        // Rastgele güçlendirici düşme ihtimali (%16)
        if (Math.random() < 0.16) {
          spawnRandomPowerup(enemy.x, enemy.y);
        }
        
        state.enemies.splice(e, 1);
        state.bullets.splice(b, 1);
        updateUIPanels();
        break; 
      }
    }
  }
  
  // 13. Patlama Partiküllerini Güncelle
  for (let p = state.particles.length - 1; p >= 0; p--) {
    const particle = state.particles[p];
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.alpha -= 0.025;
    if (particle.alpha <= 0) {
      state.particles.splice(p, 1);
    }
  }

  // 14. Yüzen Yazıları Güncelle
  for (let t = state.floatingTexts.length - 1; t >= 0; t--) {
    const txt = state.floatingTexts[t];
    txt.y -= 0.8;
    txt.life--;
    if (txt.life <= 0) {
      state.floatingTexts.splice(t, 1);
    }
  }
}

// Rastgele güçlendirici yaratır ve düşürür
function spawnRandomPowerup(x, y) {
  const types = Object.keys(POWERUP_TYPES);
  const randomType = types[Math.floor(Math.random() * types.length)];
  spawnSpecificPowerup(x, y, randomType);
}

function spawnSpecificPowerup(x, y, type) {
  state.powerups.push({
    x,
    y,
    type,
    speed: 1.5
  });
}

// Güçlendirici toplandığında tetiklenen eylemler
function collectPowerup(pu) {
  sound.playSuccess();
  const info = POWERUP_TYPES[pu.type];
  addFloatingText(pu.x, pu.y, info.text, info.color);
  
  switch (pu.type) {
    case "HEAL":
      // Can yenileme (Maksimum 5 can)
      state.lives = Math.min(5, state.lives + 1);
      break;
    case "SHIELD":
      // Kalkan doldurma (%30 ekle, maks 100)
      state.shield = Math.min(100, state.shield + 30);
      break;
    case "DOUBLE":
      // Çift lazer namlusu süresi (8 saniye ekle)
      state.doubleShotTimeLeft = 8000;
      break;
    case "BOMB":
      // Kozmik bomba: ekrandaki tüm düşmanları yok et, puanlarını yarı oranlı ekle
      screenShakeDuration = 25; // Büyük sarsıntı
      state.enemies.forEach(enemy => {
        createExplosion(enemy.x, enemy.y, enemy.color, 10);
        state.score += 5; // Bomba ile öldürülenler +5 puan verir
      });
      state.enemies = [];
      sound.playExplosion();
      break;
  }
  
  updateUIPanels();
}

function spawnEnemy() {
  const isLvl2 = state.level >= 2;
  const isLvl4 = state.level >= 4;
  
  // Düşman tipi olasılıkları (seviyeye göre hızlı veya yavaş büyük düşmanlar gelir)
  let speed = 2.0 + Math.random() * 2.0;
  let radius = 14 + Math.random() * 12;
  let color = '#ff0055'; // Pembe/Kırmızı varsayılan
  
  const randVal = Math.random();
  
  if (isLvl4 && randVal < 0.25) {
    // Level 4'te hızlı küçük kaçak gemiler gelir
    speed = 5.5;
    radius = 9;
    color = '#39ff14'; // Parlak Yeşil
  } else if (isLvl2 && randVal < 0.3) {
    // Level 2 ve üstünde hızlı turuncu asteroitler
    speed = 4.0;
    radius = 11;
    color = '#ff9900'; // Turuncu
  } else if (randVal > 0.85) {
    // Büyük gri yavaş asteroitler
    speed = 1.3;
    radius = 28;
    color = '#e2e8f0'; // Beyaz/Gri
  }
  
  const x = radius + Math.random() * (canvas.width - radius * 2);
  
  state.enemies.push({
    x,
    y: -radius,
    radius,
    speed,
    color
  });
}

function createExplosion(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.2 + Math.random() * 3.5;
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      color,
      alpha: 1,
      radius: 0.8 + Math.random() * 2.0
    });
  }
}

function updateUIPanels() {
  document.getElementById('game-score').innerText = state.score;
  document.getElementById('game-lives').innerText = '❤️'.repeat(state.lives);
  document.getElementById('game-shield').innerText = `%${Math.round(state.shield)}`;
  
  const shieldVal = document.getElementById('game-shield');
  if (state.shieldActive) {
    shieldVal.style.color = '#a12cff';
    shieldVal.innerText += ' [AKTİF]';
  } else {
    shieldVal.style.color = '#00f2fe';
  }
  
  // Arayüze Seviye Göstergesini yazdır (Badge yanına ekle ya da konsola logla)
  const logoArea = document.querySelector('.logo-area .badge');
  if (logoArea && isPlaying) {
    logoArea.innerText = `Seviye ${state.level}`;
  }
}

function drawGame() {
  // Ekran sarsıntısı efekti (Ekran sarsıldıkça sahne rastgele ötelenir)
  ctx.save();
  if (screenShakeDuration > 0) {
    const shakeX = (Math.random() - 0.5) * 8;
    const shakeY = (Math.random() - 0.5) * 8;
    ctx.translate(shakeX, shakeY);
  }

  // Arka planı temizle
  ctx.fillStyle = 'rgba(5, 5, 10, 0.28)'; // Hareket izi için yarı saydam temizlik
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // 1. Parallaks Yıldızları Çiz
  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  state.stars.forEach(star => {
    ctx.fillRect(star.x, star.y, star.size, star.size);
  });
  
  // 2. Thruster Duman İzini Çiz
  state.thrusterParticles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.shadowBlur = p.radius * 2;
    ctx.shadowColor = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  
  // 3. Güçlendiricileri Çiz (Parıldayan neon kutucuklar)
  state.powerups.forEach(pu => {
    ctx.save();
    const info = POWERUP_TYPES[pu.type];
    ctx.shadowBlur = 12;
    ctx.shadowColor = info.color;
    ctx.strokeStyle = info.color;
    ctx.fillStyle = 'rgba(20, 25, 35, 0.85)';
    ctx.lineWidth = 2;
    
    // Yuvarlatılmış kapsül
    ctx.beginPath();
    ctx.arc(pu.x, pu.y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    
    // İç harf (H, S, D, B)
    ctx.fillStyle = info.color;
    ctx.font = 'bold 11px Outfit';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.label, pu.x, pu.y);
    ctx.restore();
  });
  
  // 4. Oyuncu Lazerlerini Çiz
  state.bullets.forEach(bullet => {
    ctx.save();
    ctx.shadowBlur = 12;
    ctx.shadowColor = '#00f2fe';
    ctx.fillStyle = '#00f2fe';
    ctx.fillRect(bullet.x - bullet.size / 2, bullet.y - 12, bullet.size, 12);
    ctx.restore();
  });
  
  // 5. Boss Düşmanını Çiz (Varsa)
  if (state.boss) {
    const boss = state.boss;
    ctx.save();
    ctx.shadowBlur = 25;
    ctx.shadowColor = '#a12cff';
    
    // Boss Gövde Çizimi
    ctx.strokeStyle = '#a12cff';
    ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(161, 44, 255, 0.15)';
    
    ctx.beginPath();
    ctx.moveTo(boss.x, boss.y - 25);
    ctx.lineTo(boss.x + 45, boss.y - 10);
    ctx.lineTo(boss.x + 35, boss.y + 20);
    ctx.lineTo(boss.x - 35, boss.y + 20);
    ctx.lineTo(boss.x - 45, boss.y - 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    
    // Boss Çekirdeği (Kırmızı Parlak)
    ctx.fillStyle = '#ff0055';
    ctx.shadowColor = '#ff0055';
    ctx.beginPath();
    ctx.arc(boss.x, boss.y + 2, 12, 0, Math.PI * 2);
    ctx.fill();
    
    // Boss Sağ/Sol Kanat Detayları
    ctx.strokeStyle = '#ff0055';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(boss.x - 45, boss.y - 10);
    ctx.lineTo(boss.x - 60, boss.y + 15);
    ctx.moveTo(boss.x + 45, boss.y - 10);
    ctx.lineTo(boss.x + 60, boss.y + 15);
    ctx.stroke();
    
    // Boss Can Barı (Health Bar)
    const barWidth = 80;
    const barHeight = 5;
    const bx = boss.x - barWidth / 2;
    const by = boss.y - 38;
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(bx, by, barWidth, barHeight);
    
    const hpPct = boss.hp / boss.maxHp;
    ctx.fillStyle = hpPct > 0.4 ? '#39ff14' : '#ff0055';
    ctx.fillRect(bx, by, barWidth * hpPct, barHeight);
    ctx.restore();
  }
  
  // 6. Boss Mermilerini Çiz
  state.bossBullets.forEach(bullet => {
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#ff0055';
    ctx.fillStyle = '#ff0055';
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  
  // 7. Normal Düşmanları Çiz
  state.enemies.forEach(enemy => {
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = enemy.color;
    ctx.strokeStyle = enemy.color;
    ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(20, 25, 35, 0.6)';
    
    // Çokgen kaya çizimi
    ctx.beginPath();
    const sides = 6;
    for (let s = 0; s < sides; s++) {
      const angle = (s / sides) * Math.PI * 2;
      const offset = (Math.sin(s * 15 + enemy.x) * 3);
      const r = enemy.radius + offset;
      const px = enemy.x + Math.cos(angle) * r;
      const py = enemy.y + Math.sin(angle) * r;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  });
  
  // 8. Patlama Partiküllerini Çiz
  state.particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
  
  // 9. Yüzen Bildirim Yazılarını Çiz
  state.floatingTexts.forEach(txt => {
    ctx.save();
    ctx.globalAlpha = Math.min(1.0, txt.life / 15);
    ctx.fillStyle = txt.color;
    // Özel başlık duyurusu ise daha kalın yap
    if (txt.text.includes("LEVEL") || txt.text.includes("ANA GEMİ") || txt.text.includes("BAŞLADI")) {
      ctx.font = 'extrabold 22px Outfit';
      ctx.shadowBlur = 15;
      ctx.shadowColor = txt.color;
    } else {
      ctx.font = 'bold 13px Outfit';
    }
    ctx.textAlign = 'center';
    ctx.fillText(txt.text, txt.x, txt.y);
    ctx.restore();
  });
  
  // 10. Oyuncu Uzay Gemisini Çiz
  ctx.save();
  ctx.translate(shipCurrentX, canvas.height - SHIP_HEIGHT / 2 - 10);
  
  // Lazer güçlendirici aktifse mavi alev halkası çiz
  if (state.doubleShotTimeLeft > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 242, 254, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, SHIP_WIDTH * 0.9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.shadowBlur = 15;
  ctx.shadowColor = '#00f2fe';
  ctx.strokeStyle = '#00f2fe';
  ctx.lineWidth = 2.5;
  ctx.fillStyle = 'rgba(0, 242, 254, 0.1)';
  
  ctx.beginPath();
  ctx.moveTo(0, -SHIP_HEIGHT / 2); // Burun
  ctx.lineTo(SHIP_WIDTH / 2, SHIP_HEIGHT / 2);
  ctx.lineTo(SHIP_WIDTH / 4, SHIP_HEIGHT / 4);
  ctx.lineTo(-SHIP_WIDTH / 4, SHIP_HEIGHT / 4);
  ctx.lineTo(-SHIP_WIDTH / 2, SHIP_HEIGHT / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  
  // Kalkan Aktif Daire Efekti
  if (state.shieldActive) {
    ctx.shadowBlur = 20;
    ctx.shadowColor = '#a12cff';
    ctx.strokeStyle = 'rgba(161, 44, 255, 0.85)';
    ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(161, 44, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(0, 0, SHIP_HEIGHT * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, SHIP_HEIGHT * 0.8 - (Date.now() / 9 % 10), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Sahne ötelemesini geri yükle (Sarsıntı sonu)
  ctx.restore();
  
  // Duraklatıldı Yazısı
  if (isPaused) {
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 24px Outfit';
    ctx.textAlign = 'center';
    ctx.fillText('OYUN DURAKLATILDI', canvas.width / 2, canvas.height / 2 - 10);
    
    ctx.font = '14px Outfit';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('Kaşlarınızı tekrar kaldırarak devam ettirin.', canvas.width / 2, canvas.height / 2 + 15);
    ctx.restore();
  }
}
