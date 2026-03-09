// ═══════════════════════════════════════════════
//  tablet.js — Drawing challenge system
// ═══════════════════════════════════════════════

const tabletOverlay  = document.getElementById('tablet-overlay');
const tabletPrompt   = document.getElementById('tablet-prompt-text');
const drawingCanvas  = document.getElementById('drawing-canvas');
const sceneOverlay   = document.getElementById('scene-overlay');
const btnSkip        = document.getElementById('btn-skip');
const btnSubmit      = document.getElementById('btn-submit');
const toolBrush      = document.getElementById('tool-brush');
const toolEraser     = document.getElementById('tool-eraser');
const toolClear      = document.getElementById('tool-clear');
const colorPalette   = document.getElementById('color-palette');

let ctx = null;
function getCtx() {
  if (!ctx) ctx = drawingCanvas.getContext('2d');
  return ctx;
}

// ── Canvas setup ──────────────────────────────
function resizeCanvas() {
  const wrap = document.getElementById('tablet-canvas-wrap');
  const w    = wrap.clientWidth;
  const h    = Math.round(w * 0.6);
  drawingCanvas.width  = w;
  drawingCanvas.height = h;
  getCtx().fillStyle = '#ffffff';
  getCtx().fillRect(0, 0, w, h);
}

// ── Drawing state ─────────────────────────────
let isDrawing   = false;
let currentTool = 'brush';
let currentColor = '#1a1f3a';
let brushSize    = 4;
let lastX = 0;
let lastY = 0;
let currentSubject = '';

const PALETTE_COLORS = [
  '#1a1f3a', // dark blue (default)
  '#7aaeff', // sky blue
  '#ff9de2', // pink
  '#a78bfa', // purple
  '#ffd166', // yellow
  '#06d6a0', // mint
  '#ef476f', // red
  '#ffffff', // white
];

function buildPalette() {
  colorPalette.innerHTML = '';
  PALETTE_COLORS.forEach(color => {
    const swatch = document.createElement('div');
    swatch.className = 'color-swatch' + (color === currentColor ? ' active' : '');
    swatch.style.background = color;
    if (color === '#ffffff') {
      swatch.style.border = '2px solid #ccd0e0';
    }
    swatch.addEventListener('click', () => {
      document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
      swatch.classList.add('active');
      currentColor = color;
      currentTool = 'brush';
      toolBrush.classList.add('active');
      toolEraser.classList.remove('active');
    });
    colorPalette.appendChild(swatch);
  });
}

// ── Drawing functions ─────────────────────────
function getPos(e) {
  const rect = drawingCanvas.getBoundingClientRect();
  const scaleX = drawingCanvas.width  / rect.width;
  const scaleY = drawingCanvas.height / rect.height;
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top)  * scaleY
  };
}

function startDraw(e) {
  e.preventDefault();
  isDrawing = true;
  const pos = getPos(e);
  lastX = pos.x;
  lastY = pos.y;
  getCtx().beginPath();
  getCtx().arc(lastX, lastY, (currentTool === 'eraser' ? brushSize * 3 : brushSize) / 2, 0, Math.PI * 2);
  getCtx().fillStyle = currentTool === 'eraser' ? '#ffffff' : currentColor;
  getCtx().fill();
}

function draw(e) {
  e.preventDefault();
  if (!isDrawing) return;
  const pos = getPos(e);
  getCtx().beginPath();
  getCtx().moveTo(lastX, lastY);
  getCtx().lineTo(pos.x, pos.y);
  getCtx().strokeStyle = currentTool === 'eraser' ? '#ffffff' : currentColor;
  getCtx().lineWidth   = currentTool === 'eraser' ? brushSize * 3 : brushSize;
  getCtx().lineCap     = 'round';
  getCtx().lineJoin    = 'round';
  getCtx().stroke();
  lastX = pos.x;
  lastY = pos.y;
}

function stopDraw(e) {
  isDrawing = false;
}

function clearCanvas() {
  getCtx().fillStyle = '#ffffff';
  getCtx().fillRect(0, 0, drawingCanvas.width, drawingCanvas.height);
}

