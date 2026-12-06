import {
  TILE,
  type BarrelSpawner,
  type BellSwitch,
  type BoneRing,
  type BossState,
  type BreakableWall,
  type Checkpoint,
  type Collectible,
  type Crate,
  type CrumblePlatform,
  type DigMound,
  type Enemy,
  type EnemyProjectile,
  type Gate,
  type LevelBlueprint,
  type MovingPlatform,
  type Pendulum,
  type PropDef,
  type Rect,
  type RollingBarrel,
  type SeeSaw,
  type SpringPad,
  type Updraft,
  type WorldTheme,
} from './types';

export interface LedgeSpan {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class GameWorld {
  public readonly blueprint: LevelBlueprint;
  public readonly theme: WorldTheme;
  public readonly cols: number;
  public readonly rows: number;
  public readonly width: number;
  public readonly height: number;

  public solidGrid: boolean[][];
  public spikeRects: Rect[] = [];
  public ledges: LedgeSpan[] = [];
  public props: PropDef[] = [];
  public collectibles: Collectible[] = [];
  public crates: Crate[] = [];
  public breakableWalls: BreakableWall[] = [];
  public digMounds: DigMound[] = [];
  public springs: SpringPad[] = [];
  public seesaws: SeeSaw[] = [];
  public pendulums: Pendulum[] = [];
  public barrelSpawners: BarrelSpawner[] = [];
  public barrels: RollingBarrel[] = [];
  public boneRings: BoneRing[] = [];
  public bells: BellSwitch[] = [];
  public gates: Gate[] = [];
  public movingPlatforms: MovingPlatform[] = [];
  public crumblePlatforms: CrumblePlatform[] = [];
  public updrafts: Updraft[] = [];
  public checkpoints: Checkpoint[] = [];
  public enemies: Enemy[] = [];
  public enemyProjectiles: EnemyProjectile[] = [];
  public boss: BossState | null = null;

  public spawnX = 3 * TILE;
  public spawnY = 12 * TILE;
  public goalRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  public totalBones = 0;

