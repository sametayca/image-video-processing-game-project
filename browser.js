/**
 * browser.js - Sanal Klavye ve Gaze (Bakış/Kafa) Tarayıcı Modülü
 */
import { sound } from './utils.js';

// Sanal klavye tuş düzeni (Türkçe Q Klavye esintili)
const KEYBOARD_LAYOUT = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'Ğ', 'Ü'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ş', 'İ', 'I'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Ö', 'Ç', '.', ',', '?'],
  ['SPACE']
];

let currentHoveredElement = null;

// Sanal klavyeyi HTML içinde dinamik olarak oluşturur
export function initVirtualKeyboard(onKeyPressCallback) {
  const container = document.getElementById('virtual-keyboard');
  if (!container) return;
  
  container.innerHTML = ''; // Temizle
  
  KEYBOARD_LAYOUT.forEach(row => {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'keyboard-row';
    
    row.forEach(char => {
      const keyBtn = document.createElement('button');
      keyBtn.className = 'key';
      keyBtn.innerText = char === 'SPACE' ? 'BOŞLUK' : char;
      keyBtn.setAttribute('data-char', char);
      
      // Standart tıklama olayını ekle (temassız tıklandığında da tetiklenecek)
      keyBtn.addEventListener('click', () => {
        sound.playClick();
        flashElement(keyBtn);
        if (onKeyPressCallback) {
          onKeyPressCallback(char);
        }
      });
      
      rowDiv.appendChild(keyBtn);
    });
    
    container.appendChild(rowDiv);
  });

  // Hızlı cümle butonlarına tıklama olayını ekle
  document.querySelectorAll('.phrase-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      sound.playSuccess();
      flashElement(btn);
      const text = btn.innerText;
      const textArea = document.getElementById('browser-text-area');
      if (textArea) {
        // Metin boşsa doğrudan ekle, doluysa başına boşluk ekle
        textArea.value = textArea.value ? textArea.value + ' ' + text : text;
      }
    });
  });
}

// Butona tıklandığında görsel olarak yanıp sönmesini sağlar
function flashElement(element) {
  element.classList.add('activated');
  setTimeout(() => {
    element.classList.remove('activated');
  }, 180);
}

/**
 * Ekrandaki kafa imlecini (face-cursor) günceller.
 * İmlecin altındaki elemanı bulur ve hover (üzerine gelme) efektini yönetir.
 */
export function updateFaceCursor(x, y) {
  const cursor = document.getElementById('face-cursor');
  if (!cursor) return;
  
  // İmleci konumlandır (fixed olarak ekranda hareket eder)
  cursor.style.left = `${x}px`;
  cursor.style.top = `${y}px`;
  
  // İmlecin tam altındaki elementi bul
  // cursor elemanının css'inde pointer-events: none olduğu için arkasındaki elementi yakalarız.
  let hovered = document.elementFromPoint(x, y);
  
  if (!hovered) return;

  // En yakın tıklanabilir elementi bulmaya çalış (button veya key)
  const clickable = hovered.closest('button, .key, .phrase-btn, input[type="range"], .tab-btn');

  if (clickable !== currentHoveredElement) {
    // Eski elemandan hover sınıfını kaldır
    if (currentHoveredElement) {
      currentHoveredElement.classList.remove('gaze-hover', 'hovered');
    }
    
    // Yeni elemana hover sınıfı ekle
    currentHoveredElement = clickable;
    
    if (currentHoveredElement) {
      currentHoveredElement.classList.add(
        currentHoveredElement.classList.contains('key') || currentHoveredElement.classList.contains('phrase-btn') 
        ? 'gaze-hover' 
        : 'hovered'
      );
    }
  }
}

/**
 * İmlecin üzerinde durduğu (hover olduğu) elementi tetikler (tıklar)
 * clickType: 'primary' (sol göz kırpma) veya 'secondary' (ağız açma)
 */
export function triggerClickAtCursor(clickType = 'primary') {
  if (!currentHoveredElement) return null;
  
  const cursor = document.getElementById('face-cursor');
  if (cursor) {
    const className = clickType === 'primary' ? 'clicking' : 'alternative';
    cursor.classList.add(className);
    setTimeout(() => cursor.classList.remove(className), 250);
  }
  
  // Elemana programatik olarak tıklama yap
  currentHoveredElement.click();
  
  return currentHoveredElement.innerText || currentHoveredElement.id;
}

/**
 * Text-to-Speech (Metin Seslendirme) özelliğini başlatır
 */
export function speakText(text) {
  if (!text.trim()) {
    sound.playAlternativeClick();
    return;
  }
  
  // Eğer konuşma devam ediyorsa durdur
  if (window.speechSynthesis.speaking) {
    window.speechSynthesis.cancel();
  }
  
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'tr-TR'; // Türkçe seslendirme
  
  // Türkçe ses var mı kontrol et, varsa onu kullan
  const voices = window.speechSynthesis.getVoices();
  const trVoice = voices.find(voice => voice.lang.includes('tr') || voice.lang.includes('TR'));
  if (trVoice) {
    utterance.voice = trVoice;
  }
  
  window.speechSynthesis.speak(utterance);
}

/**
 * Metin editörü kontrollerini başlatır
 */
export function initEditorControls() {
  const textArea = document.getElementById('browser-text-area');
  const btnSpeak = document.getElementById('btn-speak');
  const btnClear = document.getElementById('btn-clear');
  const btnBackspace = document.getElementById('btn-backspace');
  
  if (!textArea) return;
  
  // Seslendir
  btnSpeak.addEventListener('click', () => {
    speakText(textArea.value);
  });
  
  // Temizle
  btnClear.addEventListener('click', () => {
    sound.playAlternativeClick();
    textArea.value = '';
  });
  
  // Geri Sil
  btnBackspace.addEventListener('click', () => {
    sound.playClick();
    textArea.value = textArea.value.slice(0, -1);
  });
}
