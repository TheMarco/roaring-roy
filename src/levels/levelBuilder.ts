import { TILE, type LevelBlueprint, type WorldTheme } from '../game/types';

type PropPlacement = LevelBlueprint['props'][number];
type BellBlueprint = NonNullable<LevelBlueprint['bells']>[number];
type GateBlueprint = NonNullable<LevelBlueprint['gates']>[number];
type MovingPlatformBlueprint = NonNullable<LevelBlueprint['movingPlatforms']>[number];
type UpdraftBlueprint = NonNullable<LevelBlueprint['updrafts']>[number];
type SeeSawBlueprint = NonNullable<LevelBlueprint['seesaws']>[number];
type PendulumBlueprint = NonNullable<LevelBlueprint['pendulums']>[number];
type BarrelSpawnerBlueprint = NonNullable<LevelBlueprint['barrelSpawners']>[number];
type BoneRingBlueprint = NonNullable<LevelBlueprint['boneRings']>[number];

/**
 * High-precision tile grid & gizmo composer for crafting huge, multi-act
 * 240–280 tile platformer stages with zero column-counting typos.
 */
export class LevelComposer {
  public readonly cols: number;
  public readonly rows: number;
  private grid: string[][];
  private props: PropPlacement[] = [];
  private bells: BellBlueprint[] = [];
  private gates: GateBlueprint[] = [];
  private movingPlatforms: MovingPlatformBlueprint[] = [];
  private updrafts: UpdraftBlueprint[] = [];
  private seesaws: SeeSawBlueprint[] = [];
  private pendulums: PendulumBlueprint[] = [];
  private barrelSpawners: BarrelSpawnerBlueprint[] = [];
  private boneRings: BoneRingBlueprint[] = [];