  constructor(bp: LevelBlueprint) {
    this.blueprint = bp;
    this.theme = bp.theme;
    this.rows = bp.grid.length;
    this.cols = bp.grid[0].length;
    this.width = this.cols * TILE;
    this.height = this.rows * TILE;
    this.solidGrid = Array.from({ length: this.rows }, () => Array<boolean>(this.cols).fill(false));
    this.props = [...bp.props];

    let nextId = 1;

    for (let r = 0; r < this.rows; r++) {
      const row = bp.grid[r];
      let c = 0;
      while (c < this.cols) {
        const ch = row[c];
        const px = c * TILE;
        const py = r * TILE;

        if (ch === '#') {
          this.solidGrid[r][c] = true;
          c++;
          continue;
        }

        if (ch === '=') {
          const startC = c;
          while (c < this.cols && row[c] === '=') c++;
          this.ledges.push({ x: startC * TILE, y: py, w: (c - startC) * TILE, h: 12 });
          continue;
        }

        if (ch === '^') {
          this.spikeRects.push({ x: px + 3, y: py + 10, w: TILE - 6, h: TILE - 10 });
        } else if (ch === 'S') {
          this.spawnX = px + TILE / 2;
          this.spawnY = (r + 1) * TILE;
        } else if (ch === 'G') {
          this.goalRect = { x: px - 16, y: py - 38, w: 64, h: 70 };
        } else if (ch === 'H') {
          this.checkpoints.push({ id: nextId++, x: px + TILE / 2, y: (r + 1) * TILE, activated: false, animTimer: 0 });
        } else if (ch === 'o') {
          this.collectibles.push({
            id: nextId++,
            kind: 'bone',
            x: px + TILE / 2,
            y: py + TILE / 2,
            baseY: py + TILE / 2,
            collected: false,
            bobPhase: (c * 0.55 + r * 0.3) % (Math.PI * 2),
          });
          this.totalBones++;
        } else if (ch === '1' || ch === '2' || ch === '3') {
          this.collectibles.push({
            id: nextId++,
            kind: 'star_bone',
            x: px + TILE / 2,
            y: py + TILE / 2,
            baseY: py + TILE / 2,
            collected: false,
            bobPhase: c * 0.4,
            starIndex: Number(ch) - 1,
          });
        } else if (ch === '+') {
          this.collectibles.push({
            id: nextId++,
            kind: 'heart',
            x: px + TILE / 2,
            y: py + TILE / 2,
            baseY: py + TILE / 2,
            collected: false,
            bobPhase: c * 0.3,
          });
        } else if (ch === 'F') {
          this.collectibles.push({
            id: nextId++,
            kind: 'chili',
            x: px + TILE / 2,
            y: py + TILE / 2,
            baseY: py + TILE / 2,
            collected: false,
            bobPhase: c * 0.5,
          });
        } else if (ch === 'B' || ch === 'M') {
          this.crates.push({
            id: nextId++,
            x: px,
            y: py,
            w: TILE,
            h: TILE,
            broken: false,
            reward: ch === 'M' ? 'heart' : 'bones',
            hitFlash: 0,
          });
        } else if (ch === 'K') {
          this.breakableWalls.push({ id: nextId++, x: px, y: py, w: TILE, h: TILE, broken: false });
        } else if (ch === 'D' || ch === 'd') {
          this.digMounds.push({
            id: nextId++,
            x: px + TILE / 2,
            y: (r + 1) * TILE,
            dug: false,
            reward: ch === 'd' ? 'chili' : 'bones',
          });
        } else if (ch === 'P') {
          this.springs.push({ x: px + 4, y: py + 4, w: 24, h: 28, power: 615, kind: 'spring', bounceAnim: 0 });
        } else if (ch === 'U') {
          this.springs.push({ x: px - 6, y: py - 12, w: 44, h: 44, power: 640, kind: 'mushroom', bounceAnim: 0 });
        } else if (ch === 'A') {
          this.springs.push({ x: px - 28, y: py + 4, w: 88, h: 28, power: 650, kind: 'awning', bounceAnim: 0 });
        } else if (ch === 'C') {
          this.crumblePlatforms.push({ x: px - TILE, y: py, w: TILE * 3, h: 16, state: 'solid', timer: 0 });
        } else if (ch === 'c') {
          this.enemies.push({
            id: nextId++, kind: 'cat', x: px + TILE / 2, y: (r + 1) * TILE,
            vx: -58, vy: 0, facing: -1,
            patrolMinX: Math.max(TILE, (c - 4) * TILE), patrolMaxX: Math.min(this.width - TILE, (c + 4) * TILE),
            homeX: px + TILE / 2, homeY: (r + 1) * TILE, hp: 1, alive: true,
            state: 'patrol', stateTimer: 0, animTime: Math.random() * 2, attackCooldown: 0, hurtFlash: 0,
          });
        } else if (ch === 'h') {
          this.enemies.push({
            id: nextId++, kind: 'hedgehog', x: px + TILE / 2, y: (r + 1) * TILE,
            vx: 42, vy: 0, facing: 1,
            patrolMinX: Math.max(TILE, (c - 3) * TILE), patrolMaxX: Math.min(this.width - TILE, (c + 3) * TILE),
            homeX: px + TILE / 2, homeY: (r + 1) * TILE, hp: 1, alive: true,
            state: 'patrol', stateTimer: 0, animTime: Math.random() * 2, attackCooldown: 0, hurtFlash: 0,
          });
        } else if (ch === 'w') {
          this.enemies.push({
            id: nextId++, kind: 'crow', x: px + TILE / 2, y: py + TILE / 2,
            vx: -72, vy: 0, facing: -1,
            patrolMinX: Math.max(TILE, (c - 5) * TILE), patrolMaxX: Math.min(this.width - TILE, (c + 5) * TILE),
            homeX: px + TILE / 2, homeY: py + TILE / 2, hp: 1, alive: true,
            state: 'patrol', stateTimer: 0, animTime: Math.random() * 2, attackCooldown: 0, hurtFlash: 0,
          });
        } else if (ch === 'q') {
          this.enemies.push({
            id: nextId++, kind: 'squirrel', x: px + TILE / 2, y: (r + 1) * TILE,
            vx: 0, vy: 0, facing: -1,
            patrolMinX: px - TILE, patrolMaxX: px + TILE,
            homeX: px + TILE / 2, homeY: (r + 1) * TILE, hp: 1, alive: true,
            state: 'patrol', stateTimer: 0, animTime: Math.random() * 2, attackCooldown: 1.1, hurtFlash: 0,
          });
        } else if (ch === 'b') {
          this.enemies.push({
            id: nextId++, kind: 'badger', x: px + TILE / 2, y: (r + 1) * TILE,
            vx: -54, vy: 0, facing: -1,
            patrolMinX: Math.max(TILE, (c - 6) * TILE), patrolMaxX: Math.min(this.width - TILE, (c + 6) * TILE),
            homeX: px + TILE / 2, homeY: (r + 1) * TILE, hp: 2, alive: true,
            state: 'patrol', stateTimer: 0, animTime: Math.random() * 2, attackCooldown: 0.6, hurtFlash: 0,
          });
        } else if (ch === 'v') {
          this.enemies.push({
            id: nextId++, kind: 'wasp', x: px + TILE / 2, y: py + TILE / 2,
            vx: -60, vy: 0, facing: -1,
            patrolMinX: Math.max(TILE, (c - 4) * TILE), patrolMaxX: Math.min(this.width - TILE, (c + 4) * TILE),
            homeX: px + TILE / 2, homeY: py + TILE / 2, hp: 1, alive: true,
            state: 'patrol', stateTimer: 0, animTime: Math.random() * 3, attackCooldown: 0.8, hurtFlash: 0,
          });
        } else if (ch === 'f') {
          this.enemies.push({
            id: nextId++, kind: 'frog', x: px + TILE / 2, y: (r + 1) * TILE,
            vx: 0, vy: 0, facing: -1,
            patrolMinX: Math.max(TILE, (c - 4) * TILE), patrolMaxX: Math.min(this.width - TILE, (c + 4) * TILE),
            homeX: px + TILE / 2, homeY: (r + 1) * TILE, hp: 1, alive: true,
            state: 'patrol', stateTimer: 0.9, animTime: Math.random() * 2, attackCooldown: 0, hurtFlash: 0,
          });
        }

        c++;
      }
    }

    if (bp.bells) {
      for (const b of bp.bells) {
        this.bells.push({ id: b.id, x: b.tx * TILE + TILE / 2, y: b.ty * TILE + TILE / 2, rung: false, swingTimer: 0, targetGateId: b.targetGateId });
      }
    }
    if (bp.gates) {
      for (const g of bp.gates) {
        this.gates.push({ id: g.id, x: g.tx * TILE, y: g.ty * TILE, w: g.tw * TILE, h: g.th * TILE, kind: g.kind, open: false, progress: 0 });
      }
    }
    if (bp.movingPlatforms) {
      for (const mp of bp.movingPlatforms) {
        this.movingPlatforms.push({
          x: mp.tx1 * TILE, y: mp.ty1 * TILE, w: mp.tw * TILE, h: 16,
          startX: mp.tx1 * TILE, startY: mp.ty1 * TILE, endX: mp.tx2 * TILE, endY: mp.ty2 * TILE,
          speed: mp.speed, t: 0, vx: 0, vy: 0,
        });
      }
    }
    if (bp.updrafts) {
      for (const u of bp.updrafts) {
        this.updrafts.push({ x: u.tx * TILE, y: u.ty * TILE, w: u.tw * TILE, h: u.th * TILE, power: u.power });
      }
    }
    if (bp.seesaws) {
      for (const ss of bp.seesaws) {
        this.seesaws.push({
          id: ss.id,
          cx: ss.tx * TILE + TILE / 2,
          cy: ss.ty * TILE + 8,
          halfW: ss.halfTiles * TILE,
          angle: 0,
          angVel: 0,
        });
      }
    }
    if (bp.pendulums) {
      for (const p of bp.pendulums) {
        const px = p.tx * TILE + TILE / 2;
        const py = p.ty * TILE;
        const len = p.lengthTiles * TILE;
        this.pendulums.push({
          pivotX: px, pivotY: py, length: len,
          maxAngle: p.maxAngle, speed: p.speed, phase: p.phase ?? 0,
          bobX: px, bobY: py + len, radius: 14,
        });
      }
    }
    if (bp.barrelSpawners) {
      for (const bs of bp.barrelSpawners) {
        this.barrelSpawners.push({
          x: bs.tx * TILE + TILE / 2, y: bs.ty * TILE + TILE / 2,
          dir: bs.dir, interval: bs.interval, timer: 0.6,
        });
      }
    }
    if (bp.boneRings) {
      for (const br of bp.boneRings) {
        const rx = br.tx * TILE + TILE / 2;
        const ry = br.ty * TILE + TILE / 2;
        this.boneRings.push({
          id: br.id, x: rx, y: ry,
          triggered: false, completed: false, timer: 0, maxTime: br.maxTime,
          boneCoords: br.offsets.map(([ox, oy]) => ({ x: rx + ox * TILE, y: ry + oy * TILE })),
          collectedCount: 0,
        });
      }
    }

    if (bp.isBossStage) {
      this.boss = {
        active: true, x: 15.5 * TILE, y: 13 * TILE,
        vx: 0, vy: 0, facing: -1, hp: 14, maxHp: 14, phase: 1,
        state: 'intro', stateTimer: 1.2, animTime: 0, invulnTimer: 0, hurtFlash: 0,
        arenaLeft: 2 * TILE, arenaRight: 18 * TILE, groundY: 13 * TILE,
        projectiles: [], shockwaves: [], summonCount: 0,
      };
    }

    // Snap every ground enemy cleanly onto the first floor/ledge at or below its tile
    for (const e of this.enemies) {
      if (e.kind === 'crow' || e.kind === 'wasp') continue;
      const col = Math.floor(e.x / TILE);
      let snappedY = e.y;
      const startRow = Math.max(0, Math.floor((e.y - 2) / TILE));
      for (let r = startRow; r < this.rows; r++) {
        if (this.solidGrid[r][col]) {
          snappedY = r * TILE;
          break;
        }
        const ledgeHit = this.ledges.find((l) => e.x >= l.x + 4 && e.x <= l.x + l.w - 4 && Math.abs(l.y - r * TILE) < 4);
        if (ledgeHit) {
          snappedY = ledgeHit.y;
          break;
        }
      }
      e.y = snappedY;
      e.homeY = snappedY;
    }

    // Snap Dig Mounds onto solid ground
    for (const dm of this.digMounds) {
      const col = Math.floor(dm.x / TILE);
      const startRow = Math.max(0, Math.floor((dm.y - 2) / TILE));
      for (let r = startRow; r < this.rows; r++) {
        if (this.solidGrid[r][col]) {
          dm.y = r * TILE;
          break;
        }
      }
    }
  }

