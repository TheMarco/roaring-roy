import { LEVELS } from '../levels/levels';
import { loadAllAssets, type GameAssets } from './assets';
import { SoundEngine } from './audio';
import {
  InputManager,
  type GamepadInfo,
  type InputDevice,
  type InputSnapshot,
} from './input';
import { drawPixelPanel, drawPixelText } from './pixelFont';
import { RoyPlayer } from './player';
import { PixelRenderer } from './renderer';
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
  type Rect,
  type RoarWave,
  type WorldTheme,
} from './types';
import { GameWorld, overlaps } from './world';

const FIXED_DT = 1 / 60;

export class RoaringRoyEngine {
  private ctx: CanvasRenderingContext2D;
  private renderer: PixelRenderer;
  public readonly audio = new SoundEngine();
  private input: InputManager;
  private assets: GameAssets | null = null;

  private mode: GameMode = 'loading';
  private loadProgress = 0;
  private time = 0;
  private hitStop = 0;
  private shakeTimer = 0;
  private shakeMag = 0;

  private stageIndex = 0;
  private unlockedStage = LEVELS.length - 1;
  private titleCursor = 0;
  private stageSelectOpen = false;
  private pauseCursor = 0;
  private navCooldown = 0;

  private stageIntroTimer = 0;
  private stageClearTimer = 0;
  private deathDelayTimer = 0;

  private world: GameWorld | null = null;
  private roy = new RoyPlayer();

  private camX = 0;
  private camY = 0;

  private score = 0;
  private stageStartScore = 0;
  private stageStartRunBones = 0;
  private bones = 0;
  private totalRunBones = 0;
  private starsCollected: [boolean, boolean, boolean] = [false, false, false];
  private allStageStars: boolean[][] = LEVELS.map(() => [false, false, false]);
  private comboCount = 0;
  private comboTimer = 0;
  private runTimeSec = 0;

  private roars: RoarWave[] = [];
  private particles: Particle[] = [];
  private texts: FloatingText[] = [];
  private afterimages: Afterimage[] = [];
  private motes: AmbientMote[] = [];

  private nextDynamicId = 50000;
  private rafId = 0;
  private lastTs = 0;
  private accum = 0;
  private pausedByVisibility = false;
  private manualStepMode = false;
  private trailerCaption = '';
  private trailerSub = '';
  private trailerFade = 0;
  private trailerEndCard = false;
  private toastText = '';
  private toastTimer = 0;

  public onMuteChanged?: (muted: boolean) => void;
  public onGamepadChanged?: (info: GamepadInfo | null, device: InputDevice) => void;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;
    this.renderer = new PixelRenderer(ctx, null);
    this.input = new InputManager(canvas);
    this.input.onUserGesture = () => this.audio.unlock();
    this.input.onGamepadChange = (info, event) => {
      if (event === 'connected' && info) {
        this.showToast(`${info.label} CONNECTED!`);
        this.audio.playSelect();
        this.input.rumble(70, 0.35, 0.15);
      } else {
        this.showToast('CONTROLLER DISCONNECTED');
        if (this.mode === 'playing') {
          this.mode = 'paused';
          this.pauseCursor = 0;
          this.audio.setDuck(true);
        }
      }
      this.onGamepadChanged?.(info, this.input.getInputDevice());
    };
    this.input.onDeviceChange = (device) => {
      this.onGamepadChanged?.(this.input.getGamepadInfo(), device);
    };

