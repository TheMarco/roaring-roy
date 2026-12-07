import type { GameAssets } from './assets';
import type { GamepadFamily, InputDevice } from './input';
import { drawPixelPanel, drawPixelText } from './pixelFont';
import type { RoyPlayer } from './player';
import {
  GAME_H,
  GAME_W,
  TILE,
  type Afterimage,
  type AmbientMote,
  type BossState,
  type Enemy,
  type FloatingText,
  type GameMode,
  type Particle,
  type RoarWave,
  type WorldTheme,
} from './types';
import type { GameWorld } from './world';

export interface RenderContextState {
  mode: GameMode;
  time: number;
  loadProgress: number;
  stageIndex: number;
  unlockedStage: number;
  titleCursor: number;
  stageSelectOpen: boolean;
  stageIntroTimer: number;
  stageClearTimer: number;
  camX: number;
  camY: number;
  shakeX: number;
  shakeY: number;
  score: number;
  bones: number;
  totalRunBones: number;
  starsCollected: [boolean, boolean, boolean];
  allStageStars: boolean[][];
  comboCount: number;
  comboTimer: number;
  runTimeSec: number;
  world: GameWorld | null;
  roy: RoyPlayer;
  roars: RoarWave[];
  particles: Particle[];
  texts: FloatingText[];
  afterimages: Afterimage[];
  motes: AmbientMote[];
  muted: boolean;
  pauseCursor: number;
  stageNames: string[];
  stageSubtitles: string[];
  inputDevice: InputDevice;
  gamepadFamily: GamepadFamily;
  toastText: string;
  toastAlpha: number;
}

/**
 * Generates a pre-baked crisp hard-pixel 1px outer silhouette + subtle rim contrast version
 * of a sprite sheet or item image so characters and interactive objects POP unmistakably off any background!
 */
function bakeSilhouettePop(
  src: HTMLImageElement,
  outlineColor: [number, number, number] = [18, 10, 26],
  rimColor?: [number, number, number]
): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 0, 0);
  const imgData = g.getImageData(0, 0, w, h);
  const d = imgData.data;
  const out = new Uint8ClampedArray(d);

  const isOpaque = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return d[(y * w + x) * 4 + 3] > 100;
  };

  // Pass 1: 1px crisp outer dark silhouette on transparent pixels bordering opaque pixels
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] > 100) continue;
      if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
        out[idx] = outlineColor[0];
        out[idx + 1] = outlineColor[1];
        out[idx + 2] = outlineColor[2];
        out[idx + 3] = 255;
      }
    }
  }

  // Pass 2 (optional subtle top-edge warm/bright rim highlight on Roy/pickups!)
  if (rimColor) {
    for (let y = 1; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        if (d[idx + 3] <= 100) continue;
        // Top-most pixel of sprite silhouette gets a crisp 1px subtle light lift
        if (!isOpaque(x, y - 1)) {
          out[idx] = Math.min(255, Math.round(d[idx] * 0.65 + rimColor[0] * 0.35));
          out[idx + 1] = Math.min(255, Math.round(d[idx + 1] * 0.65 + rimColor[1] * 0.35));
          out[idx + 2] = Math.min(255, Math.round(d[idx + 2] * 0.65 + rimColor[2] * 0.35));
        }
      }
    }
  }

  imgData.data.set(out);
  g.putImageData(imgData, 0, 0);
  return c;
}

export class PixelRenderer {
  private tilePatterns: Partial<Record<WorldTheme, CanvasPattern | null>> = {};
  private popSprites = new Map<HTMLImageElement, HTMLCanvasElement>();

  constructor(
    private ctx: CanvasRenderingContext2D,
    private assets: GameAssets | null
  ) {}

  public setAssets(assets: GameAssets) {
    this.assets = assets;
    this.tilePatterns = {
      1: this.ctx.createPattern(assets.env[1].tex, 'repeat'),
      2: this.ctx.createPattern(assets.env[2].tex, 'repeat'),
      3: this.ctx.createPattern(assets.env[3].tex, 'repeat'),
      4: this.ctx.createPattern(assets.env[4].tex, 'repeat'),
      5: this.ctx.createPattern(assets.env[5].tex, 'repeat'),
    };

    // Pre-bake crisp 1px dark outer silhouettes for Roy, all enemies, boss, and interactive items!
    this.popSprites.clear();
    const warmRim: [number, number, number] = [255, 245, 210];
    const crispInk: [number, number, number] = [14, 8, 22];

    for (const img of Object.values(assets.dogCycles)) {
      this.popSprites.set(img, bakeSilhouettePop(img, crispInk, warmRim));
    }
    this.popSprites.set(assets.dogPosesAtlas, bakeSilhouettePop(assets.dogPosesAtlas, crispInk, warmRim));

    for (const img of [
      ...Object.values(assets.catCycles),
      ...Object.values(assets.bossCycles),
      ...Object.values(assets.squirrelCycles),
      ...Object.values(assets.badgerCycles),
      assets.hedgehogStrip,
      assets.crowStrip,
      assets.waspStrip,
      assets.frogStrip,
    ]) {
      this.popSprites.set(img, bakeSilhouettePop(img, crispInk, [240, 232, 255]));
    }

    for (const img of Object.values(assets.items)) {
      this.popSprites.set(img, bakeSilhouettePop(img, crispInk, warmRim));
    }
  }

  private pop(img: HTMLImageElement): CanvasImageSource {
    return this.popSprites.get(img) ?? img;
  }

  public render(s: RenderContextState) {
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;

    if (s.mode === 'loading' || !this.assets) {
      this.renderLoading(s.loadProgress);
      return;
    }

    if (s.mode === 'title') {
      this.renderTitle(s);
      this.renderToast(s);
      return;
    }

    if (s.mode === 'victory') {
      this.renderVictory(s);
      this.renderToast(s);
      return;
    }

    if (!s.world) return;

    const cx = Math.round(s.camX + s.shakeX);
    const cy = Math.round(s.camY + s.shakeY);

    this.renderParallax(s.world, cx, s.time);

    ctx.save();
    ctx.translate(-cx, -cy);

    this.renderUpdrafts(s.world, s.time);
    this.renderProps(s.world, 'back', s.time);
    this.renderTerrain(s.world, cx, cy);
    this.renderLedges(s.world, cx);
    this.renderSeeSaws(s.world);
    this.renderGatesAndBells(s.world, s.time);
    this.renderBreakableWalls(s.world, s.time);
    this.renderCheckpoints(s.world, s.time);
    this.renderDigMounds(s.world, s.roy, s.time, s.inputDevice, s.gamepadFamily);
    this.renderSprings(s.world);
    this.renderCrates(s.world);
    this.renderSpikes(s.world);
    this.renderBoneRings(s.world, s.time);
    this.renderCollectibles(s.world, s.time);
    this.renderPendulums(s.world);
    this.renderBarrels(s.world);
    this.renderAfterimages(s.afterimages);
    this.renderEnemies(s.world.enemies, s.time);
    this.renderEnemyProjectiles(s.world);
    if (s.world.boss) {
      this.renderBoss(s.world.boss, s.time);
    }
    this.renderRoy(s.roy, s.time);
    this.renderRoarWaves(s.roars);
    this.renderParticles(s.particles);
    this.renderFloatingTexts(s.texts);

    ctx.restore();

    this.renderMotes(s.motes);
    this.renderHud(s);

    if (s.mode === 'stage_intro') this.renderStageIntro(s);
    else if (s.mode === 'paused') this.renderPause(s);
    else if (s.mode === 'stage_clear') this.renderStageClear(s);
    else if (s.mode === 'game_over') this.renderGameOver(s);
    this.renderToast(s);
  }