  public isSolidTile(col: number, row: number): boolean {
    if (col < 0 || col >= this.cols) return true;
    if (row < 0 || row >= this.rows) return false;
    return this.solidGrid[row][col];
  }

  public getSolidRects(box: Rect): Rect[] {
    const out: Rect[] = [];
    const c0 = Math.max(0, Math.floor(box.x / TILE) - 1);
    const c1 = Math.min(this.cols - 1, Math.floor((box.x + box.w) / TILE) + 1);
    const r0 = Math.max(0, Math.floor(box.y / TILE) - 1);
    const r1 = Math.min(this.rows - 1, Math.floor((box.y + box.h) / TILE) + 1);

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.solidGrid[r][c]) {
          out.push({ x: c * TILE, y: r * TILE, w: TILE, h: TILE });
        }
      }
    }

    for (const cr of this.crates) {
      if (!cr.broken && overlaps(box, cr)) {
        out.push({ x: cr.x, y: cr.y, w: cr.w, h: cr.h });
      }
    }

    for (const bw of this.breakableWalls) {
      if (!bw.broken && overlaps(box, bw)) {
        out.push({ x: bw.x, y: bw.y, w: bw.w, h: bw.h });
      }
    }

    for (const g of this.gates) {
      if (g.kind === 'gate' && g.progress < 0.85) {
        const curH = g.h * (1 - g.progress);
        const r = { x: g.x, y: g.y, w: g.w, h: curH };
        if (overlaps(box, r)) out.push(r);
      } else if (g.kind === 'bridge' && g.progress > 0.35) {
        const curW = g.w * g.progress;
        const r = { x: g.x, y: g.y, w: curW, h: 16 };
        if (overlaps(box, r)) out.push(r);
      }
    }

    return out;
  }

  public getOneWayPlatforms(): Array<{ x: number; y: number; w: number; h: number; vx: number; vy: number; crumble?: CrumblePlatform }> {
    const out: Array<{ x: number; y: number; w: number; h: number; vx: number; vy: number; crumble?: CrumblePlatform }> = [];
    for (const l of this.ledges) {
      out.push({ x: l.x, y: l.y, w: l.w, h: l.h, vx: 0, vy: 0 });
    }
    for (const cp of this.crumblePlatforms) {
      if (cp.state !== 'gone') {
        out.push({ x: cp.x, y: cp.y, w: cp.w, h: cp.h, vx: 0, vy: 0, crumble: cp });
      }
    }
    for (const mp of this.movingPlatforms) {
      out.push({ x: mp.x, y: mp.y, w: mp.w, h: mp.h, vx: mp.vx, vy: mp.vy });
    }
    return out;
  }

  /** Compute surface Y of a physical seesaw at world x, or null if x is outside the plank. */
  public getSeeSawSurfaceY(ss: SeeSaw, x: number): number | null {
    const dx = x - ss.cx;
    if (Math.abs(dx) > ss.halfW - 2) return null;
    return ss.cy + Math.tan(ss.angle) * dx - 6;
  }

  public hasGroundSupport(x: number, feetY: number): boolean {
    const col = Math.floor(x / TILE);
    const row = Math.floor((feetY + 4) / TILE);
    if (this.isSolidTile(col, row)) return true;
    for (const l of this.ledges) {
      if (x >= l.x + 6 && x <= l.x + l.w - 6 && Math.abs(feetY - l.y) <= 8) return true;
    }
    return false;
  }
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
