// ═══════════════════════════════════════════════
//  Arona Chatbot — app.js
// ═══════════════════════════════════════════════

// ── Refs ─────────────────────────────────────────
const sprite       = document.getElementById('sprite');
const spriteWrap   = document.getElementById('sprite-wrap');
const bubbleWrap   = document.getElementById('bubble-wrap');
const bubbleText   = document.getElementById('bubble-text');
const typingDots   = document.getElementById('typing-dots');
const inp          = document.getElementById('inp');
const btn          = document.getElementById('btn');
const historyList  = document.getElementById('history-list');
const historyPanel = document.getElementById('history-panel');

// ── Sprite map ────────────────────────────────────
const SPRITE_MAP = {
  happy:        'Arona_01.png',
  content:      'Arona_01.png',
  serene:       'Arona_32.png',
  excited:      'Arona_02.png',
  surprised:    'Arona_02.png',
  annoyed:      'Arona_03.png',
  pouty:        'Arona_04.png',
  flustered:    'Arona_07.png',
  embarrassed:  'Arona_07.png',
  bashful:      'Arona_09.png',
  overwhelmed:  'Arona_10.png',
  delighted:    'Arona_11.png',
  love:         'Arona_11.png',
  playful:      'Arona_12.png',
  smug:         'Arona_13.png',
  shocked:      'Arona_14.png',
  nervous:      'Arona_15.png',
  confused:     'Arona_29.png',
  dizzy:        'Arona_30.png',
  determined:   'Arona_21.png',
  tired:        'Arona_25.png',
  unamused:     'Arona_26.png',
  upset:        'Arona_27.png',
  angry:        'Arona_28.png',
  sad:          'Arona_27.png',
  shy:          'Arona_99.png',
  neutral:      'Arona_05.png',
  happy_talking:'Arona_31.png',
};

// ── Typewriter speeds (ms per char) ──────────────
const TW_SPEED = {
  excited: 18, shocked: 14, angry: 16, overwhelmed: 15,
  happy: 28, delighted: 24, love: 26, playful: 22,
  tired: 52, serene: 46, sad: 44,
  confused: 30, dizzy: 30,
  default: 32
};

// ── Body animation per emotion ────────────────────
const BODY_ANIM = {
  shocked:     'vibrate 0.6s ease',
  angry:       'shake-h 0.55s ease',
  annoyed:     'shake-h-slow 0.7s ease',
  pouty:       'shake-h-slow 0.7s ease',
  happy:       'nod 0.5s ease',
  delighted:   'nod 0.5s ease',
  love:        'nod 0.5s ease',
  excited:     'bounce 0.55s ease',
  overwhelmed: 'vibrate 0.8s ease',
  confused:    'wobble 0.7s ease',
  dizzy:       'wobble 0.9s ease',
  tired:       'droop 0.8s ease',
  serene:      'floatAnim 1.2s ease',
  content:     'floatAnim 1.2s ease',
};

// ── Float text colors ─────────────────────────────
const FLOAT_COLORS = {
  sigh:    '#a0b0d0',
  sniffle: '#ffb0c8',
  sob:     '#80a8ff',
  yawn:    '#b0c8e0',
  default: '#c0d4ff'
};

// ═══════════════════════════════════════════════
//  IDLE WALK
// ═══════════════════════════════════════════════
const WALK_POS = [15, 25, 35, 45, 30];
let curPos    = 50;
let isTalking = false;
let idleTimer = null;

function nextPos() {
  const opts = WALK_POS.filter(p => Math.abs(p - curPos) > 14);
  return opts[Math.floor(Math.random() * opts.length)] || 50;
}

function walkTo(pct, cb) {
  if (isTalking) { if (cb) cb(); return; }
  const goLeft = pct < curPos;
  sprite.style.transform = goLeft ? 'scaleX(-1)' : 'scaleX(1)';
  sprite.style.animation = 'walkBob 0.45s ease-in-out infinite';
  spriteWrap.style.left = pct + '%';
  curPos = pct;
  setTimeout(() => {
    sprite.style.animation = '';
    sprite.style.transform = 'scaleX(1)';
    if (cb) cb();
  }, 3600);
}