  private renderToast(s: RenderContextState) {
    if (!s.toastText || s.toastAlpha <= 0.02) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, s.toastAlpha));
    const w = Math.max(190, s.toastText.length * 7 + 34);
    const x = Math.round((GAME_W - w) / 2);
    const y = 46;
    drawPixelPanel(ctx, x, y, w, 24, 'rgba(16, 12, 28, 0.94)', '#7ef5d8', '#255c52');
    drawPixelText(ctx, s.toastText, GAME_W / 2, y + 8, 1, '#b8ffee', {
      align: 'center',
      outline: '#0e1918',
    });
    ctx.restore();
  }

  private renderLoading(progress: number) {
    const ctx = this.ctx;
    ctx.fillStyle = '#150f21';
    ctx.fillRect(0, 0, GAME_W, GAME_H);
    drawPixelText(ctx, 'ROARING ROY', GAME_W / 2, 180, 4, '#ffd95a', {
      align: 'center',
      outline: '#3b1e08',
      gradientTop: '#fff7c4',
    });
    drawPixelText(ctx, 'LOADING 640X480 PIXEL WORLD...', GAME_W / 2, 232, 2, '#d4c9ee', { align: 'center' });
    const bw = 280;
    const bx = (GAME_W - bw) / 2;
    const by = 264;
    ctx.fillStyle = '#3b2e54';
    ctx.fillRect(bx - 2, by - 2, bw + 4, 18);
    ctx.fillStyle = '#1c142b';
    ctx.fillRect(bx, by, bw, 14);
    ctx.fillStyle = '#f6c445';
    ctx.fillRect(bx + 2, by + 2, Math.round((bw - 4) * Math.min(1, progress)), 10);
  }

  private renderTitle(s: RenderContextState) {
    const ctx = this.ctx;
    const a = this.assets!;
    ctx.drawImage(a.titleBg, 0, 0, GAME_W, GAME_H);

    const grad = ctx.createLinearGradient(0, 270, 0, GAME_H);
    grad.addColorStop(0, 'rgba(14, 9, 24, 0)');
    grad.addColorStop(1, 'rgba(14, 9, 24, 0.80)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 270, GAME_W, GAME_H - 270);

    const bob = Math.round(Math.sin(s.time * 2.8) * 3);
    drawPixelText(ctx, 'ROARING ROY', GAME_W / 2, 32 + bob, 6, '#ffae2b', {
      align: 'center',
      outline: '#2e1307',
      gradientTop: '#fff59e',
    });
    drawPixelText(ctx, 'DELUXE 6-STAGE DACHSHUND ADVENTURE', GAME_W / 2, 84 + bob, 2, '#fff8e2', {
      align: 'center',
      outline: '#2b1b3d',
    });

    const sp = Math.floor(s.time * 6) % 4;
    const sparkPositions = [
      [114, 40], [524, 42], [148, 84], [496, 82],
    ];
    sparkPositions.forEach(([sx, sy], idx) => {
      const phase = (sp + idx) % 4;
      ctx.fillStyle = phase < 2 ? '#fff8b8' : '#ffd04d';
      const sz = phase === 0 ? 4 : 2;
      ctx.fillRect(sx - sz, sy, sz * 2 + 2, 2);
      ctx.fillRect(sx, sy - sz, 2, sz * 2 + 2);
    });

    if (!s.stageSelectOpen) {
      const px = 342;
      const py = 252;
      drawPixelPanel(ctx, px, py, 268, 156, 'rgba(20, 14, 30, 0.92)', '#f6c445', '#6b3e1e');

      const items = ['PLAY ADVENTURE', 'STAGE SELECT (6)', `SOUND: ${s.muted ? 'OFF' : 'ON'}`];
      items.forEach((label, idx) => {
        const selected = s.titleCursor === idx;
        const iy = py + 24 + idx * 36;
        if (selected) {
          ctx.fillStyle = 'rgba(246, 196, 69, 0.24)';
          ctx.fillRect(px + 12, iy - 6, 244, 26);
          ctx.drawImage(this.pop(a.items.bone), px + 18, iy - 1, 24, 14);
        }
        drawPixelText(ctx, label, px + 50, iy, 2, selected ? '#ffe66d' : '#efe7d2', { outline: '#1a1024' });
      });

      drawPixelText(ctx, 'ENTER / SPACE OR CLICK TO START', px + 134, py + 134, 1, '#cbbbe6', { align: 'center' });
    } else {
      const px = 266;
      const py = 186;
      drawPixelPanel(ctx, px, py, 352, 248, 'rgba(20, 14, 30, 0.95)', '#f6c445', '#6b3e1e');
      drawPixelText(ctx, 'SELECT STAGE', px + 176, py + 14, 2, '#ffd95a', { align: 'center', outline: '#1a1024' });

      s.stageNames.forEach((name, idx) => {
        const selected = s.titleCursor === idx;
        const iy = py + 42 + idx * 30;
        if (selected) {
          ctx.fillStyle = 'rgba(246, 196, 69, 0.24)';
          ctx.fillRect(px + 10, iy - 4, 332, 23);
          ctx.drawImage(this.pop(a.items.bone), px + 16, iy, 20, 12);
        }
        drawPixelText(ctx, `${idx + 1}. ${name}`, px + 42, iy, 2, selected ? '#ffe66d' : '#efe7d2', { outline: '#1a1024' });
        if (idx < 5) {
          for (let st = 0; st < 3; st++) {
            const got = s.allStageStars[idx]?.[st];
            ctx.globalAlpha = got ? 1 : 0.22;
            ctx.drawImage(a.items.star_bone, px + 294 + st * 15, iy - 1, 13, 13);
          }
          ctx.globalAlpha = 1;
        }
      });

      const backHint =
        s.inputDevice === 'gamepad'
          ? s.gamepadFamily === 'playstation'
            ? 'CIRCLE / BACK'
            : 'B / BACK'
          : 'ESC / LEFT TO BACK';
      drawPixelText(ctx, backHint, px + 176, py + 228, 1, '#cbbbe6', { align: 'center' });
    }

    const titleHint =
      s.inputDevice === 'gamepad'
        ? s.gamepadFamily === 'playstation'
          ? 'CROSS: JUMP  |  SQUARE: ROAR  |  CIRCLE: DIG/POUNCE  |  R1/TRI: DASH'
          : 'A: JUMP  |  X: ROAR  |  B: DIG/POUNCE  |  Y/RB: DASH  |  DOWN: CRAWL'
        : 'CRAWL (DOWN+MOVE)  |  DIG MOUNDS (C/K)  |  ROAR (X/J)  |  CHILI SUPER MODE!';
    drawPixelText(ctx, titleHint, GAME_W / 2, 454, 1, '#fff0bd', {
      align: 'center',
      outline: '#160e20',
    });
  }

  private renderParallax(world: GameWorld, camX: number, time: number) {
    const ctx = this.ctx;
    const env = this.assets!.env[world.theme];

    const bgScroll = ((Math.round(camX * 0.16) % GAME_W) + GAME_W) % GAME_W;
    ctx.drawImage(env.bg, -bgScroll, 0, GAME_W, GAME_H);
    if (bgScroll > 0) ctx.drawImage(env.bg, GAME_W - bgScroll, 0, GAME_W, GAME_H);

    if (world.theme === 3) {
      for (let i = 0; i < 18; i++) {
        const sx = ((i * 97 + 23 - Math.round(camX * 0.05)) % GAME_W + GAME_W) % GAME_W;
        const sy = 16 + ((i * 53) % 140);
        const blink = Math.sin(time * 3.5 + i * 1.7) > 0.35;
        ctx.fillStyle = blink ? '#fff5c0' : '#8e9ed6';
        ctx.fillRect(sx, sy, blink ? 2 : 1, blink ? 2 : 1);
      }
    }

    const midScroll = ((Math.round(camX * 0.40) % GAME_W) + GAME_W) % GAME_W;
    ctx.drawImage(env.mid, -midScroll, 0, GAME_W, GAME_H);
    if (midScroll > 0) ctx.drawImage(env.mid, GAME_W - midScroll, 0, GAME_W, GAME_H);

    // Subtle atmospheric screen veil separating background plane from vivid foreground gameplay!
    const veilMap: Record<WorldTheme, string> = {
      1: 'rgba(20, 34, 52, 0.14)',
      2: 'rgba(34, 16, 26, 0.18)',
      3: 'rgba(10, 12, 30, 0.16)',
      4: 'rgba(8, 16, 28, 0.16)',
      5: 'rgba(28, 24, 42, 0.15)',
    };
    ctx.fillStyle = veilMap[world.theme];
    ctx.fillRect(0, 0, GAME_W, GAME_H);
  }

  private renderTerrain(world: GameWorld, camX: number, camY: number) {
    const ctx = this.ctx;
    const pat = this.tilePatterns[world.theme];
    const c0 = Math.max(0, Math.floor(camX / TILE) - 1);
    const c1 = Math.min(world.cols - 1, Math.ceil((camX + GAME_W) / TILE) + 1);
    const r0 = Math.max(0, Math.floor(camY / TILE) - 1);
    const r1 = Math.min(world.rows - 1, Math.ceil((camY + GAME_H) / TILE) + 1);

    // Bright, high-contrast foreground ground rims so walkable solid floor pops sharply!
    const topColors: Record<WorldTheme, [string, string, string, string]> = {
      1: ['#a8f060', '#5ac54f', '#2f8234', '#142918'], // Bright sunlit grass rim
      2: ['#ffd166', '#f28b30', '#b3421b', '#2b120c'], // Golden autumn leaf rim
      3: ['#f08c67', '#c75a3c', '#7c2c1f', '#1c0c14'], // Lit terracotta roof trim
      4: ['#7ef5d8', '#33bfa5', '#1d6b66', '#0c1f24'], // Glowing crystal cavern moss
      5: ['#fff0c4', '#e0b370', '#a67442', '#26180f'], // Bright sunlit sandstone curb
    };
    const [glint, topHi, topMid, edgeDark] = topColors[world.theme];

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (!world.solidGrid[r][c]) continue;
        const x = c * TILE;
        const y = r * TILE;

        const openUp = r > 0 && !world.solidGrid[r - 1][c];
        const openDown = r < world.rows - 1 && !world.solidGrid[r + 1][c];
        const openLeft = c > 0 && !world.solidGrid[r][c - 1];
        const openRight = c < world.cols - 1 && !world.solidGrid[r][c + 1];

        // Cast crisp drop-shadow onto background behind exposed foreground terrain edges
        if (openDown) {
          ctx.fillStyle = 'rgba(8, 5, 16, 0.42)';
          ctx.fillRect(x, y + TILE, TILE, 5);
        }
        if (openRight) {
          ctx.fillStyle = 'rgba(8, 5, 16, 0.35)';
          ctx.fillRect(x + TILE, y, 4, TILE);
        }

        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(x, y, TILE, TILE);
        } else {
          ctx.fillStyle = '#4e3528';
          ctx.fillRect(x, y, TILE, TILE);
        }

        if (openUp) {
          ctx.fillStyle = edgeDark;
          ctx.fillRect(x, y, TILE, 2);
          ctx.fillStyle = glint;
          ctx.fillRect(x, y + 2, TILE, 2);
          ctx.fillStyle = topHi;
          ctx.fillRect(x, y + 4, TILE, 3);
          ctx.fillStyle = topMid;
          ctx.fillRect(x, y + 7, TILE, 3);
          ctx.fillStyle = 'rgba(0,0,0,0.40)';
          ctx.fillRect(x, y + 10, TILE, 2);
          ctx.fillStyle = topMid;
          ctx.fillRect(x + 4, y + 10, 4, 2);
          ctx.fillRect(x + 18, y + 10, 5, 2);
        }
        if (openDown) {
          ctx.fillStyle = '#120a16';
          ctx.fillRect(x, y + TILE - 2, TILE, 2);
        }
        if (openLeft) {
          ctx.fillStyle = '#120a16';
          ctx.fillRect(x, y, 2, TILE);
          ctx.fillStyle = 'rgba(255,248,220,0.22)';
          ctx.fillRect(x + 2, y, 2, TILE);
        }
        if (openRight) {
          ctx.fillStyle = '#120a16';
          ctx.fillRect(x + TILE - 2, y, 2, TILE);
        }
      }
    }
  }

  private drawThreeSliceLedge(ledgeImg: HTMLImageElement, x: number, y: number, w: number, h = 24) {
    const ctx = this.ctx;
    const rx = Math.round(x);
    const ry = Math.round(y);

    // Underside crisp drop-shadow so every jumpable ledge pops boldly off background!
    ctx.fillStyle = 'rgba(10, 6, 18, 0.48)';
    ctx.fillRect(rx + 2, ry + h - 2, w - 4, 5);

    const sw = ledgeImg.width;
    const sh = ledgeImg.height;
    const capSrc = Math.max(12, Math.floor(sw * 0.12));
    const capDst = Math.min(Math.floor(w * 0.3), Math.round((capSrc / sh) * h));
    const midSrc = sw - capSrc * 2;

    ctx.drawImage(ledgeImg, 0, 0, capSrc, sh, rx, ry, capDst, h);
    let cursor = rx + capDst;
    const end = rx + w - capDst;
    const tileStep = Math.max(16, Math.round((midSrc / sh) * h));
    while (cursor < end) {
      const segW = Math.min(tileStep, end - cursor);
      const srcPortion = Math.max(1, Math.round((segW / tileStep) * midSrc));
      ctx.drawImage(ledgeImg, capSrc, 0, srcPortion, sh, cursor, ry, segW, h);
      cursor += segW;
    }
    ctx.drawImage(ledgeImg, sw - capSrc, 0, capSrc, sh, rx + w - capDst, ry, capDst, h);

    // Crisp sunlit 1px walkable lip highlight on top edge!
    ctx.fillStyle = 'rgba(255, 252, 218, 0.55)';
    ctx.fillRect(rx + 3, ry + 1, Math.max(0, w - 6), 1);
  }

  private renderLedges(world: GameWorld, camX: number) {
    const ledgeImg = this.assets!.env[world.theme].ledge;
    for (const l of world.ledges) {
      if (l.x + l.w < camX - 32 || l.x > camX + GAME_W + 32) continue;
      this.drawThreeSliceLedge(ledgeImg, l.x, l.y - 2, l.w, 26);
    }

    for (const mp of world.movingPlatforms) {
      this.drawThreeSliceLedge(ledgeImg, mp.x, mp.y - 2, mp.w, 22);
      // Glowing gold moving bolts + guide indicator
      this.ctx.fillStyle = '#181020';
      this.ctx.fillRect(Math.round(mp.x + 6), Math.round(mp.y + 6), 8, 8);
      this.ctx.fillRect(Math.round(mp.x + mp.w - 14), Math.round(mp.y + 6), 8, 8);
      this.ctx.fillStyle = '#ffe866';
      this.ctx.fillRect(Math.round(mp.x + 8), Math.round(mp.y + 8), 4, 4);
      this.ctx.fillRect(Math.round(mp.x + mp.w - 12), Math.round(mp.y + 8), 4, 4);
    }

    for (const cp of world.crumblePlatforms) {
      if (cp.state === 'gone') {
        this.ctx.strokeStyle = 'rgba(255, 232, 160, 0.45)';
        this.ctx.setLineDash([4, 4]);
        this.ctx.strokeRect(Math.round(cp.x + 2), Math.round(cp.y + 2), cp.w - 4, 12);
        this.ctx.setLineDash([]);
        continue;
      }
      const jitterX = cp.state === 'shaking' ? Math.round((Math.random() - 0.5) * 4) : 0;
      const jitterY = cp.state === 'shaking' ? Math.round((Math.random() - 0.5) * 2) : 0;
      this.ctx.globalAlpha = cp.state === 'shaking' ? 0.88 : 1;
      this.drawThreeSliceLedge(ledgeImg, cp.x + jitterX, cp.y - 2 + jitterY, cp.w, 20);
      this.ctx.fillStyle = '#1e0e0a';
      this.ctx.fillRect(Math.round(cp.x + cp.w * 0.33 + jitterX), Math.round(cp.y + 1 + jitterY), 2, 12);
      this.ctx.fillRect(Math.round(cp.x + cp.w * 0.66 + jitterX), Math.round(cp.y + 3 + jitterY), 2, 11);
      this.ctx.globalAlpha = 1;
    }
  }

  private renderSeeSaws(world: GameWorld) {
    const ctx = this.ctx;
    for (const ss of world.seesaws) {
      const cx = Math.round(ss.cx);
      const cy = Math.round(ss.cy);

      // Sturdy dark iron fulcrum post
      ctx.fillStyle = '#140c18';
      ctx.fillRect(cx - 8, cy, 16, 26);
      ctx.fillStyle = '#6c768f';
      ctx.fillRect(cx - 6, cy + 2, 12, 22);
      ctx.fillStyle = '#a8b6d1';
      ctx.fillRect(cx - 4, cy + 4, 4, 18);

      // Tilted timber beam!
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ss.angle);
      const hw = Math.round(ss.halfW);
      ctx.fillStyle = '#140c16';
      ctx.fillRect(-hw - 2, -8, (hw + 2) * 2, 16);
      ctx.fillStyle = '#b56e2f';
      ctx.fillRect(-hw, -6, hw * 2, 12);
      // Bright walkable top rim
      ctx.fillStyle = '#ffe58f';
      ctx.fillRect(-hw, -6, hw * 2, 3);
      // Brass end caps
      ctx.fillStyle = '#ffd147';
      ctx.fillRect(-hw + 2, -4, 6, 8);
      ctx.fillRect(hw - 8, -4, 6, 8);
      ctx.restore();

      // Center brass pivot bolt
      ctx.fillStyle = '#180e1c';
      ctx.fillRect(cx - 6, cy - 6, 12, 12);
      ctx.fillStyle = '#ffd95a';
      ctx.fillRect(cx - 4, cy - 4, 8, 8);
      ctx.fillStyle = '#fff8cc';
      ctx.fillRect(cx - 2, cy - 2, 3, 3);
    }
  }

  private renderPendulums(world: GameWorld) {
    const ctx = this.ctx;
    const ballImg = this.pop(this.assets!.items.spiky_ball);
    for (const p of world.pendulums) {
      // Anchor bracket
      ctx.fillStyle = '#140c18';
      ctx.fillRect(Math.round(p.pivotX - 7), Math.round(p.pivotY - 2), 14, 10);
      ctx.fillStyle = '#ffd147';
      ctx.fillRect(Math.round(p.pivotX - 5), Math.round(p.pivotY), 10, 6);

      // Pixel iron chain links from pivot to bob
      const steps = Math.max(4, Math.floor(p.length / 9));
      for (let i = 1; i < steps; i++) {
        const t = i / steps;
        const lx = Math.round(p.pivotX + (p.bobX - p.pivotX) * t);
        const ly = Math.round(p.pivotY + (p.bobY - p.pivotY) * t);
        ctx.fillStyle = '#140c18';
        ctx.fillRect(lx - 3, ly - 3, 6, 6);
        ctx.fillStyle = i % 2 === 0 ? '#aeb9cc' : '#6f7c94';
        ctx.fillRect(lx - 2, ly - 2, 4, 4);
      }

      const raw = this.assets!.items.spiky_ball;
      ctx.drawImage(ballImg, Math.round(p.bobX - raw.width / 2), Math.round(p.bobY - raw.height / 2 - 4));
    }
  }

  private renderBarrels(world: GameWorld) {
    const ctx = this.ctx;
    const raw = this.assets!.items.barrel;
    const popped = this.pop(raw);
    for (const b of world.barrels) {
      if (!b.alive) continue;
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y));
      ctx.rotate(b.rot);
      ctx.drawImage(popped, -Math.round(raw.width / 2), -Math.round(raw.height / 2));
      ctx.restore();
    }
  }

  private renderBreakableWalls(world: GameWorld, time: number) {
    const ctx = this.ctx;
    const raw = this.assets!.items.cracked_brick;
    const popped = this.pop(raw);
    for (const bw of world.breakableWalls) {
      if (bw.broken) continue;
      ctx.drawImage(popped, Math.round(bw.x), Math.round(bw.y), bw.w, bw.h);
      // Warm pulsing shimmer on the cracks so players immediately spot smashable masonry!
      if (Math.sin(time * 5 + bw.y) > 0.2) {
        ctx.fillStyle = 'rgba(255, 224, 110, 0.24)';
        ctx.fillRect(Math.round(bw.x + 8), Math.round(bw.y + 8), 16, 16);
      }
    }
  }

  private renderDigMounds(
    world: GameWorld,
    roy: RoyPlayer,
    time: number,
    inputDevice: InputDevice,
    gamepadFamily: GamepadFamily
  ) {
    const ctx = this.ctx;
    const raw = this.assets!.items.dig_mound;
    const popped = this.pop(raw);
    const digPrompt =
      inputDevice === 'gamepad'
        ? gamepadFamily === 'playstation'
          ? 'DIG! (O)'
          : 'DIG! (B)'
        : 'DIG! (C)';
    for (const dm of world.digMounds) {
      if (dm.dug) {
        // Cozy small dug hole pit
        ctx.fillStyle = '#29170d';
        ctx.fillRect(Math.round(dm.x - 14), Math.round(dm.y - 4), 28, 5);
        ctx.fillStyle = '#5c381f';
        ctx.fillRect(Math.round(dm.x - 16), Math.round(dm.y - 3), 5, 3);
        ctx.fillRect(Math.round(dm.x + 11), Math.round(dm.y - 3), 5, 3);
        continue;
      }
      const dx = Math.round(dm.x - raw.width / 2);
      const dy = Math.round(dm.y - raw.height + 2);
      ctx.drawImage(popped, dx, dy);

      // Sparkling gold cue + "DIG! (C)" / "DIG! (B)" prompt when Roy walks nearby!
      const bob = Math.round(Math.sin(time * 6 + dm.id) * 2);
      ctx.fillStyle = '#fff5a8';
      ctx.fillRect(Math.round(dm.x - 12), dy + 2 + bob, 2, 2);
      ctx.fillRect(Math.round(dm.x + 10), dy + 6 - bob, 2, 2);
      if (Math.abs(roy.x - dm.x) < 62 && Math.abs(roy.y - dm.y) < 48) {
        const bx = Math.round(dm.x);
        const by = dy - 14 + bob;
        ctx.fillStyle = 'rgba(16, 10, 26, 0.84)';
        ctx.fillRect(bx - 28, by - 2, 56, 11);
        ctx.strokeStyle = '#ffd95a';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 28 + 0.5, by - 2 + 0.5, 55, 10);
        drawPixelText(ctx, digPrompt, bx, by, 1, '#ffe866', { align: 'center', outline: '#1a0e20' });
      }
    }
  }

  private renderBoneRings(world: GameWorld, time: number) {
    const ctx = this.ctx;
    const raw = this.assets!.items.bone_ring;
    const popped = this.pop(raw);
    for (const br of world.boneRings) {
      if (br.completed) continue;
      const bob = Math.round(Math.sin(time * 4.5) * 3);
      ctx.save();
      ctx.globalAlpha = br.triggered ? 0.35 : 1;
      ctx.drawImage(popped, Math.round(br.x - raw.width / 2), Math.round(br.y - raw.height / 2 + bob));
      ctx.restore();
      if (!br.triggered) {
        const bx = Math.round(br.x);
        const by = Math.round(br.y - raw.height / 2 - 14 + bob);
        ctx.fillStyle = 'rgba(16, 10, 26, 0.84)';
        ctx.fillRect(bx - 36, by - 2, 72, 11);
        ctx.strokeStyle = '#ffd95a';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - 36 + 0.5, by - 2 + 0.5, 71, 10);
        drawPixelText(ctx, 'BONUS RING!', bx, by, 1, '#ffe866', {
          align: 'center',
          outline: '#1a0e20',
        });
      }
    }
  }

  private renderUpdrafts(world: GameWorld, time: number) {
    const ctx = this.ctx;
    for (const u of world.updrafts) {
      const grad = ctx.createLinearGradient(0, u.y + u.h, 0, u.y);
      grad.addColorStop(0, 'rgba(215, 232, 255, 0.28)');
      grad.addColorStop(1, 'rgba(215, 232, 255, 0.03)');
      ctx.fillStyle = grad;
      ctx.fillRect(u.x, u.y, u.w, u.h);
      for (let i = 0; i < 6; i++) {
        const px = u.x + 10 + ((i * 23) % Math.max(12, u.w - 20));
        const prog = (time * 1.45 + i * 0.27) % 1;
        const py = u.y + u.h - prog * u.h;
        const sway = Math.round(Math.sin(time * 5 + i) * 4);
        ctx.fillStyle = prog < 0.75 ? 'rgba(235, 245, 255, 0.72)' : 'rgba(235, 245, 255, 0.25)';
        ctx.fillRect(Math.round(px + sway), Math.round(py), 4, 10);
      }
    }
  }

  private renderProps(world: GameWorld, layer: 'back' | 'front', time: number) {
    const ctx = this.ctx;
    for (const p of world.props) {
      if ((p.layer ?? 'back') !== layer) continue;
      const img = this.assets!.props[p.kind];
      if (!img) continue;
      const dx = Math.round(p.x - img.width / 2);
      const dy = Math.round(p.y - img.height);
      if (p.kind === 'lantern' || p.kind === 'minepost') {
        const pulse = 0.24 + Math.sin(time * 4 + p.x) * 0.06;
        ctx.fillStyle = `rgba(255, 200, 95, ${pulse})`;
        ctx.fillRect(dx + 8, dy + 16, 28, 28);
      } else if (p.kind === 'crystal') {
        const pulse = 0.20 + Math.sin(time * 3.2 + p.x) * 0.07;
        ctx.fillStyle = `rgba(96, 255, 218, ${pulse})`;
        ctx.fillRect(dx + 6, dy + 8, img.width - 12, img.height - 14);
      }
      ctx.drawImage(img, dx, dy);
    }

    if (world.goalRect.w > 0 && !world.blueprint.isBossStage) {
      const gx = Math.round(world.goalRect.x + world.goalRect.w / 2);
      const gy = Math.round(world.goalRect.y - 24 + Math.sin(time * 4) * 4);
      drawPixelText(ctx, 'GOAL!', gx, gy - 12, 1, '#ffe66d', { align: 'center', outline: '#24120c' });
      ctx.fillStyle = '#ffe66d';
      ctx.fillRect(gx - 4, gy, 8, 2);
      ctx.fillRect(gx - 2, gy + 2, 4, 2);
      ctx.fillRect(gx - 1, gy + 4, 2, 2);
    }
  }

  private renderGatesAndBells(world: GameWorld, time: number) {
    const ctx = this.ctx;
    const bellRaw = this.assets!.items.bell_switch;
    const bellPop = this.pop(bellRaw);

    for (const b of world.bells) {
      ctx.save();
      ctx.translate(Math.round(b.x), Math.round(b.y - 14));
      if (b.swingTimer > 0) {
        ctx.rotate(Math.sin(b.swingTimer * 28) * 0.35 * Math.min(1, b.swingTimer));
      }
      ctx.drawImage(bellPop, -Math.round(bellRaw.width / 2), 0);
      ctx.restore();

      if (!b.rung) {
        const bob = Math.round(Math.sin(time * 5) * 2);
        drawPixelText(ctx, 'ROAR!', b.x, b.y - 28 + bob, 1, '#ffe873', { align: 'center', outline: '#211124' });
      }
    }

    for (const g of world.gates) {
      if (g.kind === 'gate') {
        const curH = Math.round(g.h * (1 - g.progress));
        if (curH <= 2) continue;
        const x = Math.round(g.x);
        const y = Math.round(g.y);
        ctx.fillStyle = '#180d14';
        ctx.fillRect(x + 1, y, g.w - 2, curH);
        ctx.fillStyle = world.theme === 3 || world.theme === 4 ? '#5c729c' : '#a6602e';
        ctx.fillRect(x + 4, y + 2, g.w - 8, curH - 4);
        ctx.fillStyle = '#ffd452';
        for (let by = y + 8; by < y + curH - 6; by += 18) {
          ctx.fillRect(x + 4, by, g.w - 8, 4);
        }
        ctx.fillStyle = '#fff2a6';
        ctx.fillRect(x + 11, y + Math.floor(curH / 2) - 4, 10, 8);
      } else {
        const curW = Math.round(g.w * g.progress);
        if (curW <= 2) continue;
        const x = Math.round(g.x);
        const y = Math.round(g.y);
        ctx.fillStyle = '#1c0f10';
        ctx.fillRect(x, y, curW, 15);
        ctx.fillStyle = '#e09038';
        ctx.fillRect(x + 2, y + 2, Math.max(0, curW - 4), 11);
        ctx.fillStyle = '#fff09e';
        ctx.fillRect(x + 2, y + 2, Math.max(0, curW - 4), 3);
      }
    }
  }

  private renderCheckpoints(world: GameWorld, time: number) {
    const ctx = this.ctx;
    const img = this.assets!.props.hydrant;
    for (const cp of world.checkpoints) {
      const dx = Math.round(cp.x - img.width / 2);
      const dy = Math.round(cp.y - img.height);
      if (cp.activated) {
        const pulse = Math.round(Math.sin(time * 6) * 2);
        ctx.fillStyle = 'rgba(255, 224, 92, 0.30)';
        ctx.fillRect(dx - 3, dy - 4, img.width + 6, img.height + 4);
        drawPixelText(ctx, 'SAVED!', cp.x, dy - 14 + pulse, 1, '#ffe66d', { align: 'center', outline: '#22101a' });
      }
      ctx.drawImage(img, dx, dy);
    }
  }

  private renderSprings(world: GameWorld) {
    const ctx = this.ctx;
    for (const sp of world.springs) {
      const raw =
        sp.kind === 'mushroom'
          ? this.assets!.props.mushroom
          : sp.kind === 'awning'
          ? this.assets!.items.awning
          : this.assets!.items.spring_pad;
      const drawSrc = sp.kind === 'mushroom' ? raw : this.pop(raw);
      const squash = sp.bounceAnim > 0 ? Math.sin(sp.bounceAnim * Math.PI * 5) * 0.24 : 0;
      const drawW = Math.round(raw.width * (1 - squash * 0.45));
      const drawH = Math.round(raw.height * (1 + squash));
      const cx = sp.x + sp.w / 2;
      const bottom = sp.y + sp.h;
      if (sp.kind === 'awning') {
        ctx.fillStyle = 'rgba(10, 6, 18, 0.48)';
        ctx.fillRect(Math.round(cx - drawW / 2 + 2), Math.round(bottom - 2), drawW - 4, 5);
      }
      ctx.drawImage(drawSrc, Math.round(cx - drawW / 2), Math.round(bottom - drawH), drawW, drawH);
    }
  }

  private renderCrates(world: GameWorld) {
    const ctx = this.ctx;
    const raw = this.assets!.items.crate;
    const popped = this.pop(raw);
    for (const cr of world.crates) {
      if (cr.broken) continue;
      ctx.fillStyle = 'rgba(10, 6, 18, 0.42)';
      ctx.fillRect(Math.round(cr.x + 2), Math.round(cr.y + cr.h - 1), cr.w, 4);
      ctx.drawImage(popped, Math.round(cr.x), Math.round(cr.y), cr.w, cr.h);
      if (cr.reward === 'heart') {
        ctx.fillStyle = '#ff6b8b';
        ctx.fillRect(Math.round(cr.x + 13), Math.round(cr.y + 4), 6, 4);
      }
    }
  }

  private renderSpikes(world: GameWorld) {
    const ctx = this.ctx;
    const raw = this.assets!.items.briar_spikes;
    const popped = this.pop(raw);
    for (const sp of world.spikeRects) {
      ctx.drawImage(popped, Math.round(sp.x - 3), Math.round(sp.y + sp.h - raw.height), TILE, raw.height);
    }
  }

  private renderCollectibles(world: GameWorld, time: number) {
    const ctx = this.ctx;
    const items = this.assets!.items;
    for (const c of world.collectibles) {
      if (c.collected) continue;
      const bob = Math.round(Math.sin(time * 4.5 + c.bobPhase) * 3);
      const raw =
        c.kind === 'bone' || c.kind === 'ring_bone'
          ? items.bone
          : c.kind === 'star_bone'
          ? items.star_bone
          : c.kind === 'heart'
          ? items.heart_steak
          : c.kind === 'chili'
          ? items.chili
          : items.mega_bone;

      const dx = Math.round(c.x - raw.width / 2);
      const dy = Math.round(c.baseY + bob - raw.height / 2);

      // Subtle glowing halo behind special pickups so they sing against every biome!
      if (c.kind === 'star_bone' || c.kind === 'mega_bone' || c.kind === 'chili' || c.kind === 'ring_bone') {
        const spark = Math.floor(time * 8 + c.bobPhase) % 2 === 0;
        ctx.fillStyle =
          c.kind === 'chili'
            ? spark ? '#ff6b2b' : '#ffe066'
            : c.kind === 'ring_bone'
            ? spark ? '#7df5ff' : '#fff5a8'
            : spark ? '#fff8b0' : '#ffbf36';
        ctx.fillRect(dx - 3, dy + 2, 2, 2);
        ctx.fillRect(dx + raw.width + 1, dy + raw.height - 6, 2, 2);
      }

      if (c.kind === 'ring_bone') {
        ctx.save();
        ctx.filter = 'hue-rotate(15deg) brightness(1.25)';
        ctx.drawImage(this.pop(raw), dx, dy);
        ctx.restore();
      } else {
        ctx.drawImage(this.pop(raw), dx, dy);
      }
    }
  }

  private renderAfterimages(afterimages: Afterimage[]) {
    const ctx = this.ctx;
    const a = this.assets!;
    for (const img of afterimages) {
      const alpha = (img.life / img.maxLife) * 0.48;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (img.pose === 'chili') {
        ctx.filter = 'sepia(1) saturate(6) hue-rotate(-20deg)';
      }
      const frame = a.dogMeta.pose_atlas.frames[img.pose === 'dash' || img.pose === 'chili' ? 'dash' : 'jump'];
      if (frame) {
        const [fx, fy, fw, fh] = frame;
        ctx.translate(Math.round(img.x), Math.round(img.y));
        ctx.scale(img.facing, 1);
        ctx.drawImage(a.dogPosesAtlas, fx, fy, fw, fh, -Math.round(fw / 2), -fh, fw, fh);
      }
      ctx.restore();
    }
  }

  private renderEnemies(enemies: Enemy[], time: number) {
    const ctx = this.ctx;
    const a = this.assets!;
    for (const e of enemies) {
      if (!e.alive) continue;

      // Ground contact shadow on grounded enemies for crisp spatial anchoring
      if (e.kind !== 'crow' && e.kind !== 'wasp') {
        ctx.fillStyle = 'rgba(10, 6, 18, 0.42)';
        const sw = e.kind === 'badger' ? 40 : 28;
        ctx.fillRect(Math.round(e.x - sw / 2), Math.round(e.y - 2), sw, 4);
      }

      ctx.save();
      ctx.translate(Math.round(e.x), Math.round(e.y));
      ctx.scale(e.facing, 1);
      if (e.hurtFlash > 0 && Math.floor(time * 28) % 2 === 0) {
        ctx.filter = 'brightness(2.2)';
      }

      if (e.kind === 'cat') {
        const isAtk = e.state === 'attack';
        const cycle = isAtk ? a.catMeta.cycles.attack : a.catMeta.cycles.walk;
        const strip = this.pop(isAtk ? a.catCycles.attack : a.catCycles.walk);
        const [cw, ch] = a.catMeta.cell;
        const [ax, ay] = a.catMeta.anchor;
        const idx = isAtk
          ? Math.min(cycle.frames - 1, Math.floor(e.animTime * cycle.fps))
          : Math.floor(e.animTime * cycle.fps) % cycle.frames;
        ctx.drawImage(strip, idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      } else if (e.kind === 'hedgehog') {
        const [cw, ch] = a.hedgehogMeta.cell;
        const [ax, ay] = a.hedgehogMeta.anchor;
        let idx = 0;
        if (e.state === 'curled') idx = 3;
        else if (e.state === 'stunned') idx = 4;
        else if (e.state === 'hurt') idx = 5;
        else idx = Math.floor(e.animTime * 7) % 3;
        ctx.drawImage(this.pop(a.hedgehogStrip), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      } else if (e.kind === 'crow') {
        const [cw, ch] = a.crowMeta.cell;
        const [ax, ay] = a.crowMeta.anchor;
        const idx = e.state === 'dive' ? 3 : Math.floor(e.animTime * 9) % 3;
        ctx.drawImage(this.pop(a.crowStrip), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      } else if (e.kind === 'squirrel') {
        const [cw, ch] = a.squirrelMeta.cell;
        const [ax, ay] = a.squirrelMeta.anchor;
        const cycle = a.squirrelMeta.cycles.throw;
        const idx =
          e.state === 'attack'
            ? Math.min(cycle.frames - 1, Math.floor(e.animTime * cycle.fps))
            : 0;
        ctx.drawImage(this.pop(a.squirrelCycles.throw), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      } else if (e.kind === 'badger') {
        const isCharge = e.state === 'charge';
        const cycle = isCharge ? a.badgerMeta.cycles.charge : a.badgerMeta.cycles.walk;
        const strip = this.pop(isCharge ? a.badgerCycles.charge : a.badgerCycles.walk);
        const [cw, ch] = a.badgerMeta.cell;
        const [ax, ay] = a.badgerMeta.anchor;
        const idx = e.state === 'stunned' ? 0 : Math.floor(e.animTime * (isCharge ? 12 : cycle.fps)) % cycle.frames;
        ctx.drawImage(strip, idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      } else if (e.kind === 'wasp') {
        const [cw, ch] = a.waspMeta.cell;
        const [ax, ay] = a.waspMeta.anchor;
        const idx = e.state === 'charge' ? 3 : Math.floor(e.animTime * 15) % 3;
        ctx.drawImage(this.pop(a.waspStrip), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      } else if (e.kind === 'frog') {
        const [cw, ch] = a.frogMeta.cell;
        const [ax, ay] = a.frogMeta.anchor;
        const idx =
          e.state === 'crouch' ? 1 : e.state === 'jump' ? (e.vy < 0 ? 2 : 3) : 0;
        ctx.drawImage(this.pop(a.frogStrip), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      }

      ctx.restore();

      // Angry red "!" warning when Badger charges!
      if (e.kind === 'badger' && e.state === 'charge') {
        drawPixelText(ctx, '!', e.x, e.y - 46, 2, '#ff5959', { align: 'center', outline: '#1a0a10' });
      }

      // Dizzy spinning stars over stunned enemies
      if (e.state === 'stunned') {
        for (let k = 0; k < 3; k++) {
          const ang = time * 6 + (k * Math.PI * 2) / 3;
          const sx = Math.round(e.x + Math.cos(ang) * 14);
          const sy = Math.round(e.y - 36 + Math.sin(ang) * 4);
          ctx.fillStyle = k % 2 === 0 ? '#ffe866' : '#ffffff';
          ctx.fillRect(sx - 1, sy - 1, 3, 3);
        }
      }
    }
  }

  private renderEnemyProjectiles(world: GameWorld) {
    const ctx = this.ctx;
    const raw = this.assets!.items.acorn;
    const popped = this.pop(raw);
    for (const p of world.enemyProjectiles) {
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate(p.rot);
      if (p.reflected) ctx.filter = 'brightness(1.5)';
      ctx.drawImage(popped, -Math.round(raw.width / 2), -Math.round(raw.height / 2));
      ctx.restore();
    }
  }

  private renderBoss(boss: BossState, time: number) {
    const ctx = this.ctx;
    const a = this.assets!;
    const [cw, ch] = a.bossMeta.cell;
    const [ax, ay] = a.bossMeta.anchor;

    // Ground shadow
    ctx.fillStyle = 'rgba(10, 6, 18, 0.48)';
    ctx.fillRect(Math.round(boss.x - 32), Math.round(boss.groundY - 3), 64, 5);

    if (boss.state !== 'defeated' || Math.floor(time * 12) % 2 === 0) {
      ctx.save();
      ctx.translate(Math.round(boss.x), Math.round(boss.y));
      ctx.scale(boss.facing, 1);

      let rawStrip = a.bossCycles.walk;
      let frames = a.bossMeta.cycles.walk.frames;
      let fps = a.bossMeta.cycles.walk.fps;
      let idx = 0;

      if (boss.state === 'windup') {
        rawStrip = a.bossCycles.attack;
        idx = Math.min(3, Math.floor(boss.animTime * 8));
      } else if (boss.state === 'slam') {
        rawStrip = a.bossCycles.attack;
        idx = Math.min(7, 4 + Math.floor(boss.animTime * 11));
      } else if (boss.state === 'toss') {
        rawStrip = a.bossCycles.attack;
        idx = Math.min(7, Math.floor(boss.animTime * 12));
      } else if (boss.state === 'hurt' || boss.state === 'stunned' || boss.state === 'defeated') {
        rawStrip = a.bossCycles.hurt;
        frames = a.bossMeta.cycles.hurt.frames;
        fps = a.bossMeta.cycles.hurt.fps;
        idx = boss.state === 'stunned' ? 4 : Math.min(frames - 1, Math.floor(boss.animTime * fps));
      } else {
        idx = Math.floor(boss.animTime * fps) % frames;
      }

      if (boss.hurtFlash > 0 && Math.floor(time * 30) % 2 === 0) {
        ctx.filter = 'brightness(2.2)';
      }
      ctx.drawImage(this.pop(rawStrip), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
      ctx.restore();
    }

    if (boss.state === 'stunned') {
      for (let k = 0; k < 4; k++) {
        const ang = time * 7 + (k * Math.PI) / 2;
        const sx = Math.round(boss.x + Math.cos(ang) * 24);
        const sy = Math.round(boss.y - 78 + Math.sin(ang) * 6);
        ctx.fillStyle = k % 2 === 0 ? '#ffe866' : '#ffffff';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      }
      drawPixelText(ctx, 'POUNCE NOW!', boss.x, boss.y - 96, 1, '#ffe66d', { align: 'center', outline: '#22101a' });
    }

    for (const p of boss.projectiles) {
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      const rx = Math.round(p.radius);
      const ry = Math.max(5, Math.round(p.radius * (0.45 + Math.abs(Math.sin(p.spin)) * 0.45)));
      ctx.fillStyle = '#1b1d28';
      ctx.fillRect(-rx - 2, -ry - 2, (rx + 2) * 2, (ry + 2) * 2);
      ctx.fillStyle = p.reflected ? '#ffe066' : '#c9d4e3';
      ctx.fillRect(-rx, -ry, rx * 2, ry * 2);
      ctx.fillStyle = p.reflected ? '#ffffff' : '#7b8aa1';
      ctx.fillRect(-rx + 3, -ry + 2, (rx - 3) * 2, Math.max(2, ry - 2));
      ctx.fillStyle = '#333b4d';
      ctx.fillRect(-3, -2, 6, 4);
      ctx.restore();
    }

    // Fiery stepped pixel wave crests!
    for (const sw of boss.shockwaves) {
      const dir = sw.vx >= 0 ? 1 : -1;
      const cx = Math.round(sw.x);
      const by = Math.round(sw.y);
      const phase = Math.floor(time * 16) % 2;
      ctx.save();
      ctx.translate(cx, by);
      ctx.scale(dir, 1);

      ctx.fillStyle = '#29100a';
      ctx.fillRect(-14, -6, 28, 6);
      ctx.fillRect(-10, -12, 22, 8);
      ctx.fillRect(-4, -18 - phase * 2, 16, 8);
      ctx.fillRect(4, -22 - phase * 2, 10, 6);

      ctx.fillStyle = '#ff7b24';
      ctx.fillRect(-12, -4, 24, 4);
      ctx.fillRect(-8, -10, 18, 6);
      ctx.fillRect(-2, -16 - phase * 2, 12, 6);
      ctx.fillRect(6, -20 - phase * 2, 6, 4);

      ctx.fillStyle = '#fff59e';
      ctx.fillRect(2, -18 - phase * 2, 6, 4);
      ctx.fillRect(4, -12, 6, 6);
      ctx.fillRect(6, -6, 4, 4);
      ctx.fillRect(-18 - phase * 2, -4, 4, 2);
      ctx.fillRect(-14, -10 + phase * 2, 3, 2);
      ctx.restore();
    }
  }

  private renderRoy(roy: RoyPlayer, time: number) {
    const ctx = this.ctx;
    const a = this.assets!;

    if (roy.alive && roy.invulnTimer > 0 && Math.floor(time * 18) % 2 === 0) return;

    // Grounded contact shadow so Roy stands out cleanly on every terrain
    if (roy.onGround) {
      ctx.fillStyle = 'rgba(10, 6, 18, 0.45)';
      ctx.fillRect(Math.round(roy.x - 20), Math.round(roy.y - 2), 40, 4);
    }

    // Sizzling golden-flame aura when Hot-Chili Turbo is active!
    if (roy.chiliTimer > 0) {
      const flick = Math.floor(time * 18) % 2;
      ctx.fillStyle = flick ? 'rgba(255, 130, 32, 0.32)' : 'rgba(255, 224, 92, 0.34)';
      ctx.fillRect(Math.round(roy.x - 24), Math.round(roy.y - 38), 48, 38);
    }

    const vis = roy.getVisualState();
    ctx.save();
    ctx.translate(Math.round(roy.x), Math.round(roy.y));
    ctx.scale(roy.facing, 1);

    if (vis.kind === 'cycle') {
      const rawStrip = a.dogCycles[vis.name];
      const meta = a.dogMeta.cycles[vis.name];
      const [cw, ch] = a.dogMeta.cell;
      const [ax, ay] = a.dogMeta.anchor;
      const rawIdx = Math.floor(vis.time * meta.fps);
      const idx = meta.mode === 'loop' ? rawIdx % meta.frames : Math.min(meta.frames - 1, Math.max(0, rawIdx));
      ctx.drawImage(this.pop(rawStrip), idx * cw, 0, cw, ch, -ax, -ay, cw, ch);
    } else {
      const frame = a.dogMeta.pose_atlas.frames[vis.name];
      if (frame) {
        const [fx, fy, fw, fh] = frame;
        const ox = vis.name === 'wall' ? -Math.round(fw / 2) + 4 : -Math.round(fw / 2);
        ctx.drawImage(this.pop(a.dogPosesAtlas), fx, fy, fw, fh, ox, -fh + 1, fw, fh);
      }
    }

    ctx.restore();
  }

  private renderRoarWaves(roars: RoarWave[]) {
    const ctx = this.ctx;
    for (const r of roars) {
      const ratio = r.life / r.maxLife;
      const x = Math.round(r.x);
      const y = Math.round(r.y);
      const rad = Math.round(r.radius);

      for (let dy = -rad; dy <= rad; dy += 3) {
        const t = dy / Math.max(1, rad);
        const curve = Math.round((1 - t * t) * (r.superCharged ? 14 : 10)) * r.facing;
        ctx.fillStyle = '#240f08';
        ctx.fillRect(x + curve - 3, y + dy - 1, 6, 5);
        ctx.fillStyle = r.superCharged ? (ratio > 0.45 ? '#fff8b8' : '#ff5524') : (ratio > 0.45 ? '#fff8b8' : '#ffb833');
        ctx.fillRect(x + curve - 2, y + dy, 4, 3);
        ctx.fillStyle = r.superCharged ? '#ff9424' : '#ff9124';
        ctx.fillRect(x + curve - r.facing * 5 - 1, y + dy, 3, 2);
      }
    }
  }

  private renderParticles(particles: Particle[]) {
    const ctx = this.ctx;
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.fillStyle = p.color;
      const sz = Math.max(1, Math.round(p.size));
      ctx.fillRect(Math.round(p.x - sz / 2), Math.round(p.y - sz / 2), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  private renderFloatingTexts(texts: FloatingText[]) {
    const ctx = this.ctx;
    for (const t of texts) {
      ctx.globalAlpha = Math.min(1, (t.life / t.maxLife) * 1.6);
      drawPixelText(ctx, t.text, t.x, t.y, 1, t.color, { align: 'center', outline: '#1a0e22' });
    }
    ctx.globalAlpha = 1;
  }

  private renderMotes(motes: AmbientMote[]) {
    const ctx = this.ctx;
    for (const m of motes) {
      ctx.fillStyle = m.color;
      ctx.fillRect(Math.round(m.x), Math.round(m.y), m.size, m.size);
    }
  }

  private renderHud(s: RenderContextState) {
    const ctx = this.ctx;
    const a = this.assets!;

    ctx.fillStyle = 'rgba(15, 10, 24, 0.80)';
    ctx.fillRect(0, 0, GAME_W, 38);
    ctx.fillStyle = '#4f3b6b';
    ctx.fillRect(0, 38, GAME_W, 2);

    // 1. Hearts
    for (let i = 0; i < s.roy.maxHp; i++) {
      ctx.globalAlpha = i < s.roy.hp ? 1 : 0.24;
      ctx.drawImage(a.items.heart_steak, 8 + i * 22, 9, 20, 17);
    }
    ctx.globalAlpha = 1;

    // 2. ROAR Meter (or Sizzling CHILI TURBO meter!)
    if (s.roy.chiliTimer > 0) {
      const pct = Math.min(1, s.roy.chiliTimer / 8);
      drawPixelText(ctx, 'TURBO!', 124, 8, 1, '#ff7b24', { outline: '#120a18' });
      ctx.fillStyle = '#2b120e';
      ctx.fillRect(124, 19, 56, 8);
      ctx.fillStyle = '#ff5924';
      ctx.fillRect(125, 20, Math.round(54 * pct), 6);
      ctx.fillStyle = '#fff59e';
      ctx.fillRect(125, 20, Math.round(54 * pct), 2);
    } else {
      const roarReady = 1 - Math.min(1, s.roy.barkCooldown / s.roy.barkMaxCooldown);
      drawPixelText(ctx, 'ROAR', 124, 8, 1, roarReady >= 0.99 ? '#ffe66d' : '#a89ac4', { outline: '#120a18' });
      ctx.fillStyle = '#251a36';
      ctx.fillRect(124, 19, 56, 8);
      ctx.fillStyle = roarReady >= 0.99 ? '#ffb833' : '#746394';
      ctx.fillRect(125, 20, Math.round(54 * roarReady), 6);
      if (roarReady >= 0.99) {
        ctx.fillStyle = '#fff8b8';
        ctx.fillRect(125, 20, 54, 2);
      }
    }

    // 3. Ivory Bones
    ctx.drawImage(a.items.bone, 198, 11, 24, 14);
    drawPixelText(ctx, `X${String(s.bones).padStart(2, '0')}`, 226, 12, 2, '#fff8e2', { outline: '#160d20' });

    // 4. Star Bones + Compact Stage Progress Bar / Boss Duel
    if (s.world && !s.world.blueprint.isBossStage) {
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = s.starsCollected[i] ? 1 : 0.22;
        ctx.drawImage(a.items.star_bone, 294 + i * 24, 8, 20, 21);
      }
      ctx.globalAlpha = 1;

      // Sleek pixel-crisp stage progress meter (x = 380..466) with checkpoint pips & goal flag!
      const barX = 380;
      const barY = 20;
      const barW = 84;
      const goalX = Math.max(s.world.spawnX + 1, s.world.goalRect.x + s.world.goalRect.w * 0.5);
      const prog = Math.max(0, Math.min(1, (s.roy.x - s.world.spawnX) / (goalX - s.world.spawnX)));

      drawPixelText(ctx, `${Math.round(prog * 100)}%`, barX + barW / 2, 8, 1, '#cbbbe6', {
        align: 'center',
        outline: '#120a18',
      });
      ctx.fillStyle = '#251a36';
      ctx.fillRect(barX, barY, barW, 6);
      ctx.fillStyle = '#735a9c';
      ctx.fillRect(barX + 1, barY + 1, Math.round((barW - 2) * prog), 4);
      ctx.fillStyle = '#ffd95a';
      ctx.fillRect(barX + 1, barY + 1, Math.round((barW - 2) * prog), 2);

      // Checkpoint ticks
      for (const cp of s.world.checkpoints) {
        const cpRatio = Math.max(0, Math.min(1, (cp.x - s.world.spawnX) / (goalX - s.world.spawnX)));
        const cx = Math.round(barX + 1 + (barW - 2) * cpRatio);
        ctx.fillStyle = cp.activated ? '#7ef5d8' : '#d96b6b';
        ctx.fillRect(cx - 1, barY - 2, 2, 10);
      }

      // Tiny goal flag on right end
      ctx.fillStyle = '#fff2a6';
      ctx.fillRect(barX + barW + 2, barY - 3, 2, 10);
      ctx.fillStyle = '#ff6b4a';
      ctx.fillRect(barX + barW + 4, barY - 3, 5, 4);

      // Moving bright Roy pip
      const royPipX = Math.round(barX + 1 + (barW - 2) * prog);
      ctx.fillStyle = '#180d22';
      ctx.fillRect(royPipX - 3, barY - 2, 6, 10);
      ctx.fillStyle = '#fff5b8';
      ctx.fillRect(royPipX - 2, barY - 1, 4, 8);
      ctx.fillStyle = '#e6923a';
      ctx.fillRect(royPipX - 1, barY + 1, 2, 4);
    } else {
      drawPixelText(ctx, 'BOSS DUEL', 330, 12, 2, '#ff8066', { align: 'center', outline: '#180c1c' });
    }

    // 5. Stage Name cleanly stacked above Score (zero overlap!)
    const stageName = s.world ? s.world.blueprint.name : '';
    drawPixelText(ctx, stageName, 632, 4, 1, '#cbbbe6', { align: 'right', outline: '#140c1d' });
    drawPixelText(ctx, `SCORE ${String(s.score).padStart(6, '0')}`, 632, 16, 2, '#ffd95a', {
      align: 'right',
      outline: '#160d20',
    });

    // Active Bone Ring countdown pill
    const activeRing = s.world?.boneRings.find((r) => r.triggered && !r.completed && r.timer > 0);
    if (activeRing) {
      drawPixelPanel(ctx, GAME_W / 2 - 96, 44, 192, 24, 'rgba(20, 14, 34, 0.88)', '#7df5ff', '#284d66');
      drawPixelText(
        ctx,
        `RING ${activeRing.collectedCount}/${activeRing.boneCoords.length}  ${activeRing.timer.toFixed(1)}S`,
        GAME_W / 2,
        52,
        1,
        '#fff8b8',
        { align: 'center', outline: '#140c1d' }
      );
    }

    if (s.comboCount >= 2 && s.comboTimer > 0) {
      drawPixelText(ctx, `${s.comboCount}X COMBO!`, 630, 44, 2, '#ffe866', { align: 'right', outline: '#2b1309' });
    }

    // Boss HP Bar
    if (s.world?.boss && s.world.boss.active) {
      const b = s.world.boss;
      const bw = 360;
      const bx = (GAME_W - bw) / 2;
      const by = GAME_H - 36;
      drawPixelPanel(ctx, bx - 10, by - 14, bw + 20, 40, 'rgba(18, 10, 26, 0.88)', '#e04f4f', '#571922');
      drawPixelText(ctx, `KING RACCOON  -  PHASE ${b.phase}`, GAME_W / 2, by - 8, 1, '#ffe4a8', {
        align: 'center',
        outline: '#1a0a14',
      });
      ctx.fillStyle = '#29101a';
      ctx.fillRect(bx, by + 4, bw, 14);
      const pct = Math.max(0, b.hp / b.maxHp);
      ctx.fillStyle = pct > 0.34 ? '#e83b3b' : '#ff8c2e';
      ctx.fillRect(bx + 2, by + 6, Math.round((bw - 4) * pct), 10);
      ctx.fillStyle = '#ffb399';
      ctx.fillRect(bx + 2, by + 6, Math.round((bw - 4) * pct), 3);
      ctx.fillStyle = 'rgba(20, 8, 16, 0.55)';
      for (let i = 1; i < b.maxHp; i++) {
        ctx.fillRect(Math.round(bx + (bw * i) / b.maxHp), by + 6, 1, 10);
      }
    }
  }

  private renderStageIntro(s: RenderContextState) {
    const ctx = this.ctx;
    const bp = s.world!.blueprint;
    ctx.fillStyle = 'rgba(14, 9, 24, 0.62)';
    ctx.fillRect(0, 174, GAME_W, 118);
    ctx.fillStyle = '#f6c445';
    ctx.fillRect(0, 174, GAME_W, 3);
    ctx.fillRect(0, 289, GAME_W, 3);
    drawPixelText(ctx, bp.subtitle, GAME_W / 2, 192, 2, '#d9cdf2', { align: 'center', outline: '#140c1d' });
    drawPixelText(ctx, bp.name, GAME_W / 2, 222, 4, '#ffd95a', {
      align: 'center',
      outline: '#2b1309',
      gradientTop: '#fff8c4',
    });
    const tips = [
      'BELLY-CRAWL (DOWN+MOVE)  |  DIG MOUNDS (C)  |  ROAR AT BELLS & SQUIRRELS!',
      'TILT SEE-SAWS TO LAUNCH HIGHER  |  DODGE SPIKY PENDULUMS & BADGERS!',
      'DACHSHUND BURROWS AHEAD! SMASH CRACKED WALLS & DIG FOR HOT CHILIS!',
      'BOUNCE ON STRIPED AWNINGS  |  LEAP OVER BARRELS & DODGE GARDEN WASPS!',
      'RIDE STEAM UPDRAFTS  |  CLEAR THE BONUS BONE RING TO REACH THE THRONE!',
      'ROAR AT KING RACCOON OR DEFLECT HIS LIDS TO STUN HIM, THEN POUNCE!',
    ];
    drawPixelText(ctx, tips[bp.index] ?? tips[0], GAME_W / 2, 266, 1, '#fff2c2', { align: 'center', outline: '#140c1d' });
  }

  private renderPause(s: RenderContextState) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(10, 7, 18, 0.68)';
    ctx.fillRect(0, 0, GAME_W, GAME_H);
    drawPixelPanel(ctx, 180, 128, 280, 224, 'rgba(22, 15, 34, 0.96)', '#f6c445', '#6b3e1e');
    drawPixelText(ctx, 'PAUSED', GAME_W / 2, 148, 3, '#ffd95a', { align: 'center', outline: '#1a0e22' });

    const opts = ['RESUME', 'RESTART STAGE', `SOUND: ${s.muted ? 'OFF' : 'ON'}`, 'TITLE SCREEN'];
    opts.forEach((label, idx) => {
      const sel = s.pauseCursor === idx;
      const iy = 196 + idx * 32;
      if (sel) {
        ctx.fillStyle = 'rgba(246, 196, 69, 0.24)';
        ctx.fillRect(198, iy - 5, 244, 24);
        ctx.drawImage(this.pop(this.assets!.items.bone), 206, iy, 20, 12);
      }
      drawPixelText(ctx, label, 236, iy, 2, sel ? '#ffe66d' : '#efe7d2', { outline: '#140c1d' });
    });
  }

  private renderStageClear(s: RenderContextState) {
    const ctx = this.ctx;
    const a = this.assets!;
    ctx.fillStyle = 'rgba(12, 8, 22, 0.66)';
    ctx.fillRect(0, 0, GAME_W, GAME_H);
    drawPixelPanel(ctx, 132, 102, 376, 272, 'rgba(22, 15, 34, 0.95)', '#f6c445', '#6b3e1e');
    drawPixelText(ctx, 'STAGE CLEAR!', GAME_W / 2, 124, 4, '#ffe066', {
      align: 'center',
      outline: '#2b1309',
      gradientTop: '#fff9cc',
    });
    drawPixelText(ctx, s.world!.blueprint.name, GAME_W / 2, 162, 2, '#d8ccf2', { align: 'center' });

    // Roy doing his brand-new happy Victory Hop Dance!
    const [cw, ch] = a.dogMeta.cell;
    const [ax, ay] = a.dogMeta.anchor;
    const vMeta = a.dogMeta.cycles.victory;
    const fIdx = Math.floor(s.time * vMeta.fps) % vMeta.frames;
    ctx.drawImage(this.pop(a.dogCycles.victory), fIdx * cw, 0, cw, ch, Math.round(GAME_W / 2 - ax), 240 - ay, cw, ch);

    ctx.drawImage(this.pop(a.items.bone), 224, 248, 28, 16);
    drawPixelText(ctx, `BONES: ${s.bones}`, 262, 250, 2, '#fff8e2', { outline: '#140c1d' });

    for (let i = 0; i < 3; i++) {
      ctx.globalAlpha = s.starsCollected[i] ? 1 : 0.22;
      ctx.drawImage(a.items.star_bone, 260 + i * 44, 278, 30, 30);
    }
    ctx.globalAlpha = 1;

    drawPixelText(ctx, `SCORE: ${s.score}`, GAME_W / 2, 322, 2, '#ffd95a', { align: 'center' });
    const nextPrompt =
      s.inputDevice === 'gamepad'
        ? s.gamepadFamily === 'playstation'
          ? 'PRESS CROSS / OPTIONS FOR NEXT STAGE'
          : 'PRESS A / START FOR NEXT STAGE'
        : 'PRESS ENTER / SPACE FOR NEXT STAGE';
    drawPixelText(ctx, nextPrompt, GAME_W / 2, 350, 1, '#cbbbe6', { align: 'center' });
  }

  private renderGameOver(s: RenderContextState) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(18, 6, 12, 0.72)';
    ctx.fillRect(0, 0, GAME_W, GAME_H);
    drawPixelPanel(ctx, 150, 146, 340, 184, 'rgba(26, 12, 22, 0.96)', '#e85d5d', '#5c1e2a');
    drawPixelText(ctx, 'RUFF BREAK!', GAME_W / 2, 170, 4, '#ff7b7b', { align: 'center', outline: '#24090e' });
    drawPixelText(ctx, 'ROY GOT DIZZY AND NEEDS A NAP!', GAME_W / 2, 218, 1, '#f0d6db', { align: 'center' });
    const retryHint =
      s.inputDevice === 'gamepad'
        ? s.gamepadFamily === 'playstation'
          ? 'PRESS CROSS TO RETRY CHECKPOINT'
          : 'PRESS A / START TO RETRY CHECKPOINT'
        : 'PRESS ENTER / SPACE TO RETRY CHECKPOINT';
    const titleBackHint =
      s.inputDevice === 'gamepad'
        ? s.gamepadFamily === 'playstation'
          ? 'PRESS CIRCLE FOR TITLE SCREEN'
          : 'PRESS B FOR TITLE SCREEN'
        : 'PRESS ESC FOR TITLE SCREEN';
    drawPixelText(ctx, retryHint, GAME_W / 2, 256, 1, '#ffe66d', { align: 'center' });
    drawPixelText(ctx, titleBackHint, GAME_W / 2, 282, 1, '#c8b6d9', { align: 'center' });
  }

  private renderVictory(s: RenderContextState) {
    const ctx = this.ctx;
    const a = this.assets!;
    ctx.drawImage(a.titleBg, 0, 0, GAME_W, GAME_H);
    ctx.fillStyle = 'rgba(14, 9, 24, 0.52)';
    ctx.fillRect(0, 0, GAME_W, GAME_H);

    drawPixelPanel(ctx, 96, 56, 448, 368, 'rgba(20, 13, 32, 0.93)', '#f6c445', '#6b3e1e');
    const bob = Math.round(Math.sin(s.time * 4) * 3);
    ctx.drawImage(this.pop(a.items.mega_bone), GAME_W / 2 - 28, 70 + bob, 56, 48);

    drawPixelText(ctx, 'ROARING VICTORY!', GAME_W / 2, 130, 4, '#ffd95a', {
      align: 'center',
      outline: '#2b1309',
      gradientTop: '#fff8c4',
    });
    drawPixelText(ctx, 'KING RACCOON FLED & THE MEGA-BONE IS SAFE!', GAME_W / 2, 170, 1, '#fff0c4', { align: 'center' });

    const totalStars = s.allStageStars.slice(0, 5).flat().filter(Boolean).length;
    const mins = Math.floor(s.runTimeSec / 60);
    const secs = Math.floor(s.runTimeSec % 60);
    const timeStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const rank = totalStars >= 13 ? 'S' : totalStars >= 9 ? 'A' : totalStars >= 5 ? 'B' : 'C';

    drawPixelText(ctx, `TOTAL SCORE: ${s.score}`, GAME_W / 2, 204, 2, '#ffe66d', { align: 'center' });
    drawPixelText(ctx, `BONES COLLECTED: ${s.totalRunBones}`, GAME_W / 2, 232, 2, '#fff8e2', { align: 'center' });
    drawPixelText(ctx, `STAR BONES: ${totalStars} / 15`, GAME_W / 2, 260, 2, '#ffcb47', { align: 'center' });
    drawPixelText(ctx, `TIME: ${timeStr}   GOOD BOY RANK: ${rank}`, GAME_W / 2, 288, 2, '#a8f0c6', { align: 'center' });

    // Roy performing his joyful Victory Hop Dance!
    const [cw, ch] = a.dogMeta.cell;
    const [ax, ay] = a.dogMeta.anchor;
    const vMeta = a.dogMeta.cycles.victory;
    const frameIdx = Math.floor(s.time * vMeta.fps) % vMeta.frames;
    ctx.drawImage(this.pop(a.dogCycles.victory), frameIdx * cw, 0, cw, ch, Math.round(GAME_W / 2 - ax), 382 - ay, cw, ch);

    drawPixelText(ctx, 'PRESS ENTER / SPACE TO PLAY AGAIN', GAME_W / 2, 400, 1, '#cbbbe6', { align: 'center' });
  }
}
