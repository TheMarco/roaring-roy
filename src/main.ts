import './style.css';
import { RoaringRoyEngine } from './game/engine';
import type { GamepadFamily, GamepadInfo, InputDevice } from './game/input';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const hintsEl = document.getElementById('controls-hints') as HTMLElement;
const btnPad = document.getElementById('btn-pad') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnScale = document.getElementById('btn-scale') as HTMLButtonElement;
const btnFull = document.getElementById('btn-full') as HTMLButtonElement;

const engine = new RoaringRoyEngine(canvas);

// Expose lightweight read-only debug/stage helper on window for playtesting
(window as unknown as { __ROARING_ROY__: RoaringRoyEngine }).__ROARING_ROY__ = engine;

let manualLegendMode: InputDevice | null = null;

function renderControlsHints(mode: InputDevice, family: GamepadFamily) {
  if (mode === 'gamepad') {
    const isPS = family === 'playstation';
    const isNin = family === 'nintendo';
    const jumpLbl = isPS ? '×' : isNin ? 'B' : 'A';
    const digLbl = isPS ? '○' : isNin ? 'A' : 'B';
    const roarLbl = isPS ? '□' : isNin ? 'Y' : 'X';
    const dashLbl = isPS ? 'R1/△' : isNin ? 'ZR/X' : 'RB/Y';
    const pauseLbl = isPS ? 'OPT' : isNin ? '+' : 'START';
    hintsEl.innerHTML =
      `<span><kbd class="pad-btn">L-Stick</kbd>/<kbd class="pad-btn">D-Pad</kbd> Move</span>` +
      `<span><kbd class="pad-btn">${jumpLbl}</kbd> Jump &amp; Spin</span>` +
      `<span><kbd class="pad-btn">↓</kbd> Belly-Crawl</span>` +
      `<span><kbd class="pad-btn">${roarLbl}</kbd> ROAR</span>` +
      `<span><kbd class="pad-btn">${digLbl}</kbd> Pounce/Dig</span>` +
      `<span><kbd class="pad-btn">${dashLbl}</kbd> Dash</span>` +
      `<span><kbd class="pad-btn">${pauseLbl}</kbd> Pause</span>`;
  } else {
    hintsEl.innerHTML =
      `<span><kbd>←</kbd><kbd>→</kbd> / <kbd>A</kbd><kbd>D</kbd> Move</span>` +
      `<span><kbd>Space</kbd>/<kbd>Z</kbd> Jump &amp; Spin</span>` +
      `<span><kbd>↓</kbd>/<kbd>S</kbd> Belly-Crawl</span>` +
      `<span><kbd>X</kbd>/<kbd>J</kbd> ROAR</span>` +
      `<span><kbd>C</kbd>/<kbd>K</kbd> Pounce/Dig</span>` +
      `<span><kbd>Shift</kbd>/<kbd>L</kbd> Dash</span>`;
  }
}

function updateGamepadUi(info: GamepadInfo | null, device: InputDevice) {
  if (info) {
    btnPad.textContent = `PAD: ${info.label.replace(' PAD', '')}`;
    btnPad.classList.add('pad-connected');
    btnPad.title = `${info.id}${info.hasRumble ? ' (Rumble ready)' : ''} — click to toggle Keyboard / Controller hints`;
  } else {
    btnPad.textContent = 'PAD: READY';
    btnPad.classList.remove('pad-connected');
    btnPad.title = 'Plug in or press any button on an Xbox, PlayStation, Switch, or USB controller — click to preview bindings';
  }
  const activeMode = manualLegendMode ?? device;
  renderControlsHints(activeMode, info?.family ?? 'xbox');
}

engine.onGamepadChanged = (info, device) => {
  manualLegendMode = null; // Auto-follow whichever device the player just touched!
  updateGamepadUi(info, device);
};

btnPad.addEventListener('click', () => {
  const { gamepad, device } = engine.getInputInfo();
  const current = manualLegendMode ?? device;
  manualLegendMode = current === 'gamepad' ? 'keyboard' : 'gamepad';
  updateGamepadUi(gamepad, device);
  canvas.focus();
});

engine.onMuteChanged = (muted) => {
  btnMute.textContent = muted ? 'SFX/BGM: OFF' : 'SFX/BGM: ON';
};

btnMute.addEventListener('click', () => {
  engine.audio.unlock();
  engine.toggleMute();
  canvas.focus();
});

const scaleModes: Array<{ cls: string; label: string }> = [
  { cls: '', label: 'FIT 4:3' },
  { cls: 'integer-1x', label: '1X 640P' },
  { cls: 'integer-2x', label: '2X 1280P' },
];
let scaleIdx = 0;

btnScale.addEventListener('click', () => {
  scaleIdx = (scaleIdx + 1) % scaleModes.length;
  canvas.className = scaleModes[scaleIdx].cls;
  btnScale.textContent = scaleModes[scaleIdx].label;
  canvas.focus();
});

btnFull.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen?.();
  } else {
    void document.exitFullscreen?.();
  }
  canvas.focus();
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    engine.audio.unlock();
    engine.toggleMute();
  } else if (e.code === 'KeyF') {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }
});

// Pause simulation & duck audio only when tab is actually hidden; always resume on focus/input
document.addEventListener('visibilitychange', () => {
  engine.setBackgroundPaused(document.hidden);
});

const wakeAndFocus = () => {
  engine.setBackgroundPaused(false);
  engine.audio.unlock();
};

window.addEventListener('focus', wakeAndFocus);
window.addEventListener('keydown', wakeAndFocus);
document.addEventListener('pointerdown', (e) => {
  wakeAndFocus();
  if (!(e.target instanceof HTMLButtonElement)) {
    canvas.focus();
  }
});

const initialInput = engine.getInputInfo();
updateGamepadUi(initialInput.gamepad, initialInput.device);

canvas.focus();
void engine.start();
