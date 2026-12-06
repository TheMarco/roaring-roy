import type { DogMeta, StaticSpriteMeta, VideoSpriteMeta, WorldTheme } from './types';

export interface GameAssets {
  dogMeta: DogMeta;
  dogCycles: Record<string, HTMLImageElement>;
  dogPosesAtlas: HTMLImageElement;
  catMeta: VideoSpriteMeta;
  catCycles: Record<string, HTMLImageElement>;
  bossMeta: VideoSpriteMeta;
  bossCycles: Record<string, HTMLImageElement>;
  squirrelMeta: VideoSpriteMeta;
  squirrelCycles: Record<string, HTMLImageElement>;
  badgerMeta: VideoSpriteMeta;
  badgerCycles: Record<string, HTMLImageElement>;
  hedgehogMeta: StaticSpriteMeta;
  hedgehogStrip: HTMLImageElement;
  crowMeta: StaticSpriteMeta;
  crowStrip: HTMLImageElement;
  waspMeta: StaticSpriteMeta;
  waspStrip: HTMLImageElement;
  frogMeta: StaticSpriteMeta;
  frogStrip: HTMLImageElement;
  titleBg: HTMLImageElement;
  env: Record<WorldTheme, {
    bg: HTMLImageElement;
    mid: HTMLImageElement;
    tex: HTMLImageElement;
    ledge: HTMLImageElement;
  }>;
  props: Record<string, HTMLImageElement>;
  items: Record<string, HTMLImageElement>;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

async function loadJson<T>(src: string): Promise<T> {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Failed to load JSON: ${src}`);
  return (await res.json()) as T;
}

export async function loadAllAssets(onProgress?: (p: number) => void): Promise<GameAssets> {
  const dogCycleNames = [
    'idle', 'walk', 'run', 'crouch', 'crawl', 'crouch_bark',
    'bark', 'pounce', 'dig', 'victory', 'hurt', 'death', 'spin',
  ];
  const propNames = [
    'doghouse', 'hydrant', 'birdhouse',
    'lantern', 'stump', 'mushroom',
    'chimney', 'weathervane', 'throne',
    'crystal', 'minepost', 'burrowarch',
    'clock', 'breadcart', 'well',
  ];
  const itemNames = [
    'bone', 'star_bone', 'heart_steak', 'bell_switch',
    'crate', 'spring_pad', 'briar_spikes', 'mega_bone',
    'dig_mound', 'chili', 'spiky_ball', 'cracked_brick',
    'awning', 'barrel', 'bone_ring', 'acorn',
  ];

  const totalItems =
    9 + // json metas
    dogCycleNames.length +
    1 + // dog poses atlas
    2 + // cat
    3 + // boss
    1 + // squirrel
    2 + // badger
    4 + // hedgehog, crow, wasp, frog
    1 + // titleBg
    20 + // 5 worlds * 4 layers
    propNames.length +
    itemNames.length;

  let loaded = 0;
  const tick = <T,>(p: Promise<T>): Promise<T> =>
    p.then((v) => {
      loaded++;
      onProgress?.(loaded / totalItems);
      return v;
    });

  const [
    dogMeta, catMeta, bossMeta, squirrelMeta, badgerMeta,
    hedgehogMeta, crowMeta, waspMeta, frogMeta,
  ] = await Promise.all([
    tick(loadJson<DogMeta>('./assets/sprites/dog_meta.json')),
    tick(loadJson<VideoSpriteMeta>('./assets/sprites/cat_meta.json')),
    tick(loadJson<VideoSpriteMeta>('./assets/sprites/boss_meta.json')),
    tick(loadJson<VideoSpriteMeta>('./assets/sprites/squirrel_meta.json')),
    tick(loadJson<VideoSpriteMeta>('./assets/sprites/badger_meta.json')),
    tick(loadJson<StaticSpriteMeta>('./assets/sprites/hedgehog_meta.json')),
    tick(loadJson<StaticSpriteMeta>('./assets/sprites/crow_meta.json')),
    tick(loadJson<StaticSpriteMeta>('./assets/sprites/wasp_meta.json')),
    tick(loadJson<StaticSpriteMeta>('./assets/sprites/frog_meta.json')),
  ]);

  const dogCycleEntries = await Promise.all(
    dogCycleNames.map(async (c) => [c, await tick(loadImage(`./assets/sprites/dog_${c}.png`))] as const)
  );
  const dogCycles = Object.fromEntries(dogCycleEntries);

  const [
    dogPosesAtlas,
    catWalk,
    catAttack,
    bossWalk,
    bossAttack,
    bossHurt,
    squirrelThrow,
    badgerWalk,
    badgerCharge,
    hedgehogStrip,
    crowStrip,
    waspStrip,
    frogStrip,
    titleBg,
  ] = await Promise.all([
    tick(loadImage('./assets/sprites/dog_poses_atlas.png')),
    tick(loadImage('./assets/sprites/cat_walk.png')),
    tick(loadImage('./assets/sprites/cat_attack.png')),
    tick(loadImage('./assets/sprites/boss_walk.png')),
    tick(loadImage('./assets/sprites/boss_attack.png')),
    tick(loadImage('./assets/sprites/boss_hurt.png')),
    tick(loadImage('./assets/sprites/squirrel_throw.png')),
    tick(loadImage('./assets/sprites/badger_walk.png')),
    tick(loadImage('./assets/sprites/badger_charge.png')),
    tick(loadImage('./assets/sprites/hedgehog.png')),
    tick(loadImage('./assets/sprites/crow.png')),
    tick(loadImage('./assets/sprites/wasp.png')),
    tick(loadImage('./assets/sprites/frog.png')),
    tick(loadImage('./assets/env/title_bg.png')),
  ]);

  const loadWorld = async (n: WorldTheme) => {
    const [bg, mid, tex, ledge] = await Promise.all([
      tick(loadImage(`./assets/env/bg${n}.png`)),
      tick(loadImage(`./assets/env/mid${n}.png`)),
      tick(loadImage(`./assets/env/tex${n}.png`)),
      tick(loadImage(`./assets/env/ledge${n}.png`)),
    ]);
    return { bg, mid, tex, ledge };
  };

  const [w1, w2, w3, w4, w5] = await Promise.all([
    loadWorld(1), loadWorld(2), loadWorld(3), loadWorld(4), loadWorld(5),
  ]);

  const propEntries = await Promise.all(
    propNames.map(async (name) => [name, await tick(loadImage(`./assets/env/prop_${name}.png`))] as const)
  );
  const itemEntries = await Promise.all(
    itemNames.map(async (name) => [name, await tick(loadImage(`./assets/items/${name}.png`))] as const)
  );

  return {
    dogMeta,
    dogCycles,
    dogPosesAtlas,
    catMeta,
    catCycles: { walk: catWalk, attack: catAttack },
    bossMeta,
    bossCycles: { walk: bossWalk, attack: bossAttack, hurt: bossHurt },
    squirrelMeta,
    squirrelCycles: { throw: squirrelThrow },
    badgerMeta,
    badgerCycles: { walk: badgerWalk, charge: badgerCharge },
    hedgehogMeta,
    hedgehogStrip,
    crowMeta,
    crowStrip,
    waspMeta,
    waspStrip,
    frogMeta,
    frogStrip,
    titleBg,
    env: { 1: w1, 2: w2, 3: w3, 4: w4, 5: w5 },
    props: Object.fromEntries(propEntries),
    items: Object.fromEntries(itemEntries),
  };
}
