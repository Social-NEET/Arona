// ═══════════════════════════════════════════════
//  petting.js — Arona petting interaction
// ═══════════════════════════════════════════════

const petSprite = document.getElementById('sprite');

// ── Petting state ─────────────────────────────
let isPetting        = false;
let petIntensity     = 0;       // 0-100, how flustered she is
let petZoneCounts    = {};      // which zones were touched
let lastPetTime      = 0;
let petSpeed         = 0;       // pixels/ms
let lastPetX         = 0;
let lastPetY         = 0;
let overwhelmTimer   = null;
let intensityDecay   = null;
let isOverwhelmed    = false;
let petMoveHistory   = [];      // for speed calculation

const OVERWHELM_THRESHOLD = 75;
const INTENSITY_DECAY_RATE = 8;   // per second
const INTENSITY_GAIN_SLOW  = 2;
const INTENSITY_GAIN_FAST  = 6;

// ── Zone definitions (% from top of sprite) ──
// We sample the Y position as a fraction of sprite height
const ZONES = [
  { name: 'hair',      yMin: 0.00, yMax: 0.12 },
  { name: 'head',      yMin: 0.08, yMax: 0.20 },
  { name: 'cheeks',    yMin: 0.16, yMax: 0.26 },
  { name: 'shoulders', yMin: 0.25, yMax: 0.36 },
  { name: 'chest',     yMin: 0.34, yMax: 0.48 },
  { name: 'tummy',     yMin: 0.46, yMax: 0.62 },
  { name: 'hips',      yMin: 0.60, yMax: 0.80 },
  { name: 'arms',      yMin: 0.28, yMax: 0.65 },  // detected by x position
];

function getZone(x, y) {
  const rect = petSprite.getBoundingClientRect();
  const relY  = (y - rect.top)  / rect.height;
  const relX  = (x - rect.left) / rect.width;

  // Arms: far left or far right of sprite
  if (relX < 0.22 || relX > 0.78) {
    if (relY > 0.28 && relY < 0.65) return 'arms';
  }

  for (const zone of ZONES) {
    if (zone.name === 'arms') continue;
    if (relY >= zone.yMin && relY < zone.yMax) return zone.name;
  }
  return 'tummy';
}

function isOverSprite(x, y) {
  const rect = petSprite.getBoundingClientRect();
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

// ── Glow effect ────────────────────────────────
let glowPulseTimer = null;
let currentGlow    = 0;

function setGlow(intensity) {
  // intensity 0-100 → subtle pink drop shadow
  const alpha  = Math.min(0.55, intensity / 100 * 0.55);
  const blur   = 8 + intensity / 100 * 16;
  const spread = intensity / 100 * 4;
  petSprite.style.filter = intensity > 0
    ? `drop-shadow(0 0 ${blur}px rgba(255,180,210,${alpha})) drop-shadow(0 ${spread}px ${blur}px rgba(255,160,200,${alpha * 0.6}))`
    : 'drop-shadow(0 8px 32px rgba(122,174,255,0.2))';
}

function updateGlow() {
  currentGlow = Math.min(100, petIntensity);
  setGlow(currentGlow);
}

// ── Cursor ─────────────────────────────────────
// Prevent browser from dragging the image
petSprite.addEventListener('dragstart', (e) => e.preventDefault());
petSprite.addEventListener('mousedown', (e) => e.preventDefault());

// Cursor — just pointer when over sprite, nothing fancy
petSprite.style.cursor = 'pointer';

// ── Speed calculation ──────────────────────────
function calcSpeed(x, y, time) {
  petMoveHistory.push({ x, y, time });
  // Keep last 150ms of history
  petMoveHistory = petMoveHistory.filter(p => time - p.time < 150);
  if (petMoveHistory.length < 2) return 0;
  const oldest = petMoveHistory[0];
  const dx = x - oldest.x;
  const dy = y - oldest.y;
  const dt = time - oldest.time;
  return dt > 0 ? Math.sqrt(dx * dx + dy * dy) / dt : 0;
}

// ── Overwhelm murmurs ─────────────────────────
const MURMURS = [
  '...♡', 'mm...', '...h', 'S-sensei...', '...♡♡',
  '...a', 'nn...', '...', '...♡', 'mm...'
];

let murmurInterval = null;

function startMurmuring() {
  if (murmurInterval) return;
  murmurInterval = setInterval(() => {
    if (isOverwhelmed && isPetting) {
      const m = MURMURS[Math.floor(Math.random() * MURMURS.length)];
      showMurmur(m);
    }
  }, 1800);
}

function stopMurmuring() {
  clearInterval(murmurInterval);
  murmurInterval = null;
}

function showMurmur(text) {
  // Show in bubble without typewriter — just appears softly
  if (typeof bubbleWrap === 'undefined') return;
  bubbleWrap.classList.add('visible');
  bubbleText.innerHTML = '';
  typingDots.classList.remove('show');
  const span = document.createElement('span');
  span.style.cssText = 'color:#c084b8; font-style:italic; opacity:0; transition:opacity 0.4s ease;';
  span.textContent = text;
  bubbleText.appendChild(span);
  setTimeout(() => { span.style.opacity = '1'; }, 30);
}

// ── Mouse events ───────────────────────────────
let isMouseDown = false;

petSprite.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return; // left click only
  isMouseDown = true;
  isPetting   = true;
  lastPetX    = e.clientX;
  lastPetY    = e.clientY;
  lastPetTime = Date.now();

  // Start intensity decay loop
  clearInterval(intensityDecay);
  intensityDecay = setInterval(() => {
    if (!isPetting) {
      petIntensity = Math.max(0, petIntensity - INTENSITY_DECAY_RATE / 10);
      if (petIntensity <= 0) {
        isOverwhelmed = false;
        stopMurmuring();
        setGlow(0);
      }
      updateGlow();
    }
  }, 100);
});