    canvas.addEventListener('pointerdown', (ev) => {
      this.audio.unlock();
      const rect = canvas.getBoundingClientRect();
      const gx = ((ev.clientX - rect.left) / rect.width) * GAME_W;
      const gy = ((ev.clientY - rect.top) / rect.height) * GAME_H;

      if (this.mode === 'title') {
        if (!this.stageSelectOpen) {
          if (gx >= 342 && gx <= 610 && gy >= 252 && gy <= 408) {
            const idx = Math.floor((gy - 268) / 36);
            if (idx >= 0 && idx <= 2) {
              this.titleCursor = idx;
              this.audio.playSelect();
              if (idx === 0) this.startNewAdventure(0);
              else if (idx === 1) {
                this.stageSelectOpen = true;
                this.titleCursor = 0;
              } else {
                this.toggleMute();
              }
            }
          }
        } else {
          if (gx >= 266 && gx <= 618 && gy >= 224 && gy <= 408) {
            const idx = Math.floor((gy - 224) / 30);
            if (idx >= 0 && idx < LEVELS.length) {
              this.audio.playSelect();
              this.startNewAdventure(idx);
            }
          } else {
            this.stageSelectOpen = false;
            this.titleCursor = 1;
            this.audio.playSelect();
          }
        }
      } else if (this.mode === 'stage_intro') {
        this.mode = 'playing';
      } else if (this.mode === 'paused') {
        if (gx >= 200 && gx <= 440 && gy >= 190 && gy <= 332) {
          const idx = Math.floor((gy - 196) / 34);
          if (idx >= 0 && idx <= 3) {
            this.pauseCursor = idx;
            this.audio.playSelect();
            if (idx === 0) {
              this.mode = 'playing';
              this.audio.setDuck(false);
            } else if (idx === 1) {
              this.audio.setDuck(false);
              this.startStage(this.stageIndex, false);
            } else if (idx === 2) {
              this.audio.setDuck(false);
              this.returnToTitle();
              this.stageSelectOpen = true;
            } else {
              this.audio.setDuck(false);
              this.returnToTitle();
            }
          }
        } else {
          this.mode = 'playing';
          this.audio.setDuck(false);
        }
      } else if (this.mode === 'stage_clear') {
        this.advanceAfterClear();
      } else if (this.mode === 'game_over') {
        this.respawnAtCheckpoint();
      } else if (this.mode === 'victory') {
        this.returnToTitle();
      }
    });
  }

  public async start() {
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);

    try {
      this.assets = await loadAllAssets((p) => {
        this.loadProgress = p;
      });
      this.renderer.setAssets(this.assets);
      this.mode = 'title';
      this.audio.playBgm('adventure');
    } catch (err) {
      console.error('Asset load failed:', err);
    }
  }

  public setBackgroundPaused(paused: boolean) {
    this.pausedByVisibility = paused;
    if (paused) {
      this.audio.setDuck(true);
    } else {
      this.lastTs = performance.now();
      this.accum = 0;
      this.audio.setDuck(this.mode === 'paused');
    }
  }

  public toggleMute(): boolean {
    const m = this.audio.toggleMute();
    this.onMuteChanged?.(m);
    return m;
  }

  public getInputInfo(): { gamepad: GamepadInfo | null; device: InputDevice } {
    return {
      gamepad: this.input.getGamepadInfo(),
      device: this.input.getInputDevice(),
    };
  }

  public showToast(text: string, duration = 2.6) {
    this.toastText = text;
    this.toastTimer = duration;
  }

  public getDebugState() {
    return {
      mode: this.mode,
      stageIndex: this.stageIndex,
      stageName: this.world?.blueprint.name ?? '',
      royX: Math.round(this.roy.x),
      royY: Math.round(this.roy.y),
      royHp: this.roy.hp,
      royVisual: this.roy.getVisualState(),
      chiliTimer: this.roy.chiliTimer,
      bones: this.bones,
      score: this.score,
      stars: [...this.starsCollected],
      bossHp: this.world?.boss?.hp ?? null,
    };
  }

  /** Live telemetry snapshot used by scripts/render_trailer.mjs for zero-damage pro TAS play. */
  public getWorldRadar() {
    const w = this.world;
    const r = this.roy;
    return {
      mode: this.mode,
      score: this.score,
      bones: this.bones,
      combo: this.comboCount,
      stars: [...this.starsCollected],
      roy: {
        x: r.x,
        y: r.y,
        vx: r.vx,
        vy: r.vy,
        hp: r.hp,
        onGround: r.onGround,
        facing: r.facing,
        crouching: r.crouching,
        chiliTimer: r.chiliTimer,
        barkCooldown: r.barkCooldown,
        hurtTimer: r.hurtTimer,
        airJumpsLeft: r.airJumpsLeft,
        airDashReady: r.airDashReady,
        visual: r.getVisualState(),
      },
      enemies: (w?.enemies ?? []).filter((e) => e.alive).map((e) => ({
        id: e.id,
        kind: e.kind,
        x: e.x,
        y: e.y,
        vx: e.vx,
        state: e.state,
        hp: e.hp,
      })),
      barrels: (w?.barrels ?? []).filter((b) => b.alive).map((b) => ({
        x: b.x,
        y: b.y,
        vx: b.vx,
      })),
      enemyProjectiles: (w?.enemyProjectiles ?? []).map((p) => ({
        x: p.x,
        y: p.y,
        vx: p.vx,
        reflected: p.reflected,
      })),
      crates: (w?.crates ?? []).filter((c) => !c.broken).map((c) => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 })),
      bricks: (w?.breakableWalls ?? []).filter((b) => !b.broken).map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })),
      digMounds: (w?.digMounds ?? []).filter((d) => !d.dug).map((d) => ({ x: d.x, y: d.y })),
      springs: (w?.springs ?? []).map((s) => ({ kind: s.kind, x: s.x + s.w / 2, y: s.y })),
      boneRings: (w?.boneRings ?? []).map((br) => ({
        id: br.id,
        x: br.x,
        y: br.y,
        triggered: br.triggered,
        completed: br.completed,
        collected: br.collectedCount,
      })),
      collectibles: (w?.collectibles ?? [])
        .filter((c) => !c.collected)
        .map((c) => ({ kind: c.kind, x: c.x, y: c.baseY })),
      boss: w?.boss
        ? {
            x: w.boss.x,
            y: w.boss.y,
            hp: w.boss.hp,
            maxHp: w.boss.maxHp,
            phase: w.boss.phase,
            state: w.boss.state,
            invulnTimer: w.boss.invulnTimer,
            projectiles: w.boss.projectiles.map((p) => ({
              x: p.x,
              y: p.y,
              vx: p.vx,
              reflected: p.reflected,
            })),
            shockwaves: w.boss.shockwaves.map((sw) => ({ x: sw.x, y: sw.y, vx: sw.vx })),
          }
        : null,
    };
  }

  public jumpToStage(idx: number) {
    const clamped = Math.max(0, Math.min(LEVELS.length - 1, idx));
    this.startStage(clamped, clamped === 0);
  }

  /** Deterministic capture helpers used solely by scripts/render_trailer.mjs. */
  public setManualStepMode(enabled: boolean) {
    this.manualStepMode = enabled;
    if (!enabled) {
      this.lastTs = performance.now();
      this.accum = 0;
    }
  }

  public setTrailerOverlay(opts: { caption?: string; sub?: string; fade?: number; endCard?: boolean }) {
    this.trailerCaption = opts.caption ?? '';
    this.trailerSub = opts.sub ?? '';
    this.trailerFade = Math.max(0, Math.min(1, opts.fade ?? 0));
    this.trailerEndCard = Boolean(opts.endCard);
  }

  public setTrailerScene(opts: {
    mode?: GameMode;
    stageIndex?: number;
    tx?: number;
    ty?: number;
    facing?: 1 | -1;
    stageSelectOpen?: boolean;
    titleCursor?: number;
    keepScore?: boolean;
    chiliSeconds?: number;
  }) {
    if (opts.mode === 'title') {
      this.returnToTitle();
      this.stageSelectOpen = Boolean(opts.stageSelectOpen);
      this.titleCursor = opts.titleCursor ?? 0;
      this.renderFrame();
      return;
    }
    if (opts.mode === 'victory') {
      this.mode = 'victory';
      this.allStageStars = LEVELS.map(() => [true, true, true]);
      this.totalRunBones = Math.max(this.totalRunBones, 148);
      this.score = Math.max(this.score, 24850);
      this.renderFrame();
      return;
    }
    if (typeof opts.stageIndex === 'number') {
      this.startStage(opts.stageIndex, !opts.keepScore);
      this.mode = 'playing';
      this.stageIntroTimer = 0;
    }
    if (this.world && typeof opts.tx === 'number') {
      this.roy.x = (opts.tx + 0.5) * TILE;
      if (typeof opts.ty === 'number') {
        this.roy.y = (opts.ty + 1) * TILE;
      }
      this.roy.vx = 0;
      this.roy.vy = 0;
      this.roy.onGround = true;
      if (opts.facing) this.roy.facing = opts.facing;
      this.snapCamera();
    }
    if (typeof opts.chiliSeconds === 'number' && opts.chiliSeconds > 0) {
      this.roy.chiliTimer = opts.chiliSeconds;
    }
    this.renderFrame();
  }

  public stepManual(override?: Partial<InputSnapshot>) {
    const empty: InputSnapshot = {
      left: false,
      right: false,
      up: false,
      down: false,
      upPressed: false,
      downPressed: false,
      leftPressed: false,
      rightPressed: false,
      jump: false,
      jumpPressed: false,
      barkPressed: false,
      pouncePressed: false,
      dashPressed: false,
      pausePressed: false,
      confirmPressed: false,
      cancelPressed: false,
      restartPressed: false,
      ...override,
    };
    this.fixedUpdate(FIXED_DT, empty);
    this.renderFrame();
  }

  private loop = (ts: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.pausedByVisibility || this.manualStepMode) return;

    const rawDt = Math.min(0.05, Math.max(0, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.accum += rawDt;

    while (this.accum >= FIXED_DT) {
      this.fixedUpdate(FIXED_DT);
      this.accum -= FIXED_DT;
    }

    this.renderFrame();
  };

  private fixedUpdate(dt: number, overrideInput?: InputSnapshot) {
    this.time += dt;
    if (this.navCooldown > 0) this.navCooldown = Math.max(0, this.navCooldown - dt);
    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);

    const inp = overrideInput ?? this.input.sample();
    if (this.mode === 'loading') return;

    if (this.mode === 'title') {
      this.updateTitle(inp);
      return;
    }
    if (this.mode === 'victory') {
      if (inp.confirmPressed || inp.pausePressed || inp.cancelPressed) {
        this.audio.playSelect();
        this.returnToTitle();
      }
      return;
    }
    if (this.mode === 'paused') {
      this.updatePause(inp);
      return;
    }
    if (this.mode === 'game_over') {
      if (inp.confirmPressed || inp.restartPressed) {
        this.audio.playSelect();
        this.respawnAtCheckpoint();
      } else if (inp.pausePressed || inp.cancelPressed) {
        this.audio.playSelect();
        this.returnToTitle();
      }
      return;
    }
    if (this.mode === 'stage_clear') {
      this.stageClearTimer -= dt;
      this.updateParticles(dt);
      if ((this.stageClearTimer <= 0 && inp.confirmPressed) || (inp.confirmPressed && this.stageClearTimer < 1.2)) {
        this.audio.playSelect();
        this.advanceAfterClear();
      }
      return;
    }
    if (this.mode === 'stage_intro') {
      this.stageIntroTimer -= dt;
      this.updateAmbientMotes(dt);
      if (this.stageIntroTimer <= 0 || inp.confirmPressed || inp.jumpPressed) {
        this.mode = 'playing';
      }
      return;
    }

    if (inp.pausePressed) {
      this.mode = 'paused';
      this.pauseCursor = 0;
      this.audio.setDuck(true);
      this.audio.playSelect();
      return;
    }

    if (inp.restartPressed) {
      this.restartCurrentStage();
      return;
    }

    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      return;
    }

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboCount = 0;
    }

    this.runTimeSec += dt;
    this.updateGameplay(dt, inp);
  }

  private updateTitle(inp: InputSnapshot) {
    const maxIdx = this.stageSelectOpen ? LEVELS.length - 1 : 2;
    if (inp.downPressed) {
      this.titleCursor = (this.titleCursor + 1) % (maxIdx + 1);
      this.navCooldown = 0.22;
      this.audio.playSelect();
    } else if (inp.upPressed) {
      this.titleCursor = (this.titleCursor + maxIdx) % (maxIdx + 1);
      this.navCooldown = 0.22;
      this.audio.playSelect();
    } else if (this.navCooldown <= 0) {
      if (inp.down) {
        this.titleCursor = (this.titleCursor + 1) % (maxIdx + 1);
        this.navCooldown = 0.16;
        this.audio.playSelect();
      } else if (inp.up) {
        this.titleCursor = (this.titleCursor + maxIdx) % (maxIdx + 1);
        this.navCooldown = 0.16;
        this.audio.playSelect();
      }
    }

    if (this.stageSelectOpen && (inp.pausePressed || inp.cancelPressed || inp.leftPressed)) {
      this.stageSelectOpen = false;
      this.titleCursor = 1;
      this.audio.playSelect();
      return;
    }

    if (inp.confirmPressed) {
      this.audio.unlock();
      this.audio.playSelect();
      if (!this.stageSelectOpen) {
        if (this.titleCursor === 0) this.startNewAdventure(0);
        else if (this.titleCursor === 1) {
          this.stageSelectOpen = true;
          this.titleCursor = 0;
        } else this.toggleMute();
      } else {
        this.startNewAdventure(this.titleCursor);
      }
    }
  }

  private updatePause(inp: InputSnapshot) {
    if (inp.pausePressed || inp.cancelPressed) {
      this.mode = 'playing';
      this.audio.setDuck(false);
      this.audio.playSelect();
      return;
    }
    if (inp.downPressed) {
      this.pauseCursor = (this.pauseCursor + 1) % 4;
      this.navCooldown = 0.22;
      this.audio.playSelect();
    } else if (inp.upPressed) {
      this.pauseCursor = (this.pauseCursor + 3) % 4;
      this.navCooldown = 0.22;
      this.audio.playSelect();
    } else if (this.navCooldown <= 0) {
      if (inp.down) {
        this.pauseCursor = (this.pauseCursor + 1) % 4;
        this.navCooldown = 0.16;
        this.audio.playSelect();
      } else if (inp.up) {
        this.pauseCursor = (this.pauseCursor + 3) % 4;
        this.navCooldown = 0.16;
        this.audio.playSelect();
      }
    }
    if (inp.confirmPressed) {
      this.audio.playSelect();
      if (this.pauseCursor === 0) {
        this.mode = 'playing';
        this.audio.setDuck(false);
      } else if (this.pauseCursor === 1) {
        this.audio.setDuck(false);
        this.restartCurrentStage();
      } else if (this.pauseCursor === 2) {
        this.toggleMute();
      } else {
        this.audio.setDuck(false);
        this.returnToTitle();
      }
    }
  }

  private restartCurrentStage() {
    this.score = this.stageStartScore;
    this.totalRunBones = this.stageStartRunBones;
    this.startStage(this.stageIndex, false);
  }

  private startNewAdventure(startIdx: number) {
    this.score = 0;
    this.totalRunBones = 0;
    this.runTimeSec = 0;
    this.stageSelectOpen = false;
    this.startStage(startIdx, true);
  }

  private returnToTitle() {
    this.mode = 'title';
    this.titleCursor = 0;
    this.stageSelectOpen = false;
    this.audio.setDuck(false);
    this.audio.playBgm('adventure');
  }

  private startStage(index: number, resetScore = false) {
    this.stageIndex = index;
    if (resetScore) {
      this.score = 0;
      this.totalRunBones = 0;
    }
    this.stageStartScore = this.score;
    this.stageStartRunBones = this.totalRunBones;
    const bp = LEVELS[index];
    this.world = new GameWorld(bp);
    this.roy.reset(this.world.spawnX, this.world.spawnY, true);
    this.bones = 0;
    this.starsCollected = [false, false, false];
    this.comboCount = 0;
    this.comboTimer = 0;
    this.roars = [];
    this.particles = [];
    this.texts = [];
    this.afterimages = [];
    this.deathDelayTimer = 0;
    this.initAmbientMotes(bp.theme);

    this.snapCamera();
    this.mode = 'stage_intro';
    this.stageIntroTimer = 1.65;
    this.audio.playBgm(bp.isBossStage ? 'boss' : 'adventure');
  }

  private respawnAtCheckpoint() {
    if (!this.world) return;
    const cx = this.roy.checkpointX;
    const cy = this.roy.checkpointY;
    const prevStars = [...this.starsCollected] as [boolean, boolean, boolean];
    const prevBones = this.bones;

    if (this.world.blueprint.isBossStage) {
      this.world = new GameWorld(this.world.blueprint);
      this.roy.reset(this.world.spawnX, this.world.spawnY, true);
    } else {
      this.roy.reset(cx, cy, true);
      this.roy.checkpointX = cx;
      this.roy.checkpointY = cy;
      this.starsCollected = prevStars;
      this.bones = prevBones;
      for (const cp of this.world.crumblePlatforms) {
        cp.state = 'solid';
        cp.timer = 0;
      }
      this.world.barrels = [];
      this.world.enemyProjectiles = [];
    }
    this.roars = [];
    this.particles = [];
    this.deathDelayTimer = 0;
    this.snapCamera();
    this.mode = 'playing';
  }

  private advanceAfterClear() {
    if (this.stageIndex + 1 < LEVELS.length) {
      this.unlockedStage = Math.max(this.unlockedStage, this.stageIndex + 1);
      this.startStage(this.stageIndex + 1, false);
    } else {
      this.mode = 'victory';
      this.audio.playBgm('adventure');
      this.audio.playStageClear();
    }
  }

  private initAmbientMotes(theme: WorldTheme) {
    this.motes = [];
    const count = theme === 2 ? 22 : theme === 4 ? 18 : 14;
    for (let i = 0; i < count; i++) {
      this.motes.push({
        x: Math.random() * GAME_W,
        y: Math.random() * GAME_H,
        vx: theme === 2 ? -22 - Math.random() * 20 : theme === 1 || theme === 5 ? 8 + Math.random() * 10 : (Math.random() - 0.5) * 14,
        vy: theme === 2 ? 16 + Math.random() * 18 : theme === 4 ? -6 - Math.random() * 8 : theme === 1 || theme === 5 ? -4 + Math.random() * 8 : -8 - Math.random() * 10,
        size: theme === 2 ? 3 : 2,
        color:
          theme === 1 || theme === 5
            ? i % 2 === 0 ? 'rgba(255, 250, 200, 0.50)' : 'rgba(255, 224, 150, 0.40)'
            : theme === 2
            ? i % 3 === 0 ? '#e85a2a' : i % 3 === 1 ? '#f2a531' : '#c93828'
            : theme === 4
            ? i % 2 === 0 ? 'rgba(110, 255, 224, 0.58)' : 'rgba(255, 224, 130, 0.45)'
            : i % 2 === 0 ? 'rgba(255, 240, 145, 0.65)' : 'rgba(180, 220, 255, 0.5)',
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private updateAmbientMotes(dt: number) {
    for (const m of this.motes) {
      m.phase += dt * 2.5;
      m.x += (m.vx + Math.sin(m.phase) * 12) * dt;
      m.y += m.vy * dt;
      if (m.x < -8) m.x = GAME_W + 6;
      if (m.x > GAME_W + 8) m.x = -6;
      if (m.y < -8) m.y = GAME_H + 6;
      if (m.y > GAME_H + 8) m.y = -6;
    }
  }

  private snapCamera() {
    if (!this.world) return;
    this.camX = Math.max(0, Math.min(Math.max(0, this.world.width - GAME_W), this.roy.x - GAME_W * 0.42));
    this.camY = Math.max(0, Math.min(Math.max(0, this.world.height - GAME_H), this.roy.y - GAME_H * 0.62));
  }

  private updateGameplay(dt: number, inp: InputSnapshot) {
    const world = this.world!;

    // 1. Moving Platforms, Crumble Platforms, See-Saws, Pendulums, Barrel Spawners, Gates, Bells, Springs
    for (const mp of world.movingPlatforms) {
      const prevX = mp.x;
      const prevY = mp.y;
      mp.t += dt * mp.speed;
      const s = (Math.sin(mp.t) + 1) * 0.5;
      mp.x = mp.startX + (mp.endX - mp.startX) * s;
      mp.y = mp.startY + (mp.endY - mp.startY) * s;
      mp.vx = (mp.x - prevX) / dt;
      mp.vy = (mp.y - prevY) / dt;
    }

    for (const cp of world.crumblePlatforms) {
      if (cp.state === 'shaking') {
        cp.timer -= dt;
        if (cp.timer <= 0) {
          cp.state = 'gone';
          cp.timer = 2.6;
          this.spawnBurst(cp.x + cp.w / 2, cp.y + 8, 10, '#c48d52', 110);
        }
      } else if (cp.state === 'gone') {
        cp.timer -= dt;
        if (cp.timer <= 0) cp.state = 'solid';
      }
    }

    // Physical See-Saw Spring-Damper Dynamics!
    for (const ss of world.seesaws) {
      ss.angVel += -ss.angle * 3.8 * dt; // Gentle restoring spring toward horizontal
      ss.angVel *= Math.pow(0.20, dt);
      ss.angle = Math.max(-0.34, Math.min(0.34, ss.angle + ss.angVel * dt));
    }

    // Swinging Spiky Pendulums!
    for (const p of world.pendulums) {
      p.phase += dt * p.speed;
      const ang = Math.sin(p.phase) * p.maxAngle;
      p.bobX = p.pivotX + Math.sin(ang) * p.length;
      p.bobY = p.pivotY + Math.cos(ang) * p.length;
    }

    // Rolling Oak Barrel Spawners & Barrel Physics!
    for (const bs of world.barrelSpawners) {
      bs.timer -= dt;
      if (bs.timer <= 0 && Math.abs(this.roy.x - bs.x) < 560) {
        bs.timer = bs.interval;
        world.barrels.push({
          id: this.nextDynamicId++,
          x: bs.x,
          y: bs.y,
          vx: bs.dir * 128,
          vy: 0,
          radius: 13,
          rot: 0,
          alive: true,
          life: 6.5,
        });
      }
    }

    for (let i = world.barrels.length - 1; i >= 0; i--) {
      const b = world.barrels[i];
      b.life -= dt;
      if (!b.alive || b.life <= 0 || b.y > world.height + 64) {
        world.barrels.splice(i, 1);
        continue;
      }
      b.vy = Math.min(540, b.vy + 1100 * dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += (b.vx / b.radius) * dt;

      // Ground bounce & wall bounce for barrels
      const col = Math.floor(b.x / TILE);
      const footRow = Math.floor((b.y + b.radius) / TILE);
      if (world.isSolidTile(col, footRow)) {
        b.y = footRow * TILE - b.radius;
        b.vy = -135; // Lively little barrel hops!
      }
      const wallCol = Math.floor((b.x + Math.sign(b.vx) * b.radius) / TILE);
      const midRow = Math.floor(b.y / TILE);
      if (world.isSolidTile(wallCol, midRow)) {
        b.alive = false;
        this.spawnBurst(b.x, b.y, 10, '#9e6232', 130);
      }
    }

    // Active Bone Ring challenge timers
    for (const br of world.boneRings) {
      if (br.triggered && !br.completed) {
        br.timer -= dt;
        if (br.timer <= 0) {
          // Time expired -> clear uncollected ring bones and let player retry the ring!
          br.triggered = false;
          br.collectedCount = 0;
          world.collectibles = world.collectibles.filter((c) => c.ringId !== br.id);
          this.spawnText(this.roy.x, this.roy.y - 44, 'RING RESET!', '#a8d5ff');
        }
      }
    }

    for (const b of world.bells) {
      if (b.swingTimer > 0) b.swingTimer = Math.max(0, b.swingTimer - dt);
    }
    for (const g of world.gates) {
      if (g.open && g.progress < 1) g.progress = Math.min(1, g.progress + dt * 2.2);
    }
    for (const sp of world.springs) {
      if (sp.bounceAnim > 0) sp.bounceAnim = Math.max(0, sp.bounceAnim - dt);
    }

    // 2. Update Roy
    this.roy.update(dt, inp, world, {
      onJump: (kind) => {
        if (kind === 'jump') this.audio.playJump();
        else if (kind === 'spin') this.audio.playSpinJump();
        else this.audio.playWallJump();
      },
      onLand: () => this.audio.playLand(),
      onDash: () => {
        this.audio.playDash();
        this.addShake(2.5, 0.10);
        this.input.rumble(55, 0.25, 0.12);
      },
      onBark: (x, y, facing, superCharged) => {
        this.audio.playBark();
        this.roars.push({
          x,
          y,
          vx: facing * (superCharged ? 420 : 350),
          facing,
          life: superCharged ? 0.44 : 0.36,
          maxLife: superCharged ? 0.44 : 0.36,
          radius: superCharged ? 24 : 16,
          superCharged,
        });
        this.addShake(superCharged ? 4.5 : 2.5, 0.10);
        this.input.rumble(superCharged ? 130 : 85, superCharged ? 0.65 : 0.40, superCharged ? 0.50 : 0.22);
        this.spawnText(x + facing * 12, y - 16, superCharged ? 'MEGA ROAR!' : 'ROAR!', superCharged ? '#ff8c33' : '#ffe866');
      },
      onPounce: () => this.audio.playPounce(),
      onTryDig: () => this.tryDigNearestMound(world),
      onDust: (x, y, count, color = '#e5dac3') => this.spawnBurst(x, y, count, color, 85),
      onAfterimage: (img) => this.afterimages.push(img),
    });

    if (this.roy.alive && this.roy.y > world.height + 64) {
      this.roy.hp = 0;
      this.roy.alive = false;
      this.roy.deathTimer = 0;
      this.audio.playDeath();
    }

    if (!this.roy.alive) {
      this.deathDelayTimer += dt;
      this.updateParticles(dt);
      if (this.deathDelayTimer >= 1.35) this.mode = 'game_over';
      return;
    }

    const royBox = this.roy.getHitbox();
    const attackBox = this.roy.getAttackBox();

    // 3. Springs, Bouncy Mushrooms, & Bouncy Striped Shop Awnings!
    for (const sp of world.springs) {
      const spRect: Rect = { x: sp.x, y: sp.y, w: sp.w, h: sp.h };
      if (overlaps(royBox, spRect) && this.roy.vy >= -40) {
        const extra = sp.kind === 'awning' ? Math.min(90, Math.max(0, this.roy.vy * 0.22)) : 0;
        this.roy.vy = -(sp.power + extra);
        this.roy.onGround = false;
        this.roy.airJumpsLeft = 1;
        this.roy.airDashReady = true;
        this.roy.spinTimer = 0.28;
        sp.bounceAnim = 0.42;
        if (sp.kind === 'awning') {
          this.audio.playAwning();
          this.input.rumble(55, 0.28, 0.10);
          this.spawnBurst(sp.x + sp.w / 2, sp.y + 4, 10, '#fff2d6', 140);
          this.spawnText(sp.x + sp.w / 2, sp.y - 12, 'BOING!', '#ffe866');
        } else {
          this.audio.playSpring();
          this.input.rumble(50, 0.25, 0.10);
          this.spawnBurst(sp.x + sp.w / 2, sp.y + 4, 8, '#ffe66d', 130);
        }
      }
    }

    // 4. Breakable Cracked Brick Walls (smash with Dash, Pounce, or Chili Turbo!)
    for (const bw of world.breakableWalls) {
      if (bw.broken) continue;
      const expand: Rect = { x: bw.x - 6, y: bw.y - 4, w: bw.w + 12, h: bw.h + 8 };
      if ((attackBox && overlaps(attackBox, expand)) || (this.roy.chiliTimer > 0 && overlaps(royBox, expand))) {
        this.shatterBreakableWall(bw);
      }
    }

    // 5. Treat Crates
    for (const cr of world.crates) {
      if (cr.broken) continue;
      const expandCr: Rect = { x: cr.x - 4, y: cr.y - 4, w: cr.w + 8, h: cr.h + 8 };
      const smashedByAttack = attackBox !== null && overlaps(attackBox, expandCr);
      const smashedByStomp =
        this.roy.vy > 120 &&
        this.roy.y <= cr.y + 14 &&
        royBox.x + royBox.w > cr.x + 2 &&
        royBox.x < cr.x + cr.w - 2;

      if (smashedByAttack || smashedByStomp) {
        cr.broken = true;
        this.audio.playCrateBreak();
        this.hitStop = 0.04;
        this.addShake(4, 0.14);
        this.input.rumble(70, 0.35, 0.22);
        this.spawnBurst(cr.x + 16, cr.y + 16, 14, '#c7853e', 175);
        if (smashedByStomp) this.roy.bounce(-360);

        if (cr.reward === 'heart') {
          world.collectibles.push({
            id: this.nextDynamicId++, kind: 'heart',
            x: cr.x + 16, y: cr.y + 12, baseY: cr.y + 12, collected: false, bobPhase: 0,
          });
          this.spawnText(cr.x + 16, cr.y - 6, 'TREAT!', '#ff8da1');
        } else if (cr.reward === 'chili') {
          world.collectibles.push({
            id: this.nextDynamicId++, kind: 'chili',
            x: cr.x + 16, y: cr.y + 12, baseY: cr.y + 12, collected: false, bobPhase: 0,
          });
          this.spawnText(cr.x + 16, cr.y - 6, 'HOT CHILI!', '#ff7b24');
        } else {
          for (let k = -1; k <= 1; k++) {
            world.collectibles.push({
              id: this.nextDynamicId++, kind: 'bone',
              x: cr.x + 16 + k * 22, y: cr.y + 8 - Math.abs(k) * 8, baseY: cr.y + 8 - Math.abs(k) * 8,
              collected: false, bobPhase: k * 0.8,
            });
          }
          this.score += 50;
          this.spawnText(cr.x + 16, cr.y - 6, '+50', '#ffe66d');
        }
      }
    }

    // 6. Golden Bone Challenge Rings!
    for (const br of world.boneRings) {
      if (br.triggered || br.completed) continue;
      const ringBox: Rect = { x: br.x - 16, y: br.y - 24, w: 32, h: 48 };
      if (overlaps(royBox, ringBox)) {
        br.triggered = true;
        br.timer = br.maxTime;
        br.collectedCount = 0;
        this.audio.playRingStart();
        this.spawnBurst(br.x, br.y, 18, '#7df5ff', 160);
        this.spawnText(br.x, br.y - 30, 'GRAB ALL 8 BONES!', '#7df5ff');
        for (let idx = 0; idx < br.boneCoords.length; idx++) {
          const pt = br.boneCoords[idx];
          world.collectibles.push({
            id: this.nextDynamicId++,
            kind: 'ring_bone',
            x: pt.x,
            y: pt.y,
            baseY: pt.y,
            collected: false,
            bobPhase: idx * 0.45,
            ringId: br.id,
          });
        }
      }
    }

    // 7. Collectibles (Bones, Star Bones, Heart Steaks, Hot-Chili Turbo, Ring Bones, Mega-Bone!)
    for (const c of world.collectibles) {
      if (c.collected) continue;
      const r = c.kind === 'bone' || c.kind === 'ring_bone' ? 17 : 22;
      const cBox: Rect = { x: c.x - r, y: c.baseY - r, w: r * 2, h: r * 2 };
      if (overlaps(royBox, cBox)) {
        c.collected = true;
        if (c.kind === 'bone') {
          this.bones++;
          this.totalRunBones++;
          this.score += 100;
          this.audio.playBone();
          this.spawnBurst(c.x, c.baseY, 7, '#fff7d6', 100);
          this.spawnText(c.x, c.baseY - 12, '+100', '#fff8d4');
        } else if (c.kind === 'ring_bone') {
          this.bones++;
          this.totalRunBones++;
          this.score += 150;
          this.audio.playBone();
          this.spawnBurst(c.x, c.baseY, 9, '#7df5ff', 120);
          const ring = world.boneRings.find((br) => br.id === c.ringId);
          if (ring && !ring.completed) {
            ring.collectedCount++;
            if (ring.collectedCount >= ring.boneCoords.length) {
              ring.completed = true;
              this.score += 1500;
              this.audio.playStarBone();
              this.hitStop = 0.05;
              this.spawnBurst(c.x, c.baseY, 24, '#ffe866', 200);
              this.spawnText(c.x, c.baseY - 22, 'RING PERFECT! +1500', '#7df5ff');
            }
          }
        } else if (c.kind === 'star_bone') {
          const idx = c.starIndex ?? 0;
          this.starsCollected[idx] = true;
          this.allStageStars[this.stageIndex][idx] = true;
          this.score += 1000;
          this.audio.playStarBone();
          this.hitStop = 0.055;
          this.spawnBurst(c.x, c.baseY, 18, '#ffd95a', 170);
          this.spawnText(c.x, c.baseY - 16, 'STAR BONE! +1000', '#ffe866');
        } else if (c.kind === 'heart') {
          this.roy.hp = Math.min(this.roy.maxHp, this.roy.hp + 1);
          this.score += 200;
          this.audio.playHeart();
          this.spawnBurst(c.x, c.baseY, 12, '#ff6b8b', 120);
          this.spawnText(c.x, c.baseY - 12, '+1 HEART!', '#ff9eb5');
        } else if (c.kind === 'chili') {
          this.roy.chiliTimer = 8.0;
          this.score += 500;
          this.audio.playChili();
          this.hitStop = 0.055;
          this.addShake(5, 0.22);
          this.spawnBurst(c.x, c.baseY, 24, '#ff6b2b', 200);
          this.spawnBurst(c.x, c.baseY, 14, '#ffe866', 170);
          this.spawnText(c.x, c.baseY - 22, 'SUPER CHILI TURBO!', '#ff9133');
        } else if (c.kind === 'mega_bone') {
          this.score += 5000;
          this.audio.playStageClear();
          this.spawnBurst(c.x, c.baseY, 36, '#ffe066', 220);
          this.mode = 'victory';
          this.audio.playBgm('adventure');
          return;
        }
      }
    }

    // 8. Checkpoints
    for (const cp of world.checkpoints) {
      if (cp.activated) continue;
      const cpRect: Rect = { x: cp.x - 22, y: cp.y - 54, w: 44, h: 54 };
      if (overlaps(royBox, cpRect)) {
        cp.activated = true;
        this.roy.checkpointX = cp.x;
        this.roy.checkpointY = cp.y;
        this.roy.hp = Math.min(this.roy.maxHp, this.roy.hp + 1);
        this.audio.playCheckpoint();
        this.spawnBurst(cp.x, cp.y - 28, 16, '#ffe66d', 150);
        this.spawnText(cp.x, cp.y - 52, 'CHECKPOINT!', '#ffe66d');
      }
    }

    // 9. Hazards: Briar Spikes, Swinging Spiky Pendulums, Rolling Barrels
    for (const sp of world.spikeRects) {
      if (overlaps(royBox, sp)) this.hurtRoy(sp.x + sp.w / 2);
    }

    for (const p of world.pendulums) {
      const pBox: Rect = { x: p.bobX - p.radius + 2, y: p.bobY - p.radius + 2, w: (p.radius - 2) * 2, h: (p.radius - 2) * 2 };
      if (overlaps(royBox, pBox)) {
        this.hurtRoy(p.bobX);
      }
    }

    for (const b of world.barrels) {
      if (!b.alive) continue;
      const bBox: Rect = { x: b.x - b.radius, y: b.y - b.radius, w: b.radius * 2, h: b.radius * 2 };
      if (attackBox && overlaps(attackBox, bBox)) {
        b.alive = false;
        this.score += 120;
        this.audio.playCrateBreak();
        this.hitStop = 0.035;
        this.spawnBurst(b.x, b.y, 14, '#b57238', 170);
        this.spawnText(b.x, b.y - 16, 'SMASH! +120', '#ffe66d');
      } else if (overlaps(royBox, bBox)) {
        const isStomp = this.roy.vy > 30 && this.roy.y <= b.y;
        if (isStomp) {
          b.alive = false;
          this.roy.bounce(-380);
          this.score += 120;
          this.audio.playCrateBreak();
          this.spawnBurst(b.x, b.y, 12, '#b57238', 150);
          this.spawnText(b.x, b.y - 16, 'BARREL HOP! +120', '#ffe66d');
        } else {
          this.hurtRoy(b.x);
        }
      }
    }

    // 10. Roar Shockwaves -> Bells, Breakable Walls, Barrels, Acorns, Enemies, Boss!
    this.updateRoarWaves(dt, world);

    // 11. Enemy Projectiles (Squirrel Acorns!)
    this.updateEnemyProjectiles(dt, world, royBox);

    // 12. All 7 Enemy Types!
    this.updateEnemies(dt, world, royBox, attackBox);

    // 13. King Raccoon Boss
    if (world.boss) {
      this.updateBoss(dt, world, world.boss, royBox, attackBox);
    }

    // 14. Goal check
    if (!world.blueprint.isBossStage && world.goalRect.w > 0 && overlaps(royBox, world.goalRect)) {
      this.mode = 'stage_clear';
      this.stageClearTimer = 2.0;
      this.score += 500 + this.roy.hp * 100;
      this.audio.playStageClear();
      this.spawnBurst(this.roy.x, this.roy.y - 20, 28, '#ffd95a', 190);
      return;
    }

    // 15. Smooth pixel camera follow
    const targetCamX = Math.max(
      0,
      Math.min(Math.max(0, world.width - GAME_W), this.roy.x + this.roy.facing * 44 - GAME_W / 2)
    );
    const targetCamY = Math.max(
      0,
      Math.min(Math.max(0, world.height - GAME_H), this.roy.y - GAME_H * 0.64)
    );
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 7.5);
    this.camY += (targetCamY - this.camY) * Math.min(1, dt * 6.0);

    this.updateParticles(dt);
    this.updateAmbientMotes(dt);
  }

  private tryDigNearestMound(world: GameWorld): boolean {
    for (const dm of world.digMounds) {
      if (dm.dug) continue;
      if (Math.abs(this.roy.x - dm.x) < 34 && Math.abs(this.roy.y - dm.y) < 24) {
        dm.dug = true;
        this.roy.x = dm.x - this.roy.facing * 6;
        this.roy.startDig();
        this.audio.playDig();
        this.addShake(3, 0.14);
        this.input.rumble(75, 0.35, 0.18);
        this.spawnBurst(dm.x, dm.y - 6, 16, '#8a5228', 165);
        this.spawnBurst(dm.x, dm.y - 10, 10, '#ffe866', 145);

        if (dm.reward === 'chili') {
          world.collectibles.push({
            id: this.nextDynamicId++, kind: 'chili',
            x: dm.x, y: dm.y - 26, baseY: dm.y - 26, collected: false, bobPhase: 0,
          });
          this.spawnText(dm.x, dm.y - 40, 'DUG UP HOT CHILI!', '#ff8c33');
        } else {
          // Fountain of 4 gleaming ivory bones!
          for (let k = -1.5; k <= 1.5; k += 1) {
            world.collectibles.push({
              id: this.nextDynamicId++, kind: 'bone',
              x: dm.x + k * 24, y: dm.y - 22 - (1.5 - Math.abs(k)) * 12,
              baseY: dm.y - 22 - (1.5 - Math.abs(k)) * 12,
              collected: false, bobPhase: k,
            });
          }
          this.score += 150;
          this.spawnText(dm.x, dm.y - 42, 'TREASURE DUG! +150', '#ffe866');
        }
        return true;
      }
    }
    return false;
  }

  private shatterBreakableWall(bw: { x: number; y: number; w: number; h: number; broken: boolean }) {
    bw.broken = true;
    this.score += 150;
    this.audio.playBrickSmash();
    this.hitStop = 0.045;
    this.addShake(5.5, 0.18);
    this.spawnBurst(bw.x + 16, bw.y + 16, 18, '#a84f32', 195);
    this.spawnBurst(bw.x + 16, bw.y + 16, 8, '#ffe066', 150);
    this.spawnText(bw.x + 16, bw.y - 10, 'SHATTER!', '#ffe66d');
  }

  private updateRoarWaves(dt: number, world: GameWorld) {
    for (let i = this.roars.length - 1; i >= 0; i--) {
      const r = this.roars[i];
      r.x += r.vx * dt;
      r.life -= dt;
      r.radius = (r.superCharged ? 24 : 16) + (1 - r.life / r.maxLife) * (r.superCharged ? 30 : 20);
      if (r.life <= 0) {
        this.roars.splice(i, 1);
        continue;
      }

      const rBox: Rect = { x: r.x - r.radius, y: r.y - r.radius, w: r.radius * 2, h: r.radius * 2 };

      // 1. Ring Brass Bell Switches
      for (const b of world.bells) {
        const bBox: Rect = { x: b.x - 22, y: b.y - 24, w: 44, h: 48 };
        if (overlaps(rBox, bBox)) {
          b.swingTimer = 1.1;
          if (!b.rung) {
            b.rung = true;
            this.audio.playBell();
            this.hitStop = 0.045;
            this.addShake(4, 0.22);
            this.spawnBurst(b.x, b.y, 16, '#ffe66d', 150);
            this.spawnText(b.x, b.y - 28, 'DING! OPEN!', '#ffe866');
            for (const g of world.gates) {
              if (g.id === b.targetGateId) g.open = true;
            }
          }
        }
      }

      // 2. Shatter Cracked Breakable Brick Walls with ROAR!
      for (const bw of world.breakableWalls) {
        if (!bw.broken && overlaps(rBox, bw)) {
          this.shatterBreakableWall(bw);
        }
      }

      // 3. Blast Rolling Barrels with ROAR!
      for (const bar of world.barrels) {
        if (!bar.alive) continue;
        const bBox: Rect = { x: bar.x - bar.radius, y: bar.y - bar.radius, w: bar.radius * 2, h: bar.radius * 2 };
        if (overlaps(rBox, bBox)) {
          bar.alive = false;
          this.score += 100;
          this.audio.playCrateBreak();
          this.spawnBurst(bar.x, bar.y, 12, '#b57238', 150);
          this.spawnText(bar.x, bar.y - 14, 'BLAST!', '#ffe66d');
        }
      }

      // 4. Reflect Squirrel Acorns right back at the Squirrel!
      for (const ep of world.enemyProjectiles) {
        if (ep.reflected) continue;
        const pBox: Rect = { x: ep.x - ep.radius - 6, y: ep.y - ep.radius - 6, w: (ep.radius + 6) * 2, h: (ep.radius + 6) * 2 };
        if (overlaps(rBox, pBox)) {
          ep.reflected = true;
          ep.vx = r.facing * 320;
          ep.vy = -120;
          this.audio.playBell();
          this.spawnBurst(ep.x, ep.y, 8, '#ffe866', 120);
          this.spawnText(ep.x, ep.y - 14, 'BAT BACK!', '#ffe866');
        }
      }

      // 5. Stun / Flip / KO Enemies!
      for (const e of world.enemies) {
        if (!e.alive) continue;
        const eBox = this.getEnemyBox(e);
        if (overlaps(rBox, eBox)) {
          if (e.kind === 'hedgehog' && e.state !== 'stunned') {
            e.state = 'stunned';
            e.stateTimer = 4.5;
            e.vy = -210;
            e.vx = r.facing * 80;
            this.audio.playEnemyFlip();
            this.spawnBurst(e.x, e.y - 14, 10, '#ffe866', 120);
            this.spawnText(e.x, e.y - 34, 'FLIPPED!', '#ffe866');
          } else if ((e.kind === 'cat' || e.kind === 'badger' || e.kind === 'squirrel' || e.kind === 'frog') && e.state !== 'stunned') {
            e.state = 'stunned';
            e.stateTimer = e.kind === 'badger' ? 2.4 : 1.8;
            e.vx = r.facing * 120;
            e.vy = -140;
            this.audio.playEnemyFlip();
            this.spawnText(e.x, e.y - 40, e.kind === 'badger' ? 'BADGER STUNNED!' : 'STUNNED!', '#ffe866');
          } else if (e.kind === 'crow' || e.kind === 'wasp') {
            this.defeatEnemy(e, 200, 'ROAR KO!');
          }
        }
      }

      // 6. Boss & Boss Projectile Deflection!
      if (world.boss && world.boss.active && world.boss.state !== 'defeated') {
        const b = world.boss;
        for (const proj of b.projectiles) {
          if (!proj.reflected) {
            const pBox: Rect = {
              x: proj.x - proj.radius - 6, y: proj.y - proj.radius - 6,
              w: (proj.radius + 6) * 2, h: (proj.radius + 6) * 2,
            };
            if (overlaps(rBox, pBox)) {
              proj.reflected = true;
              proj.vx = (b.x >= proj.x ? 1 : -1) * 350;
              proj.vy = -45;
              this.audio.playBell();
              this.hitStop = 0.045;
              this.spawnBurst(proj.x, proj.y, 12, '#fff6a6', 160);
              this.spawnText(proj.x, proj.y - 16, 'DEFLECT!', '#ffe66d');
            }
          }
        }

        const bBox = this.getBossBox(b);
        if (overlaps(rBox, bBox) && (b.state === 'strut' || b.state === 'windup') && b.invulnTimer <= 0) {
          b.state = 'stunned';
          b.stateTimer = 2.4;
          b.animTime = 0;
          b.vx = r.facing * 90;
          this.audio.playBossHurt();
          this.hitStop = 0.05;
          this.addShake(5, 0.16);
          this.spawnBurst(b.x, b.y - 44, 14, '#ffe866', 150);
          this.spawnText(b.x, b.y - 84, 'CROWN RATTLED!', '#ffe866');
          this.roars.splice(i, 1);
        }
      }
    }
  }

  private updateEnemyProjectiles(dt: number, world: GameWorld, royBox: Rect) {
    for (let i = world.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = world.enemyProjectiles[i];
      p.life -= dt;
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += dt * 11;

      if (p.life <= 0 || world.isSolidTile(Math.floor(p.x / TILE), Math.floor(p.y / TILE))) {
        this.spawnBurst(p.x, p.y, 5, '#b57a3c', 80);
        world.enemyProjectiles.splice(i, 1);
        continue;
      }

      const pBox: Rect = { x: p.x - p.radius, y: p.y - p.radius, w: p.radius * 2, h: p.radius * 2 };
      if (p.reflected) {
        for (const e of world.enemies) {
          if (e.alive && overlaps(pBox, this.getEnemyBox(e))) {
            this.defeatEnemy(e, 300, 'ACORN COUNTER!');
            world.enemyProjectiles.splice(i, 1);
            break;
          }
        }
      } else if (overlaps(pBox, royBox)) {
        world.enemyProjectiles.splice(i, 1);
        this.hurtRoy(p.x);
      }
    }
  }

  private getEnemyBox(e: Enemy): Rect {
    if (e.kind === 'badger') return { x: e.x - 24, y: e.y - 34, w: 48, h: 34 };
    if (e.kind === 'cat') return { x: e.x - 20, y: e.y - 32, w: 40, h: 32 };
    if (e.kind === 'squirrel') return { x: e.x - 16, y: e.y - 34, w: 32, h: 34 };
    if (e.kind === 'hedgehog') return { x: e.x - 16, y: e.y - 26, w: 32, h: 26 };
    if (e.kind === 'frog') return { x: e.x - 15, y: e.y - 24, w: 30, h: 24 };
    return { x: e.x - 15, y: e.y - 14, w: 30, h: 28 };
  }

  private updateEnemies(dt: number, world: GameWorld, royBox: Rect, attackBox: Rect | null) {
    for (const e of world.enemies) {
      if (!e.alive) continue;
      e.animTime += dt;
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);
      if (e.hurtFlash > 0) e.hurtFlash = Math.max(0, e.hurtFlash - dt);
      if ((e.turnCooldown ?? 0) > 0) e.turnCooldown = Math.max(0, (e.turnCooldown ?? 0) - dt);

      const flipFacing = (newDir?: 1 | -1) => {
        const target = newDir ?? ((e.facing * -1) as 1 | -1);
        if (target === e.facing) return;
        if ((e.turnCooldown ?? 0) > 0) return;
        e.facing = target;
        e.turnCooldown = 0.28;
      };

      const dx = this.roy.x - e.x;
      const dy = this.roy.y - e.y;

      if (e.kind === 'cat') {
        if (e.state === 'stunned') {
          e.stateTimer -= dt;
          e.vx *= Math.pow(0.06, dt);
          e.vy = Math.min(500, e.vy + 1000 * dt);
          const nx = e.x + e.vx * dt;
          const dir = Math.sign(e.vx) || e.facing;
          if (
            !world.isSolidTile(Math.floor((nx + dir * 20) / TILE), Math.floor((e.y - 12) / TILE)) &&
            world.hasGroundSupport(nx + dir * 16, e.homeY)
          ) {
            e.x = nx;
          } else {
            e.vx = 0;
          }
          e.y = Math.min(e.homeY, e.y + e.vy * dt);
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else if (e.state === 'attack') {
          e.stateTimer -= dt;
          const nx = e.x + e.vx * dt;
          const dir = Math.sign(e.vx) || e.facing;
          if (
            !world.isSolidTile(Math.floor((nx + dir * 20) / TILE), Math.floor((e.y - 12) / TILE)) &&
            world.hasGroundSupport(nx + dir * 18, e.y)
          ) {
            e.x = nx;
          } else {
            e.vx = 0;
          }
          e.vx *= Math.pow(0.18, dt);
          if (e.stateTimer <= 0) {
            e.state = 'patrol';
            e.attackCooldown = 1.2;
          }
        } else {
          const canMove = (dir: 1 | -1) => {
            const tx = e.x + dir * 62 * dt;
            const outOfBounds = (dir < 0 && tx < e.patrolMinX) || (dir > 0 && tx > e.patrolMaxX);
            const blockedWall = world.isSolidTile(Math.floor((tx + dir * 20) / TILE), Math.floor((e.y - 12) / TILE));
            const hasFloor = world.hasGroundSupport(tx + dir * 18, e.y);
            return !outOfBounds && !blockedWall && hasFloor;
          };
          if (canMove(e.facing)) {
            e.x += e.facing * 62 * dt;
          } else if (canMove((e.facing * -1) as 1 | -1)) {
            flipFacing();
          }
          if (e.attackCooldown <= 0 && Math.abs(dx) < 88 && Math.abs(dy) < 38) {
            if (Math.abs(dx) > 14) flipFacing(dx >= 0 ? 1 : -1);
            e.state = 'attack';
            e.stateTimer = 0.56;
            e.animTime = 0;
            e.vx = e.facing * 135;
          }
        }
      } else if (e.kind === 'hedgehog') {
        if (e.state === 'stunned') {
          e.stateTimer -= dt;
          e.vx *= Math.pow(0.05, dt);
          e.vy = Math.min(500, e.vy + 1000 * dt);
          const nx = e.x + e.vx * dt;
          const dir = Math.sign(e.vx) || e.facing;
          if (
            !world.isSolidTile(Math.floor((nx + dir * 16) / TILE), Math.floor((e.y - 10) / TILE)) &&
            world.hasGroundSupport(nx + dir * 14, e.homeY)
          ) {
            e.x = nx;
          } else {
            e.vx = 0;
          }
          e.y = Math.min(e.homeY, e.y + e.vy * dt);
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else if (e.state === 'curled') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else {
          if (Math.abs(dx) < 62 && dy < -10 && dy > -105) {
            e.state = 'curled';
            e.stateTimer = 0.7;
          } else {
            const canMove = (dir: 1 | -1) => {
              const tx = e.x + dir * 44 * dt;
              const outOfBounds = (dir < 0 && tx < e.patrolMinX) || (dir > 0 && tx > e.patrolMaxX);
              const blocked = world.isSolidTile(Math.floor((tx + dir * 16) / TILE), Math.floor((e.y - 10) / TILE));
              const floor = world.hasGroundSupport(tx + dir * 14, e.y);
              return !outOfBounds && !blocked && floor;
            };
            if (canMove(e.facing)) {
              e.x += e.facing * 44 * dt;
            } else if (canMove((e.facing * -1) as 1 | -1)) {
              flipFacing();
            }
          }
        }
      } else if (e.kind === 'crow') {
        if (e.state === 'patrol') {
          e.x += e.facing * 72 * dt;
          e.y = e.homeY + Math.sin(e.animTime * 4) * 10;
          if (e.x < e.patrolMinX) e.facing = 1;
          if (e.x > e.patrolMaxX) e.facing = -1;
          if (e.attackCooldown <= 0 && Math.abs(dx) < 120 && dy > 24 && dy < 200) {
            e.state = 'dive';
            e.facing = dx >= 0 ? 1 : -1;
            e.vx = e.facing * 145;
            e.vy = 180;
            e.stateTimer = 0.85;
          }
        } else if (e.state === 'dive') {
          e.stateTimer -= dt;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          e.vy -= 190 * dt;
          if (e.stateTimer <= 0 || e.y >= world.height - 54) e.state = 'return';
        } else if (e.state === 'return') {
          const toHomeY = e.homeY - e.y;
          e.y += Math.sign(toHomeY) * Math.min(Math.abs(toHomeY), 115 * dt);
          e.x += e.facing * 50 * dt;
          if (Math.abs(e.y - e.homeY) < 6) {
            e.y = e.homeY;
            e.state = 'patrol';
            e.attackCooldown = 1.6;
          }
        }
      } else if (e.kind === 'squirrel') {
        // Cheeky Acorn-Chucking Squirrel!
        if (e.state === 'stunned') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else if (e.state === 'attack') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0.36 && e.attackCooldown <= 0) {
            e.attackCooldown = 2.15;
            const throwDir = dx >= 0 ? 1 : -1;
            e.facing = throwDir;
            world.enemyProjectiles.push({
              x: e.x + throwDir * 14,
              y: e.y - 22,
              vx: throwDir * 170,
              vy: -155,
              radius: 7,
              rot: 0,
              reflected: false,
              life: 2.8,
            });
            this.audio.playAcornToss();
          }
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else {
          if (Math.abs(dx) > 16) flipFacing(dx >= 0 ? 1 : -1);
          if (e.attackCooldown <= 0 && Math.abs(dx) < 270 && Math.abs(dy) < 130) {
            e.state = 'attack';
            e.stateTimer = 0.72;
            e.animTime = 0;
          }
        }
      } else if (e.kind === 'badger') {
        // Burly Grumpy Badger Bruiser — prowls & aggressively CHARGES!
        if (e.state === 'stunned') {
          e.stateTimer -= dt;
          e.vx *= Math.pow(0.06, dt);
          e.vy = Math.min(500, e.vy + 1000 * dt);
          const nx = e.x + e.vx * dt;
          const dir = Math.sign(e.vx) || e.facing;
          if (
            !world.isSolidTile(Math.floor((nx + dir * 24) / TILE), Math.floor((e.y - 14) / TILE)) &&
            world.hasGroundSupport(nx + dir * 20, e.homeY)
          ) {
            e.x = nx;
          } else {
            e.vx = 0;
          }
          e.y = Math.min(e.homeY, e.y + e.vy * dt);
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else if (e.state === 'charge') {
          e.stateTimer -= dt;
          const nextX = e.x + e.facing * 162 * dt;
          const blocked = world.isSolidTile(Math.floor((nextX + e.facing * 24) / TILE), Math.floor((e.y - 14) / TILE));
          const floor = world.hasGroundSupport(nextX + e.facing * 22, e.y);
          if (blocked || !floor || e.stateTimer <= 0) {
            e.state = blocked ? 'stunned' : 'patrol';
            e.stateTimer = blocked ? 1.8 : 0;
            e.attackCooldown = 1.6;
            if (blocked) {
              this.addShake(3.5, 0.12);
              this.spawnText(e.x, e.y - 42, 'BONK!', '#ffe866');
            }
          } else {
            e.x = nextX;
          }
        } else {
          const canMove = (dir: 1 | -1) => {
            const tx = e.x + dir * 52 * dt;
            const outOfBounds = (dir < 0 && tx < e.patrolMinX) || (dir > 0 && tx > e.patrolMaxX);
            const blocked = world.isSolidTile(Math.floor((tx + dir * 24) / TILE), Math.floor((e.y - 14) / TILE));
            const floor = world.hasGroundSupport(tx + dir * 22, e.y);
            return !outOfBounds && !blocked && floor;
          };
          if (canMove(e.facing)) {
            e.x += e.facing * 52 * dt;
          } else if (canMove((e.facing * -1) as 1 | -1)) {
            flipFacing();
          }
          if (e.attackCooldown <= 0 && Math.abs(dx) < 175 && Math.abs(dy) < 42) {
            if (Math.abs(dx) > 14) flipFacing(dx >= 0 ? 1 : -1);
            e.state = 'charge';
            e.stateTimer = 1.25;
            this.audio.playBadgerCharge();
          }
        }
      } else if (e.kind === 'wasp') {
        // Buzzing Garden Wasp — figure-8 patrol + fast horizontal sting dart!
        if (e.state === 'charge') {
          e.stateTimer -= dt;
          e.x += e.facing * 185 * dt;
          if (e.stateTimer <= 0 || e.x < e.patrolMinX - 48 || e.x > e.patrolMaxX + 48) {
            e.state = 'patrol';
            e.attackCooldown = 1.8;
          }
        } else {
          e.x = e.homeX + Math.sin(e.animTime * 1.9) * 68;
          e.y = e.homeY + Math.sin(e.animTime * 3.8) * 20;
          const cosV = Math.cos(e.animTime * 1.9);
          if (Math.abs(cosV) > 0.15) flipFacing(cosV >= 0 ? 1 : -1);
          if (e.attackCooldown <= 0 && Math.abs(dx) < 190 && Math.abs(dy) < 36) {
            if (Math.abs(dx) > 14) flipFacing(dx >= 0 ? 1 : -1);
            e.state = 'charge';
            e.stateTimer = 0.72;
          }
        }
      } else if (e.kind === 'frog') {
        // Springy Garden Frog — rhythmic crouch telegraph & high hop!
        if (e.state === 'stunned') {
          e.stateTimer -= dt;
          e.vy = Math.min(500, e.vy + 1000 * dt);
          e.y = Math.min(e.homeY, e.y + e.vy * dt);
          if (e.stateTimer <= 0) e.state = 'patrol';
        } else if (e.state === 'patrol') {
          e.stateTimer -= dt;
          if (Math.abs(dx) > 16) flipFacing(dx >= 0 ? 1 : -1);
          if (e.stateTimer <= 0) {
            e.state = 'crouch';
            e.stateTimer = 0.34;
          }
        } else if (e.state === 'crouch') {
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            e.state = 'jump';
            const jumpDir = e.x < e.patrolMinX + 20 ? 1 : e.x > e.patrolMaxX - 20 ? -1 : e.facing;
            e.facing = jumpDir;
            e.vx = jumpDir * 95;
            e.vy = -340;
          }
        } else if (e.state === 'jump') {
          e.vy = Math.min(540, e.vy + 1050 * dt);
          const nextX = e.x + e.vx * dt;
          if (!world.isSolidTile(Math.floor((nextX + Math.sign(e.vx) * 14) / TILE), Math.floor((e.y - 12) / TILE))) {
            e.x = nextX;
          }
          e.y += e.vy * dt;
          if (e.y >= e.homeY) {
            e.y = e.homeY;
            e.vy = 0;
            e.vx = 0;
            e.state = 'patrol';
            e.stateTimer = 1.05;
          }
        }
      }

      // Player vs Enemy combat
      const eBox = this.getEnemyBox(e);
      const isSpiky = e.kind === 'hedgehog' && e.state !== 'stunned';
      const isSuperChili = this.roy.chiliTimer > 0;

      if (isSuperChili && overlaps(royBox, eBox)) {
        this.defeatEnemy(e, 300, 'CHILI SMASH!');
        continue;
      }

      if (attackBox && overlaps(attackBox, eBox)) {
        if (isSpiky) {
          this.roy.vx = -this.roy.facing * 180;
          this.roy.vy = -180;
          this.roy.dashTimer = 0;
          this.roy.pounceTimer = 0;
          this.audio.playEnemyFlip();
          this.spawnText(e.x, e.y - 34, 'SPIKY! ROAR IT!', '#ffb366');
        } else if (e.kind === 'badger' && e.hp > 1 && e.state !== 'stunned') {
          e.hp--;
          e.hurtFlash = 0.35;
          e.state = 'stunned';
          e.stateTimer = 1.4;
          e.vx = this.roy.facing * 110;
          this.roy.vx = -this.roy.facing * 140;
          this.roy.vy = -190;
          this.roy.pounceTimer = 0;
          this.roy.dashTimer = 0;
          this.audio.playEnemyFlip();
          this.hitStop = 0.04;
          this.spawnText(e.x, e.y - 42, 'ARMOR CRACK!', '#ffe866');
        } else {
          this.defeatEnemy(e, e.kind === 'badger' ? 350 : 220, this.roy.pounceTimer > 0 ? 'POUNCE!' : 'DASH KO!');
          continue;
        }
      }

      if (overlaps(royBox, eBox)) {
        const isStomp = this.roy.vy > 40 && this.roy.y - this.roy.vy * dt <= eBox.y + 14;
        if (isStomp && !isSpiky) {
          this.roy.bounce(-395);
          if (e.kind === 'badger' && e.hp > 1 && e.state !== 'stunned') {
            e.hp--;
            e.hurtFlash = 0.35;
            e.state = 'stunned';
            e.stateTimer = 1.4;
            this.audio.playEnemyFlip();
            this.spawnText(e.x, e.y - 42, 'STUNNED!', '#ffe866');
          } else {
            this.defeatEnemy(e, e.kind === 'badger' ? 350 : 180, 'STOMP!');
          }
        } else if (e.state === 'stunned') {
          this.roy.bounce(-320);
          this.defeatEnemy(e, 250, 'KO!');
        } else {
          if (isSpiky) this.spawnText(e.x, e.y - 34, 'ROAR FIRST!', '#ff9966');
          this.hurtRoy(e.x);
        }
      }
    }
  }

  private defeatEnemy(e: Enemy, basePoints: number, label: string) {
    e.alive = false;
    this.comboCount++;
    this.comboTimer = 2.6;
    const pts = basePoints * Math.min(4, this.comboCount);
    this.score += pts;
    this.hitStop = 0.048;
    this.addShake(4, 0.14);
    this.input.rumble(80, 0.40, 0.25);
    this.audio.playEnemyDefeat();
    this.spawnBurst(e.x, e.y - 16, 16, '#ffe66d', 165);
    this.spawnBurst(e.x, e.y - 16, 8, '#ffffff', 120);
    this.spawnText(e.x, e.y - 32, `${label} +${pts}`, '#ffe866');
  }

  private getBossBox(b: BossState): Rect {
    return { x: b.x - 28, y: b.y - 62, w: 56, h: 62 };
  }

  private updateBoss(dt: number, world: GameWorld, b: BossState, royBox: Rect, attackBox: Rect | null) {
    if (!b.active) return;
    b.animTime += dt;
    if (b.invulnTimer > 0) b.invulnTimer = Math.max(0, b.invulnTimer - dt);
    if (b.hurtFlash > 0) b.hurtFlash = Math.max(0, b.hurtFlash - dt);

    const newPhase: 1 | 2 | 3 = b.hp <= 5 ? 3 : b.hp <= 10 ? 2 : 1;
    if (newPhase > b.phase) {
      b.phase = newPhase;
      this.spawnText(b.x, b.y - 90, `PHASE ${b.phase}!`, '#ff8066');
      this.addShake(6, 0.28);
      world.crates.push({
        id: this.nextDynamicId++,
        x: (b.phase === 2 ? 9.5 : 10.5) * TILE,
        y: 4 * TILE,
        w: TILE,
        h: TILE,
        broken: false,
        reward: b.phase === 3 ? 'chili' : 'heart',
        hitFlash: 0,
      });
      if (b.summonCount < 2) {
        b.summonCount++;
        world.enemies.push({
          id: this.nextDynamicId++,
          kind: b.phase === 2 ? 'cat' : 'hedgehog',
          x: b.x < GAME_W / 2 ? b.arenaRight - 36 : b.arenaLeft + 36,
          y: b.groundY,
          vx: -50, vy: 0, facing: b.x < GAME_W / 2 ? -1 : 1,
          patrolMinX: b.arenaLeft + 16, patrolMaxX: b.arenaRight - 16,
          homeX: b.x, homeY: b.groundY, hp: 1, alive: true,
          state: 'patrol', stateTimer: 0, animTime: 0, attackCooldown: 0.8, hurtFlash: 0,
        });
      }
    }

    for (let i = b.projectiles.length - 1; i >= 0; i--) {
      const p = b.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.spin += dt * 18;
      p.life -= dt;
      if (p.life <= 0 || p.x < b.arenaLeft - 24 || p.x > b.arenaRight + 24) {
        b.projectiles.splice(i, 1);
        continue;
      }
      const pBox: Rect = { x: p.x - p.radius, y: p.y - p.radius, w: p.radius * 2, h: p.radius * 2 };
      if (p.reflected) {
        if (overlaps(pBox, this.getBossBox(b)) && b.state !== 'defeated') {
          b.projectiles.splice(i, 1);
          this.damageBoss(b, 2, 'LID COUNTER!');
          b.state = 'stunned';
          b.stateTimer = 2.0;
          continue;
        }
      } else if (overlaps(pBox, royBox)) {
        b.projectiles.splice(i, 1);
        this.hurtRoy(p.x);
      }
    }

    for (let i = b.shockwaves.length - 1; i >= 0; i--) {
      const sw = b.shockwaves[i];
      sw.x += sw.vx * dt;
      sw.life -= dt;
      if (sw.life <= 0 || sw.x < b.arenaLeft - 10 || sw.x > b.arenaRight + 10) {
        b.shockwaves.splice(i, 1);
        continue;
      }
      const swBox: Rect = { x: sw.x - sw.w / 2, y: sw.y - sw.h, w: sw.w, h: sw.h };
      if (overlaps(swBox, royBox)) this.hurtRoy(sw.x);
    }

    if (b.state === 'defeated') {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) b.active = false;
      return;
    }

    const speedMult = b.phase === 3 ? 1.42 : b.phase === 2 ? 1.2 : 1.0;

    if (b.state === 'intro') {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) {
        b.state = 'strut';
        b.stateTimer = 1.6;
        this.spawnText(b.x, b.y - 84, 'MY MEGA-BONE!', '#ff9d66');
      }
    } else if (b.state === 'strut') {
      if (Math.abs(this.roy.x - b.x) > 18) b.facing = this.roy.x < b.x ? -1 : 1;
      b.vx = b.facing * 72 * speedMult;
      b.x = Math.max(b.arenaLeft + 24, Math.min(b.arenaRight - 24, b.x + b.vx * dt));
      b.stateTimer -= dt;
      const dist = Math.abs(this.roy.x - b.x);
      if (b.stateTimer <= 0 || dist < 105) {
        const roll = Math.random();
        if (dist < 135 || roll < 0.42) {
          b.state = 'windup';
          b.stateTimer = 0.62 / speedMult;
          b.animTime = 0;
          b.vx = 0;
        } else if (roll < 0.78) {
          b.state = 'toss';
          b.stateTimer = 0.65;
          b.animTime = 0;
          b.vx = 0;
          const count = b.phase >= 2 ? 2 : 1;
          for (let k = 0; k < count; k++) {
            b.projectiles.push({
              x: b.x + b.facing * 26,
              y: b.y - 34 - k * 24,
              vx: b.facing * (185 + k * 40) * speedMult,
              vy: 0,
              radius: 12,
              spin: k * 2,
              reflected: false,
              life: 3.2,
            });
          }
          this.audio.playPounce();
        } else {
          b.state = 'leap';
          b.vy = -440;
          b.vx = b.facing * 210 * speedMult;
          b.stateTimer = 1.6;
        }
      }
    } else if (b.state === 'windup') {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) {
        b.state = 'slam';
        b.stateTimer = 0.52;
        b.animTime = 0;
        this.audio.playBossSlam();
        this.addShake(7, 0.24);
        this.spawnBurst(b.x + b.facing * 24, b.y, 16, '#ffd27a', 170);
        const swSpeed = 195 * speedMult;
        b.shockwaves.push(
          { x: b.x - 18, y: b.groundY, vx: -swSpeed, w: 26, h: 18, life: 2.2 },
          { x: b.x + 18, y: b.groundY, vx: swSpeed, w: 26, h: 18, life: 2.2 }
        );
      }
    } else if (b.state === 'slam' || b.state === 'toss') {
      b.stateTimer -= dt;
      if (b.stateTimer <= 0) {
        b.state = 'strut';
        b.stateTimer = 1.4 / speedMult;
      }
    } else if (b.state === 'leap') {
      b.vy += 1180 * dt;
      b.x = Math.max(b.arenaLeft + 24, Math.min(b.arenaRight - 24, b.x + b.vx * dt));
      b.y += b.vy * dt;
      if (b.y >= b.groundY) {
        b.y = b.groundY;
        b.vy = 0;
        b.vx = 0;
        this.audio.playBossSlam();
        this.addShake(6, 0.2);
        this.spawnBurst(b.x, b.y, 14, '#e5d3b3', 150);
        const swSpeed = 180 * speedMult;
        b.shockwaves.push(
          { x: b.x - 16, y: b.groundY, vx: -swSpeed, w: 24, h: 16, life: 1.8 },
          { x: b.x + 16, y: b.groundY, vx: swSpeed, w: 24, h: 16, life: 1.8 }
        );
        b.state = 'strut';
        b.stateTimer = 1.15 / speedMult;
      }
    } else if (b.state === 'stunned' || b.state === 'hurt') {
      b.stateTimer -= dt;
      b.vx *= Math.pow(0.05, dt);
      b.x = Math.max(b.arenaLeft + 24, Math.min(b.arenaRight - 24, b.x + b.vx * dt));
      if (b.stateTimer <= 0) {
        b.state = 'strut';
        b.stateTimer = 1.2 / speedMult;
      }
    }

    const bBox = this.getBossBox(b);

    if (attackBox && overlaps(attackBox, bBox) && b.invulnTimer <= 0) {
      const dmg = this.roy.chiliTimer > 0 ? 3 : b.state === 'stunned' ? 2 : 1;
      this.damageBoss(b, dmg, this.roy.chiliTimer > 0 ? 'CHILI SLAM!' : b.state === 'stunned' ? 'SUPER POUNCE!' : 'DIRECT HIT!');
      this.roy.vx = -this.roy.facing * 170;
      this.roy.vy = -260;
      this.roy.pounceTimer = 0;
      this.roy.dashTimer = 0;
      return;
    }

    if (overlaps(royBox, bBox)) {
      const isStomp = this.roy.vy > 40 && this.roy.y - this.roy.vy * dt <= bBox.y + 18;
      if (isStomp && b.invulnTimer <= 0) {
        this.roy.bounce(-420);
        this.damageBoss(b, b.state === 'stunned' ? 2 : 1, 'CROWN STOMP!');
      } else if (b.state !== 'stunned' && b.state !== 'hurt') {
        this.hurtRoy(b.x);
      }
    }
  }

  private damageBoss(b: BossState, amount: number, label: string) {
    b.hp = Math.max(0, b.hp - amount);
    b.invulnTimer = 0.72;
    b.hurtFlash = 0.45;
    b.animTime = 0;
    this.score += amount * 350;
    this.hitStop = 0.065;
    this.addShake(7, 0.24);
    this.input.rumble(145, 0.55, 0.60);
    this.audio.playBossHurt();
    this.spawnBurst(b.x, b.y - 44, 22, '#ffe66d', 200);
    this.spawnText(b.x, b.y - 84, `${label} -${amount}`, '#ffe866');

    if (b.hp <= 0) {
      b.state = 'defeated';
      b.stateTimer = 1.8;
      b.projectiles = [];
      b.shockwaves = [];
      this.score += 3000;
      this.audio.playStageClear();
      this.spawnBurst(b.x, b.y - 40, 44, '#ffd95a', 240);
      this.spawnBurst(b.x, b.y - 40, 24, '#ff6666', 210);
      this.spawnText(b.x, b.y - 94, 'KING RACCOON DEFEATED!', '#ffe866');
      this.world!.collectibles.push({
        id: this.nextDynamicId++,
        kind: 'mega_bone',
        x: GAME_W / 2,
        y: b.groundY - 46,
        baseY: b.groundY - 46,
        collected: false,
        bobPhase: 0,
      });
    } else if (b.state !== 'stunned') {
      b.state = 'hurt';
      b.stateTimer = 0.55;
    }
  }

  private hurtRoy(fromX: number) {
    if (!this.roy.takeDamage(fromX)) return;
    this.comboCount = 0;
    this.hitStop = 0.055;
    this.input.rumble(195, 0.50, 0.78);
    this.addShake(6, 0.22);
    this.spawnBurst(this.roy.x, this.roy.y - 18, 12, '#ff7b7b', 150);
    if (!this.roy.alive) {
      this.audio.playDeath();
      this.spawnText(this.roy.x, this.roy.y - 40, 'OUCH!', '#ff7b7b');
    } else {
      this.audio.playHurt();
      this.spawnText(this.roy.x, this.roy.y - 36, 'YELP!', '#ff9494');
    }
  }

  private addShake(mag: number, duration: number) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        size: 2 + Math.floor(Math.random() * 3),
        color,
        life: 0.25 + Math.random() * 0.35,
        maxLife: 0.55,
        gravity: 420,
      });
    }
  }

  private spawnText(x: number, y: number, text: string, color: string) {
    this.texts.push({ x, y, vy: -38, text, color, life: 0.85, maxLife: 0.85 });
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.25, dt);
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) this.afterimages.splice(i, 1);
    }
  }

  private renderFrame() {
    const shakeX = this.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * this.shakeMag) : 0;
    const shakeY = this.shakeTimer > 0 ? Math.round((Math.random() - 0.5) * 2 * this.shakeMag) : 0;
    if (this.shakeTimer <= 0) this.shakeMag = 0;

    this.renderer.render({
      mode: this.mode,
      time: this.time,
      loadProgress: this.loadProgress,
      stageIndex: this.stageIndex,
      unlockedStage: this.unlockedStage,
      titleCursor: this.titleCursor,
      stageSelectOpen: this.stageSelectOpen,
      stageIntroTimer: this.stageIntroTimer,
      stageClearTimer: this.stageClearTimer,
      camX: this.camX,
      camY: this.camY,
      shakeX,
      shakeY,
      score: this.score,
      bones: this.bones,
      totalRunBones: this.totalRunBones,
      starsCollected: this.starsCollected,
      allStageStars: this.allStageStars,
      comboCount: this.comboCount,
      comboTimer: this.comboTimer,
      runTimeSec: this.runTimeSec,
      world: this.world,
      roy: this.roy,
      roars: this.roars,
      particles: this.particles,
      texts: this.texts,
      afterimages: this.afterimages,
      motes: this.motes,
      muted: this.audio.isMuted(),
      pauseCursor: this.pauseCursor,
      stageNames: LEVELS.map((l) => l.name),
      stageSubtitles: LEVELS.map((l) => l.subtitle),
      inputDevice: this.input.getInputDevice(),
      gamepadFamily: this.input.getGamepadInfo()?.family ?? 'xbox',
      toastText: this.toastTimer > 0 ? this.toastText : '',
      toastAlpha: this.toastTimer > 0 ? Math.min(1, this.toastTimer * 2.2) : 0,
    });

    // Optional hard-pixel showcase trailer overlays (inactive during normal play)
    if (this.trailerCaption) {
      const ctx = this.ctx;
      const boxH = this.trailerSub ? 40 : 24;
      const by = GAME_H - boxH - 12;
      drawPixelPanel(ctx, 76, by, GAME_W - 152, boxH, 'rgba(15, 10, 26, 0.88)', '#f6c445', '#5e3820');
      drawPixelText(ctx, this.trailerCaption, GAME_W / 2, by + 6, 2, '#ffe866', {
        align: 'center',
        outline: '#160d20',
      });
      if (this.trailerSub) {
        drawPixelText(ctx, this.trailerSub, GAME_W / 2, by + 25, 1, '#efe7d2', {
          align: 'center',
          outline: '#160d20',
        });
      }
    }

    if (this.trailerEndCard) {
      const ctx = this.ctx;
      if (this.assets?.titleBg) {
        ctx.drawImage(this.assets.titleBg, 0, 0, GAME_W, GAME_H);
      }
      ctx.fillStyle = 'rgba(12, 8, 22, 0.72)';
      ctx.fillRect(0, 0, GAME_W, GAME_H);
      drawPixelPanel(ctx, 76, 86, GAME_W - 152, 308, 'rgba(20, 14, 34, 0.95)', '#f6c445', '#6b3e1e');
      drawPixelText(ctx, 'ROARING ROY', GAME_W / 2, 114, 4, '#ffd95a', {
        align: 'center',
        outline: '#22101a',
        gradientTop: '#fff7ba',
      });
      drawPixelText(ctx, '640X480 HARD-PIXEL PLATFORMER', GAME_W / 2, 160, 2, '#efe7d2', {
        align: 'center',
        outline: '#160d20',
      });
      drawPixelText(ctx, '6 STAGES  |  5 BIOMES  |  7 ENEMIES  |  BOSS DUEL', GAME_W / 2, 194, 1, '#a8e6ff', {
        align: 'center',
        outline: '#160d20',
      });
      drawPixelText(ctx, 'CRAWL  *  DIG  *  ROAR  *  CHILI TURBO!', GAME_W / 2, 214, 1, '#ff9a52', {
        align: 'center',
        outline: '#160d20',
      });
      drawPixelText(ctx, 'PLAY NOW!', GAME_W / 2, 244, 3, '#ffe866', {
        align: 'center',
        outline: '#24120c',
      });
      // Animated happy victory-dancing Roy centered right inside the End Card!
      if (this.assets) {
        const vic = this.assets.dogCycles.victory;
        const meta = this.assets.dogMeta;
        if (vic && meta.cycles.victory) {
          const [cw, ch] = meta.cell;
          const [ax, ay] = meta.anchor;
          const idx = Math.floor(this.time * meta.cycles.victory.fps) % meta.cycles.victory.frames;
          ctx.drawImage(vic, idx * cw, 0, cw, ch, Math.round(GAME_W / 2 - ax), Math.round(372 - ay), cw, ch);
        }
      }
    }

    if (this.trailerFade > 0.005) {
      this.ctx.fillStyle = `rgba(10, 7, 18, ${this.trailerFade.toFixed(3)})`;
      this.ctx.fillRect(0, 0, GAME_W, GAME_H);
    }
  }
}
