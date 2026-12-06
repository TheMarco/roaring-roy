import './style.css';
import { RoaringRoyEngine } from './game/engine';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnScale = document.getElementById('btn-scale') as HTMLButtonElement;
const btnFull = document.getElementById('btn-full') as HTMLButtonElement;

const engine = new RoaringRoyEngine(canvas);

// Expose lightweight read-only debug/stage helper on window for playtesting
(window as unknown as { __ROARING_ROY__: RoaringRoyEngine }).__ROARING_ROY__ = engine;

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

canvas.focus();
void engine.start();