// Release anywhere on the page
document.addEventListener('mouseup', (e) => {
  if (!isMouseDown) return;
  isMouseDown = false;

  if (!isPetting) return;
  isPetting = false;

  // Only generate response if actually petted enough
  const totalPets = Object.values(petZoneCounts).reduce((a, b) => a + b, 0);
  if (totalPets < 5) {
    petZoneCounts = {};
    return;
  }

  if (isOverwhelmed) {
    stopMurmuring();
    setTimeout(() => {
      isOverwhelmed = false;
      petIntensity  = Math.max(0, petIntensity - 30);
      petZoneCounts = {};
      setSprite('embarrassed');
      updateGlow();
    }, 1200);
    return;
  }

  generatePetResponse();
});

petSprite.addEventListener('mousemove', (e) => {
  if (!isMouseDown || !isPetting) return;
  const now   = Date.now();
  const speed = calcSpeed(e.clientX, e.clientY, now);
  petSpeed = speed;

  // Gain intensity based on speed
  const gain = speed > 0.8 ? INTENSITY_GAIN_FAST : INTENSITY_GAIN_SLOW;
  petIntensity = Math.min(100, petIntensity + gain * 0.08);

  // Track zones
  const zone = getZone(e.clientX, e.clientY);
  petZoneCounts[zone] = (petZoneCounts[zone] || 0) + 1;

  // Check overwhelm
  if (petIntensity >= OVERWHELM_THRESHOLD && !isOverwhelmed) {
    isOverwhelmed = true;
    setSprite('dizzy');
    startMurmuring();
  }

  // Sprite reaction at medium intensity
  if (petIntensity > 40 && petIntensity < OVERWHELM_THRESHOLD) {
    setSprite('bashful');
  } else if (petIntensity > 20 && petIntensity <= 40) {
    setSprite('flustered');
  }

  updateGlow();
  lastPetX    = e.clientX;
  lastPetY    = e.clientY;
  lastPetTime = now;
});

// If mouse leaves window while held, cancel petting cleanly
petSprite.addEventListener('mouseleave', () => {
  if (!isMouseDown) return;
  // still held — keep isPetting true so moving back continues
});

// ── Response generation ────────────────────────
async function generatePetResponse() {
  const zones = Object.entries(petZoneCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([z]) => z);

  const wasfast   = petSpeed > 0.8;
  const intensity = petIntensity;
  petZoneCounts   = {};

  if (zones.length === 0) return;

  showTyping();

  const zoneDesc   = zones.join(', ');
  const speedDesc  = wasfast ? 'quickly and energetically' : 'gently and softly';
  const flustLevel = intensity > 60 ? 'extremely flustered, barely able to speak'
                   : intensity > 35 ? 'quite flustered and embarrassed'
                   : 'a little surprised and flustered';

  try {
    const r = await fetch('/pet', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ zones: zoneDesc, speed: speedDesc, flustering: flustLevel })
    });
    const data = await r.json();
    const emotion = data.emotion || 'embarrassed';
    setSprite(emotion);
    renderBubble(data.response, emotion);
    if (data.trust !== undefined) updateTrust(data.trust, data.tier);
  } catch (err) {
    console.error(err);
  }

  // Decay intensity after responding
  petIntensity = Math.max(0, petIntensity - 20);
  updateGlow();
}