function scheduleWalk() { /* disabled - sprite in fixed column */ }
function snapAttention() { sprite.style.animation = 'attentionBounce 0.5s ease'; setTimeout(() => { sprite.style.animation = ''; }, 600); }
function releaseAttention() { isTalking = false; }

// ═══════════════════════════════════════════════
//  SPRITE
// ═══════════════════════════════════════════════
function setSprite(emotion) {
  const file = SPRITE_MAP[emotion] || 'Arona_05.png';
  if (sprite.src.endsWith(file)) return;
  sprite.classList.add('swap-out');
  setTimeout(() => {
    sprite.src = '/static/sprites/' + file;
    sprite.classList.remove('swap-out');
  }, 180);
}

function playBodyAnim(emotion) {
  const anim = BODY_ANIM[emotion];
  if (!anim) return;
  sprite.style.animation = anim;
  setTimeout(() => { sprite.style.animation = ''; }, 900);
}

// ═══════════════════════════════════════════════
//  FLOATING ACTION TEXT
// ═══════════════════════════════════════════════
function spawnFloat(text, emotion) {
  const rect  = sprite.getBoundingClientRect();
  const x     = rect.left + rect.width * 0.5 + (Math.random() - 0.5) * 60;
  const y     = rect.top  + rect.height * 0.25;
  const key   = text.split('*').join('').toLowerCase();
  const color = FLOAT_COLORS[key] || FLOAT_COLORS.default;
  const bigEmotions = ['shocked', 'overwhelmed', 'angry'];
  const scale = bigEmotions.includes(emotion) ? 1.35 : 1.05;

  const el = document.createElement('div');
  el.className = 'float-text';
  el.style.left      = x + 'px';
  el.style.top       = y + 'px';
  el.style.fontSize  = scale + 'rem';
  el.style.color     = color;
  el.textContent     = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

// ═══════════════════════════════════════════════
//  TEXT PARSER  (no regex needed)
// ═══════════════════════════════════════════════
function parseParts(text) {
  const parts = [];
  let i = 0;
  let buf = '';

  while (i < text.length) {
    // Thought: (...)
    if (text[i] === '(') {
      const end = text.indexOf(')', i);
      if (end !== -1) {
        if (buf) { parts.push({ type: 'normal', text: buf }); buf = ''; }
        parts.push({ type: 'thought', text: text.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }
    // Action: *...*
    if (text[i] === '*') {
      const end = text.indexOf('*', i + 1);
      if (end !== -1) {
        if (buf) { parts.push({ type: 'normal', text: buf }); buf = ''; }
        parts.push({ type: 'action', text: text.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }
    buf += text[i];
    i++;
  }
  if (buf) parts.push({ type: 'normal', text: buf });
  return parts;
}

// ═══════════════════════════════════════════════
//  TYPEWRITER + BUBBLE
// ═══════════════════════════════════════════════
let twTimer = null;

function renderBubble(text, emotion) {
  clearTimeout(twTimer);
  bubbleText.innerHTML = '';
  typingDots.classList.remove('show');
  bubbleWrap.classList.add('visible');

  const isDizzy = (emotion === 'dizzy' || emotion === 'confused');
  const speed   = TW_SPEED[emotion] || TW_SPEED.default;
  const parts   = parseParts(text);

  // Build char list, spawn floats for actions
  const chars = [];
  for (const p of parts) {
    if (p.type === 'action') {
      spawnFloat(p.text, emotion);
      continue;
    }
    for (const ch of p.text) {
      chars.push({ ch, type: p.type });
    }
  }

  // Create hidden spans
  const spans = chars.map(({ ch, type }) => {
    const s = document.createElement('span');
    if (type === 'thought') s.className = 'thought-text';
    if (isDizzy) s.classList.add('spiral-char');
    s.textContent = ch;
    s.style.opacity = '0';
    bubbleText.appendChild(s);
    return s;
  });

  // Blinking cursor
  const cursor = document.createElement('span');
  cursor.className = 'tw-cursor';
  bubbleText.appendChild(cursor);

  // Reveal chars one by one
  let i = 0;
  function tick() {
    if (i >= spans.length) { cursor.remove(); return; }
    spans[i].style.opacity = '1';
    const ch = spans[i].textContent;
    i++;
    const pause = '.!?♪'.includes(ch) ? speed * 6
                : ',、'.includes(ch)   ? speed * 3
                : speed;
    twTimer = setTimeout(tick, pause);
  }
  tick();
}

function showTyping() {
  bubbleText.innerHTML = '';
  typingDots.classList.add('show');
  bubbleWrap.classList.add('visible');
}

function hideBubble() {
  bubbleWrap.classList.remove('visible');
  typingDots.classList.remove('show');
}

// ═══════════════════════════════════════════════
//  HISTORY
// ═══════════════════════════════════════════════
function addHistory(role, text) {
  const d   = document.createElement('div');
  d.className = 'history-msg ' + role;
  const who = role === 'arona' ? 'Arona' : 'Sensei';
  const txt = text.split('\n').join('<br>');
  d.innerHTML = `<div class="who">${who}</div><div class="txt">${txt}</div>`;
  historyList.appendChild(d);
  historyList.scrollTop = historyList.scrollHeight;
}

function toggleHistory() {
  historyPanel.classList.toggle('open');
}

// ═══════════════════════════════════════════════
//  SEND / RESET
// ═══════════════════════════════════════════════
let sending = false;

async function send() {
  if (sending) return;
  const text = inp.value.trim();
  if (!text) return;

  sending = true;
  inp.value = '';
  inp.style.height = 'auto';
  btn.disabled = true;

  addHistory('user', text);
  snapAttention();
  showTyping();

  try {
    const r = await fetch('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text })
    });
    const data = await r.json();
    const emotion = data.emotion || 'neutral';

    setSprite(emotion);
    playBodyAnim(emotion);
    renderBubble(data.response, emotion);
    addHistory('arona', data.response);
    if (data.trust !== undefined) updateTrust(data.trust, data.tier);

    // Arona decided to issue a drawing challenge
    if (data.drawing_challenge && data.drawing_subject) {
      setTimeout(() => startDrawingChallenge(data.drawing_subject), 2800);
    }

  } catch (err) {
    console.error(err);
    renderBubble('...S-sorry Sensei, something went wrong!', 'nervous');
    setSprite('nervous');
  }

  btn.disabled = false;
  sending = false;
  releaseAttention();
}

async function resetChat() {
  await fetch('/reset', { method: 'POST' });
  hideBubble();
  historyList.innerHTML = '';
  setSprite('neutral');
}

// ═══════════════════════════════════════════════
//  EVENTS
// ═══════════════════════════════════════════════
btn.addEventListener('click', send);

inp.addEventListener('keydown', function (e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    e.stopPropagation();
    send();
  }
});

inp.addEventListener('input', function () {
  this.style.height = 'auto';
  this.style.height = Math.min(this.scrollHeight, 90) + 'px';
});

// ── Trust UI ──────────────────────────────────────
const trustBar   = document.getElementById('trust-bar');
const trustValue = document.getElementById('trust-value');

const TIER_COLORS = {
  cold:     'linear-gradient(90deg, #6080a0, #8090b0)',
  warming:  'linear-gradient(90deg, #7aaeff, #a78bfa)',
  attached: 'linear-gradient(90deg, #ff9de2, #a78bfa)'
};

let currentTier = 'cold';

function updateTrust(trust, tier) {
  trustBar.style.width = trust + '%';
  trustBar.style.background = TIER_COLORS[tier] || TIER_COLORS.warming;
  trustValue.textContent = trust;

  if (tier !== currentTier) {
    currentTier = tier;
    onTierChange(tier);
  }
}

function onTierChange(tier) {
  // Flash the trust bar
  trustBar.style.transform = 'scaleX(1.05)';
  setTimeout(() => { trustBar.style.transform = 'scaleX(1)'; }, 300);
}

// Sync trust on page load
async function syncSession() {
  try {
    const r = await fetch('/session');
    const data = await r.json();
    updateTrust(data.trust, data.tier);
    currentTier = data.tier;
  } catch(e) { /* silent fail */ }
}

syncSession();