  constructor(cols: number, rows: number, public readonly groundRow: number) {
    this.cols = cols;
    this.rows = rows;
    this.grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => '.'));

    // Side boundaries
    for (let r = 0; r < rows; r++) {
      this.grid[r][0] = '#';
      this.grid[r][cols - 1] = '#';
    }
    // Default continuous solid floor from groundRow to bottom
    this.fillRect(0, groundRow, cols, rows - groundRow, '#');
  }

  public set(x: number, y: number, ch: string) {
    if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return;
    this.grid[y][x] = ch;
  }

  public get(x: number, y: number): string {
    if (x < 0 || x >= this.cols || y < 0 || y >= this.rows) return '#';
    return this.grid[y][x];
  }

  public fillRect(x: number, y: number, w: number, h: number, ch: string) {
    for (let r = y; r < y + h; r++) {
      for (let c = x; c < x + w; c++) {
        this.set(c, r, ch);
      }
    }
  }

  /** Solid cave ceiling along row 0 (and optional stalactite thickness). */
  public ceiling(thickness = 1) {
    this.fillRect(0, 0, this.cols, thickness, '#');
  }

  /** Carve a bottomless pit through the ground from x1..x2 (inclusive). */
  public pit(x1: number, x2: number) {
    this.fillRect(x1, this.groundRow, x2 - x1 + 1, this.rows - this.groundRow, '.');
  }

  /** Place briar spikes along the floor surface (or a raised surface y). */
  public briars(x1: number, x2: number, y = this.groundRow) {
    for (let x = x1; x <= x2; x++) {
      this.set(x, y, '^');
      if (y + 1 < this.rows) this.set(x, y + 1, '#');
    }
  }

  /** Raised solid plateau extending down to groundRow. */
  public plateau(x: number, topY: number, w: number, bottomY = this.groundRow) {
    this.fillRect(x, topY, w, Math.max(1, bottomY - topY), '#');
  }

  /** One-way ledge (`=`) with optional row of bones above it. */
  public ledge(x: number, y: number, w: number, bones = false) {
    for (let c = x; c < x + w; c++) {
      this.set(c, y, '=');
      if (bones && c > x && c < x + w - 1) {
        this.set(c, y - 1, 'o');
      }
    }
  }

  /** Crumbling platform strip (`C`). */
  public crumble(x: number, y: number, count = 1, spacing = 4) {
    for (let i = 0; i < count; i++) {
      const cx = x + i * spacing;
      this.set(cx, y, 'C');
      this.set(cx, y - 1, 'o');
    }
  }

  /** Row of bones (`o`) from x1..x2 at row y. */
  public bonesRow(x1: number, x2: number, y: number, step = 1) {
    for (let x = x1; x <= x2; x += step) {
      if (this.get(x, y) === '.') this.set(x, y, 'o');
    }
  }

  /** Parabolic bone jump arc between x1 and x2 peaking `peakLift` tiles above baseY. */
  public bonesArc(x1: number, x2: number, baseY: number, peakLift = 2, count = 5) {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const x = Math.round(x1 + (x2 - x1) * t);
      const y = Math.round(baseY - Math.sin(t * Math.PI) * peakLift);
      if (this.get(x, y) === '.') this.set(x, y, 'o');
    }
  }

  /**
   * 1-tile high dachshund belly-crawl tunnel!
   * Floor at floorY, open tunnel at floorY - 1, solid ceiling block from (floorY - 1 - roofH) to (floorY - 2).
   * Optionally puts bones inside and/or cracked brick barricades (`K`) at specific offsets!
   */
  public crawlTunnel(
    x: number,
    w: number,
    opts?: {
      floorY?: number;
      roofH?: number;
      bones?: boolean;
      brickOffsets?: number[];
      starInside?: '1' | '2' | '3';
      chiliInside?: boolean;
    }
  ) {
    const floorY = opts?.floorY ?? this.groundRow;
    const roofH = opts?.roofH ?? 3;
    const tunnelY = floorY - 1;
    // Solid floor & ceiling
    this.fillRect(x, floorY, w, this.rows - floorY, '#');
    this.fillRect(x, tunnelY - roofH, w, roofH, '#');
    // Clear 1-tile crawl path
    for (let c = x; c < x + w; c++) {
      this.set(c, tunnelY, '.');
    }
    if (opts?.bones !== false) {
      for (let c = x + 1; c < x + w - 1; c += 2) {
        this.set(c, tunnelY, 'o');
      }
    }
    if (opts?.brickOffsets) {
      for (const off of opts.brickOffsets) {
        this.set(x + off, tunnelY, 'K');
      }
    }
    if (opts?.starInside) {
      this.set(x + Math.floor(w / 2), tunnelY, opts.starInside);
    } else if (opts?.chiliInside) {
      this.set(x + Math.floor(w / 2), tunnelY, 'F');
    }
  }

  /**
   * Vertical twin-wall chimney/well shaft for wall-jumping!
   * Opens bottom entry on left or right and top exit at topY.
   */
  public wallJumpShaft(
    x: number,
    topY: number,
    bottomY: number,
    innerGap = 5,
    opts?: {
      leftOpenBottom?: number;
      rightOpenBottom?: number;
      bones?: boolean;
      starAtTop?: '1' | '2' | '3';
    }
  ) {
    const lx = x;
    const rx = x + innerGap + 1;
    const lOpen = opts?.leftOpenBottom ?? 3;
    const rOpen = opts?.rightOpenBottom ?? 3;
    for (let r = topY; r < bottomY - lOpen; r++) this.set(lx, r, '#');
    for (let r = topY; r < bottomY - rOpen; r++) this.set(rx, r, '#');
    // Clear interior
    this.fillRect(lx + 1, topY, innerGap, bottomY - topY, '.');
    if (opts?.bones !== false) {
      const mid = lx + Math.floor((innerGap + 1) / 2);
      for (let r = bottomY - 2; r >= topY + 1; r -= 2) {
        this.set(mid, r, 'o');
      }
    }
    if (opts?.starAtTop) {
      const mid = lx + Math.floor((innerGap + 1) / 2);
      this.ledge(lx + 1, topY - 1, innerGap, false);
      this.set(mid, topY - 2, opts.starAtTop);
    }
  }

  /**
   * Sealed Bell-Switch Gate wall: solid pillar from row 0 down to gateTopY - 1,
   * retractable Gate filling gateTopY .. floorY - 1, and Bell placed nearby!
   */
  public bellGate(
    idPrefix: string,
    wallX: number,
    bellX: number,
    bellY: number,
    gateH = 4,
    floorY = this.groundRow
  ) {
    const gateTopY = floorY - gateH;
    for (let r = 0; r < gateTopY; r++) this.set(wallX, r, '#');
    for (let r = gateTopY; r < floorY; r++) this.set(wallX, r, '.');
    this.bells.push({ id: `${idPrefix}_bell`, tx: bellX, ty: bellY, targetGateId: `${idPrefix}_gate` });
    this.gates.push({ id: `${idPrefix}_gate`, tx: wallX, ty: gateTopY, tw: 1, th: gateH, kind: 'gate' });
  }

  /**
   * Bell-Switch Drawbridge over a briar/pit chasm!
   */
  public bellBridge(
    idPrefix: string,
    bridgeX: number,
    bridgeW: number,
    bridgeY: number,
    bellX: number,
    bellY: number
  ) {
    this.bells.push({ id: `${idPrefix}_bell`, tx: bellX, ty: bellY, targetGateId: `${idPrefix}_bridge` });
    this.gates.push({ id: `${idPrefix}_bridge`, tx: bridgeX, ty: bridgeY, tw: bridgeW, th: 1, kind: 'bridge' });
  }

  public addProp(kind: PropPlacement['kind'], tx: number, floorY = this.groundRow, layer: 'back' | 'front' = 'back') {
    this.props.push({ kind, x: tx * TILE, y: floorY * TILE, layer });
  }

  public addMovingPlatform(mp: MovingPlatformBlueprint) {
    this.movingPlatforms.push(mp);
  }

  public addUpdraft(u: UpdraftBlueprint) {
    this.updrafts.push(u);
  }

  public addSeeSaw(ss: SeeSawBlueprint) {
    this.seesaws.push(ss);
  }

  public addPendulum(p: PendulumBlueprint) {
    this.pendulums.push(p);
  }

  public addBarrelSpawner(bs: BarrelSpawnerBlueprint) {
    this.barrelSpawners.push(bs);
  }

  public addBoneRing(br: BoneRingBlueprint) {
    this.boneRings.push(br);
  }

  public build(meta: {
    index: number;
    name: string;
    subtitle: string;
    theme: WorldTheme;
    isBossStage: boolean;
  }): LevelBlueprint {
    return {
      ...meta,
      grid: this.grid.map((row) => row.join('')),
      props: this.props,
      bells: this.bells.length ? this.bells : undefined,
      gates: this.gates.length ? this.gates : undefined,
      movingPlatforms: this.movingPlatforms.length ? this.movingPlatforms : undefined,
      updrafts: this.updrafts.length ? this.updrafts : undefined,
      seesaws: this.seesaws.length ? this.seesaws : undefined,
      pendulums: this.pendulums.length ? this.pendulums : undefined,
      barrelSpawners: this.barrelSpawners.length ? this.barrelSpawners : undefined,
      boneRings: this.boneRings.length ? this.boneRings : undefined,
    };
  }
}
