export const GAME_W = 640;
export const GAME_H = 480;
export const TILE = 32;

export type GameMode =
  | 'loading'
  | 'title'
  | 'stage_intro'
  | 'playing'
  | 'paused'
  | 'stage_clear'
  | 'game_over'
  | 'victory';

export type WorldTheme = 1 | 2 | 3 | 4 | 5;

export interface DogCycleMeta {
  frames: number;
  fps: number;
  mode: string;
}

export interface DogMeta {
  name: string;
  cell: [number, number];
  anchor: [number, number];
  height: number;
  cycles: Record<string, DogCycleMeta>;
  poses: Record<string, [number, number]>;
  pose_atlas: {
    file: string;
    frames: Record<string, [number, number, number, number]>;
  };
}

export interface VideoSpriteMeta {
  name: string;
  cell: [number, number];
  anchor: [number, number];
  height: number;
  cycles: Record<string, { frames: number; fps: number; mode: string }>;
}

export interface StaticSpriteMeta {
  name: string;
  cell: [number, number];
  anchor: [number, number];
  frames: string[];
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type PropKind =
  | 'doghouse'
  | 'hydrant'
  | 'birdhouse'
  | 'lantern'
  | 'stump'
  | 'mushroom'
  | 'chimney'
  | 'weathervane'
  | 'throne'
  | 'crystal'
  | 'minepost'
  | 'burrowarch'
  | 'clock'
  | 'breadcart'
  | 'well';

export interface PropDef {
  kind: PropKind;
  x: number;
  y: number;
  flip?: boolean;
  layer?: 'back' | 'front';
}

export interface Collectible {
  id: number;
  kind: 'bone' | 'star_bone' | 'heart' | 'mega_bone' | 'chili' | 'ring_bone';
  x: number;
  y: number;
  baseY: number;
  collected: boolean;
  bobPhase: number;
  starIndex?: number;
  ringId?: string;
}

export interface Crate {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  broken: boolean;
  reward: 'bones' | 'heart' | 'chili';
  hitFlash: number;
}

export interface BreakableWall {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  broken: boolean;
}

export interface DigMound {
  id: number;
  x: number; // bottom-center x
  y: number; // bottom y
  dug: boolean;
  reward: 'bones' | 'heart' | 'chili' | 'star';
  starIndex?: number;
}

export interface SpringPad {
  x: number;
  y: number;
  w: number;
  h: number;
  power: number;
  kind: 'spring' | 'mushroom' | 'awning';
  bounceAnim: number;
}

export interface SeeSaw {
  id: string;
  cx: number;
  cy: number;
  halfW: number;
  angle: number; // radians, clamped [-0.32, +0.32]
  angVel: number;
}

export interface Pendulum {
  pivotX: number;
  pivotY: number;
  length: number;
  maxAngle: number;
  speed: number;
  phase: number;
  bobX: number;
  bobY: number;
  radius: number;
}

export interface BarrelSpawner {
  x: number;
  y: number;
  dir: 1 | -1;
  interval: number;
  timer: number;
}

export interface RollingBarrel {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rot: number;
  alive: boolean;
  life: number;
}

export interface BoneRing {
  id: string;
  x: number;
  y: number;
  triggered: boolean;
  completed: boolean;
  timer: number;
  maxTime: number;
  boneCoords: Array<{ x: number; y: number }>;
  collectedCount: number;
}

export interface BellSwitch {
  id: string;
  x: number;
  y: number;
  rung: boolean;
  swingTimer: number;
  targetGateId: string;
}

export interface Gate {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'gate' | 'bridge';
  open: boolean;
  progress: number;
}

export interface MovingPlatform {
  x: number;
  y: number;
  w: number;
  h: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  speed: number;
  t: number;
  vx: number;
  vy: number;
}

export interface CrumblePlatform {
  x: number;
  y: number;
  w: number;
  h: number;
  state: 'solid' | 'shaking' | 'gone';
  timer: number;
}

export interface Updraft {
  x: number;
  y: number;
  w: number;
  h: number;
  power: number;
}

export interface Checkpoint {
  id: number;
  x: number;
  y: number;
  activated: boolean;
  animTimer: number;
}

export type EnemyKind = 'cat' | 'hedgehog' | 'crow' | 'squirrel' | 'badger' | 'wasp' | 'frog';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  patrolMinX: number;
  patrolMaxX: number;
  homeX: number;
  homeY: number;
  hp: number;
  alive: boolean;
  state: 'patrol' | 'attack' | 'charge' | 'curled' | 'stunned' | 'dive' | 'return' | 'crouch' | 'jump' | 'hurt' | 'dead';
  stateTimer: number;
  animTime: number;
  attackCooldown: number;
  hurtFlash: number;
  turnCooldown?: number;
}