function isCanvasBlank() {
  const data = getCtx().getImageData(0, 0, drawingCanvas.width, drawingCanvas.height).data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] !== 255 || data[i+1] !== 255 || data[i+2] !== 255) return false;
  }
  return true;
}

// ── Canvas events ─────────────────────────────
drawingCanvas.addEventListener('mousedown',  startDraw);
drawingCanvas.addEventListener('mousemove',  draw);
drawingCanvas.addEventListener('mouseup',    stopDraw);
drawingCanvas.addEventListener('mouseleave', stopDraw);
drawingCanvas.addEventListener('touchstart', startDraw, { passive: false });
drawingCanvas.addEventListener('touchmove',  draw,      { passive: false });
drawingCanvas.addEventListener('touchend',   stopDraw);

// ── Tool buttons ──────────────────────────────
toolBrush.addEventListener('click', () => {
  currentTool = 'brush';
  toolBrush.classList.add('active');
  toolEraser.classList.remove('active');
});

toolEraser.addEventListener('click', () => {
  currentTool = 'eraser';
  toolEraser.classList.add('active');
  toolBrush.classList.remove('active');
});

toolClear.addEventListener('click', clearCanvas);

// ── Scene transition helpers ──────────────────
function fadeToScene(bgUrl, onDone) {
  sceneOverlay.classList.add('fade-in');
  setTimeout(() => {
    document.getElementById('bg').style.backgroundImage = `url('${bgUrl}')`;
    sceneOverlay.classList.remove('fade-in');
    sceneOverlay.classList.add('fade-out');
    setTimeout(() => {
      sceneOverlay.classList.remove('fade-out');
      if (onDone) onDone();
    }, 500);
  }, 500);
}

function fadeBackToRoom(onDone) {
  sceneOverlay.classList.add('fade-in');
  setTimeout(() => {
    document.getElementById('bg').style.backgroundImage = `url('/static/bg/BG_AronaRoom_In.jpg')`;
    sceneOverlay.classList.remove('fade-in');
    sceneOverlay.classList.add('fade-out');
    setTimeout(() => {
      sceneOverlay.classList.remove('fade-out');
      if (onDone) onDone();
    }, 500);
  }, 500);
}

// ── Main flow ─────────────────────────────────
async function startDrawingChallenge(subject) {
  currentSubject = subject;

  // Sprite fades out
  const sprite = document.getElementById('sprite');
  sprite.style.transition = 'opacity 0.5s ease';
  sprite.style.opacity = '0';

  // Transition to pointing background
  fadeToScene('/static/bg/BG_CS_Arona2_01.jpg', () => {
    tabletPrompt.textContent = currentSubject;

    // After a moment, slide in the tablet
    setTimeout(() => {
      resizeCanvas();
      buildPalette();
      clearCanvas();
      tabletOverlay.classList.add('visible');
    }, 800);
  });
}

async function submitDrawing(skipped) {
  tabletOverlay.classList.remove('visible');

  // Show loading bubble
  showTyping();

  let payload;
  if (skipped || isCanvasBlank()) {
    payload = { subject: currentSubject, skipped: true };
  } else {
    const imageData = drawingCanvas.toDataURL('image/png').split(',')[1];
    payload = { subject: currentSubject, image: imageData, skipped: false };
  }

  try {
    const r    = await fetch('/rate-drawing', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload)
    });
    const data = await r.json();
    const emotion = data.emotion || 'surprised';

    // Fade back to room, bring sprite back
    fadeBackToRoom(() => {
      const sprite = document.getElementById('sprite');
      setSprite(emotion);
      sprite.style.opacity = '1';
      renderBubble(data.response, emotion);
      playBodyAnim(emotion);
      if (data.trust !== undefined) updateTrust(data.trust, data.tier);
    });

  } catch (err) {
    console.error(err);
    fadeBackToRoom(() => {
      const sprite = document.getElementById('sprite');
      sprite.style.opacity = '1';
      renderBubble('...S-something went wrong with the tablet, Sensei.', 'nervous');
      setSprite('nervous');
    });
  }
}

btnSkip.addEventListener('click',   () => submitDrawing(true));
btnSubmit.addEventListener('click', () => submitDrawing(false));