export interface EnemyProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  rot: number;
  reflected: boolean;
  life: number;
}

export interface RoarWave {
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  life: number;
  maxLife: number;
  radius: number;
  superCharged: boolean;
}

export interface BossProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  spin: number;
  reflected: boolean;
  life: number;
}

export interface BossShockwave {
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  life: number;
}

export interface BossState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  state: 'intro' | 'strut' | 'windup' | 'slam' | 'toss' | 'leap' | 'stunned' | 'hurt' | 'defeated';
  stateTimer: number;
  animTime: number;
  invulnTimer: number;
  hurtFlash: number;
  arenaLeft: number;
  arenaRight: number;
  groundY: number;
  projectiles: BossProjectile[];
  shockwaves: BossShockwave[];
  summonCount: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface Afterimage {
  x: number;
  y: number;
  facing: 1 | -1;
  pose: 'dash' | 'pounce' | 'spin' | 'chili';
  life: number;
  maxLife: number;
}

export interface AmbientMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  phase: number;
}

export interface LevelBlueprint {
  index: number;
  name: string;
  subtitle: string;
  theme: WorldTheme;
  isBossStage: boolean;
  /** ASCII tiles:
   * '#' solid terrain | '=' one-way ledge | '^' briar spikes
   * 'S' Roy spawn | 'G' Goal | 'H' Fire Hydrant checkpoint
   * 'o' Ivory Bone | '1','2','3' Star Bones | '+' Heart Steak | 'F' Hot-Chili Turbo Treat
   * 'B' Treat Crate (bones) | 'M' Treat Crate (heart) | 'K' Cracked Breakable Brick Wall
   * 'D' Dig Mound (bones) | 'd' Dig Mound (chili/heart)
   * 'P' Spring Pad | 'U' Bouncy Mushroom | 'A' Bouncy Striped Awning (3-tile wide)
   * 'C' Crumble Platform (3-tile wide)
   * Enemies: 'c' Alley Cat | 'h' Hedgehog | 'w' Crow | 'q' Acorn Squirrel | 'b' Burly Badger | 'v' Buzzing Wasp | 'f' Garden Frog
   */
  grid: string[];
  props: PropDef[];
  bells?: Array<{ id: string; tx: number; ty: number; targetGateId: string }>;
  gates?: Array<{ id: string; tx: number; ty: number; tw: number; th: number; kind: 'gate' | 'bridge' }>;
  movingPlatforms?: Array<{ tx1: number; ty1: number; tx2: number; ty2: number; tw: number; speed: number }>;
  updrafts?: Array<{ tx: number; ty: number; tw: number; th: number; power: number }>;
  seesaws?: Array<{ id: string; tx: number; ty: number; halfTiles: number }>;
  pendulums?: Array<{ tx: number; ty: number; lengthTiles: number; maxAngle: number; speed: number; phase?: number }>;
  barrelSpawners?: Array<{ tx: number; ty: number; dir: 1 | -1; interval: number }>;
  boneRings?: Array<{ id: string; tx: number; ty: number; maxTime: number; offsets: Array<[number, number]> }>;
}
