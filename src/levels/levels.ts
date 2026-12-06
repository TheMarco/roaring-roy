import { TILE, type LevelBlueprint } from '../game/types';
import { LevelComposer } from './levelBuilder';

function normalizeGrid(rows: string[]): string[] {
  const width = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(width, '.'));
}

/**
 * STAGE 1: SUNNY BACKYARD (World 1 — 245x18 — ~2.5x longer, 5 full acts!)
 * Act 1 (0–48): Garden Warm-Up, Dig Mound, Belly-Crawl Tunnel & Star Bone 1
 * Act 2 (48–102): Cracked Brick Vault, Bell-Gate Tower, See-Saw Briar Ditch & Checkpoint 1
 * Act 3 (102–166): High Canopy Bone-Ring Skyway vs. Deep Burrow Split Route + Wall-Jump Well + Star Bone 2 + Checkpoint 2
 * Act 4 (166–226): Rolling Barrel Orchard, Crumbling Briars, Hot-Chili Rampage & Star Bone 3
 * Act 5 (226–245): Victory Meadow Sprint to the Goal Doghouse!
 */
function buildStage1(): LevelBlueprint {
  const L = new LevelComposer(245, 18, 15);
  const G = 15; // ground surface row (entities stand on G - 1 = 14)

  // --- ACT 1: GARDEN WARM-UP (cols 0..48) ---
  L.set(3, G - 1, 'S');
  L.addProp('doghouse', 3.5, G);
  L.set(8, G - 1, 'D'); // First Dig Mound!
  L.ledge(7, G - 3, 5, true);
  L.set(13, G - 1, 'B'); // Treat crate
  L.addProp('birdhouse', 14, G);
  L.ledge(12, G - 5, 4, true);

  // First Belly-Crawl Tunnel under grassy hill (cols 18..25) + Star Bone 1 perched above!
  L.crawlTunnel(18, 8, { roofH: 3, bones: true });
  L.ledge(17, G - 6, 9, false);
  L.bonesRow(19, 24, G - 7, 1);
  L.set(22, G - 8, '1'); // STAR BONE 1 above hill!

  // Alley Cat + Acorn Squirrel perch + Creek Pit
  L.set(29, G - 1, 'c');
  L.ledge(31, G - 4, 6, true);
  L.set(33, G - 5, 'q'); // Acorn Squirrel on ledge!
  L.set(36, G - 1, 'P'); // Spring pad to upper bonus bones
  L.ledge(37, G - 8, 6, true);
  L.pit(40, 43);
  L.bonesArc(39, 44, G - 2, 3, 5);

  // --- ACT 2: BRIAR PATCH & BELL-GATE FORTRESS (cols 48..102) ---
  L.addProp('birdhouse', 47, G);
  L.set(50, G - 1, 'f'); // Garden Frog!
  L.ledge(49, G - 3, 5, true);

  // Cracked Brick Vault (smash K with Roar/Pounce for hidden Heart Steak & Dig Mound!)
  L.crawlTunnel(56, 7, { roofH: 3, bones: false, brickOffsets: [0] });
  L.set(59, G - 1, 'M'); // Heart Steak inside vault!
  L.set(61, G - 1, 'o');
  L.ledge(57, G - 6, 6, true);

  // Bell-Switch Gate Tower (wall at col 74, bell at col 69, y=10)
  L.set(65, G - 1, 'h'); // Spiky Hedgehog
  L.ledge(64, G - 3, 4, false);
  L.set(66, G - 4, 'B');
  L.ledge(67, G - 6, 5, true);
  L.set(70, G - 7, 'q'); // Squirrel guarding bell!
  L.bellGate('s1_gate1', 74, 70, G - 4, 4, G);

  // See-Saw Crossing over Briar Ditch!
  L.briars(79, 86, G);
  L.addSeeSaw({ id: 's1_ss1', tx: 82.5, ty: G - 2, halfTiles: 2.6 });
  L.bonesArc(79, 86, G - 4, 2, 5);
  L.ledge(80, G - 7, 6, true);

  // Checkpoint 1 Sanctuary (cols 90..102)
  L.set(92, G - 1, 'H');
  L.addProp('birdhouse', 95, G);
  L.set(96, G - 1, 'D'); // Dig Mound!
  L.set(99, G - 1, 'B');

  // --- ACT 3: CANOPY SKYWAY vs. DEEP BURROW SPLIT ROUTE (cols 102..166) ---
  // Spring launch to High Canopy Route!
  L.set(103, G - 1, 'P');
  L.ledge(105, G - 6, 6, true);
  L.ledge(113, G - 8, 7, true);
  L.set(116, G - 9, 'q');
  L.ledge(123, G - 9, 6, true);
  L.set(126, G - 12, 'w'); // Swooping Crow!
  L.ledge(132, G - 8, 6, true);
  L.set(136, G - 11, 'v'); // Buzzing Wasp!
  L.ledge(140, G - 10, 6, false);
  L.set(143, G - 11, '2'); // STAR BONE 2 high in the orchard canopy!

  // Timed Golden Bone Ring on upper route!
  L.addBoneRing({
    id: 's1_ring1',
    tx: 111,
    ty: G - 7,
    maxTime: 7.5,
    offsets: [
      [2, -1], [4, -2], [6, -2], [8, -2], [10, -2], [12, -3], [14, -3], [16, -2],
    ],
  });

  // Lower Deep Dachshund Burrow Route (cols 108..134)
  L.crawlTunnel(109, 10, { roofH: 3, bones: true, brickOffsets: [8] }); // Crouch-Roar exit!
  L.set(122, G - 1, 'h');
  L.set(126, G - 1, 'd'); // Hot-Chili Dig Mound hidden down low!
  L.crawlTunnel(129, 8, { roofH: 3, bones: true, brickOffsets: [0, 7] });
  L.set(141, G - 1, 'c');
  L.set(145, G - 1, 'f');

  // Wall-Jump Well Shaft (cols 150..157) with bonus loot + reunite!
  L.wallJumpShaft(150, 5, G, 5, { leftOpenBottom: 3, rightOpenBottom: 3, bones: true });
  L.ledge(150, 4, 7, true);
  L.set(153, 3, 'M'); // Heart Steak at well summit!

  // Checkpoint 2 (col 162)
  L.set(162, G - 1, 'H');
  L.addProp('birdhouse', 165, G);
  L.set(166, G - 1, 'D');

  // --- ACT 4: BARREL ORCHARD & HOT-CHILI RAMPAGE (cols 168..226) ---
  L.set(171, G - 1, 'c');
  L.ledge(171, G - 4, 5, true);

  // Crumbling ledges over briars (cols 176..187)
  L.briars(176, 187, G);
  L.crumble(178, G - 2, 3, 4);
  L.set(182, G - 7, 'v'); // Wasp overhead!

  // Stepped Orchard Hill with Rolling Oak Barrels!
  L.plateau(190, G - 1, 14, G);
  L.plateau(195, G - 2, 9, G - 1);
  L.set(192, G - 2, 'f');
  L.ledge(192, G - 5, 6, true);
  L.set(199, G - 3, 'q');
  L.addBarrelSpawner({ tx: 202, ty: G - 3, dir: -1, interval: 3.4 });

  // Hot-Chili Turbo Treat (col 206) -> Smashable Brick & Badger Blitz!
  L.set(206, G - 1, 'F'); // HOT CHILI!
  L.set(209, G - 1, 'K');
  L.set(212, G - 1, 'h');
  L.set(215, G - 1, 'K');
  L.set(217, G - 1, 'b'); // First Burly Badger cameo!
  L.set(220, G - 1, 'K');
  L.bonesRow(208, 221, G - 2, 1);

  // High Star Bone 3 via Spring Pad!
  L.set(222, G - 1, 'P');
  L.ledge(224, G - 7, 5, true);
  L.ledge(226, G - 11, 5, false);
  L.set(228, G - 12, '3'); // STAR BONE 3!

  // --- ACT 5: VICTORY MEADOW SPRINT (cols 228..245) ---
  L.set(231, G - 1, 'D');
  L.bonesArc(232, 237, G - 2, 2, 5);
  L.set(239, G - 1, 'G');
  L.addProp('doghouse', 240.5, G);

  return L.build({
    index: 0,
    name: 'SUNNY BACKYARD',
    subtitle: 'WORLD 1-1  BONE HUNT',
    theme: 1,
    isBossStage: false,
  });
}

/**
 * STAGE 2: MAPLE HOLLOW (World 2 — 255x18 — Autumn Gauntlet!)
 * Act 1 (0–54): Mushroom Glade, See-Saw Briars & Star Bone 1
 * Act 2 (54–112): Pendulum Ravine, Moving Platforms, Badger Woods & Checkpoint 1
 * Act 3 (112–176): Bone-Ring Canopy, Hollow Tree Wall-Jump (Star Bone 2), Root Crawl & Checkpoint 2
 * Act 4 (176–238): Drawbridge Canyon, Bone Ring 2, Rolling Barrels & Star Bone 3
 * Act 5 (238–255): Autumn Lantern Shrine Goal!
 */
function buildStage2(): LevelBlueprint {
  const L = new LevelComposer(255, 18, 15);
  const G = 15;

  // --- ACT 1: MUSHROOM GLADE (cols 0..54) ---
  L.set(3, G - 1, 'S');
  L.addProp('stump', 3.5, G);
  L.set(7, G - 1, 'D');
  L.addProp('lantern', 10, G);
  L.ledge(7, G - 3, 5, true);
  L.set(13, G - 1, 'B');
  L.set(16, G - 1, 'c');
  L.set(20, G - 1, 'h');
  L.ledge(14, G - 6, 6, true);

  // Bouncy Mushroom + See-Saw Briar Ravine!
  L.set(23, G - 1, 'U'); // Giant Mushroom!
  L.briars(25, 31, G);
  L.addSeeSaw({ id: 's2_ss1', tx: 28, ty: G - 2, halfTiles: 2.5 });
  L.bonesArc(25, 31, G - 4, 2, 5);
  L.ledge(26, G - 7, 5, true);

  // Double-Mushroom Canopy Launch -> Star Bone 1!
  L.set(35, G - 1, 'f');
  L.set(38, G - 1, 'U');
  L.ledge(36, G - 6, 4, false);
  L.set(38, G - 7, 'U'); // Upper mushroom!
  L.ledge(41, G - 11, 5, false);
  L.set(43, G - 12, '1'); // STAR BONE 1 high in maple canopy!
  L.set(45, G - 1, 'q');
  L.addProp('lantern', 49, G);

  // --- ACT 2: PENDULUM RAVINE & BADGER WOODS (cols 54..112) ---
  L.pit(54, 75);
  L.addMovingPlatform({ tx1: 55, ty1: G - 2, tx2: 61, ty2: G - 4, tw: 3, speed: 0.78 });
  L.addMovingPlatform({ tx1: 66, ty1: G - 3, tx2: 72, ty2: G - 5, tw: 3, speed: 0.85 });
  L.addPendulum({ tx: 64, ty: 3, lengthTiles: 5.5, maxAngle: 0.76, speed: 2.2, phase: 0 });
  L.addPendulum({ tx: 73, ty: 3, lengthTiles: 5.2, maxAngle: 0.78, speed: 2.4, phase: 1.5 });
  L.ledge(62, G - 8, 5, true);
  L.set(60, G - 10, 'w'); // Swooping Crow!
  L.set(71, G - 10, 'w');

  // Badger Woods & Cracked Root Stash
  L.addProp('stump', 78, G);
  L.set(82, G - 1, 'b'); // Burly Badger!
  L.ledge(81, G - 4, 6, true);
  L.set(84, G - 5, 'q');
  L.set(89, G - 1, 'K');
  L.set(91, G - 1, 'M'); // Heart Steak behind cracked brick!
  L.set(93, G - 1, 'B');

  // Checkpoint 1 (col 98)
  L.set(98, G - 1, 'H');
  L.addProp('lantern', 101, G);
  L.set(102, G - 1, 'D');

  // --- ACT 3: BONE RING CANOPY, HOLLOW TREE SHAFT & ROOT BURROW (cols 106..176) ---
  L.addBoneRing({
    id: 's2_ring1',
    tx: 108,
    ty: G - 3,
    maxTime: 7.8,
    offsets: [
      [2, -1], [4, -2], [6, -2], [8, -1], [10, -2], [12, -3], [14, -2], [16, -1],
    ],
  });
  L.briars(112, 126, G);
  L.crumble(113, G - 2, 2, 4);
  L.addSeeSaw({ id: 's2_ss2', tx: 122, ty: G - 3, halfTiles: 2.4 });
  L.set(118, G - 8, 'v'); // Wasp!

  // Twin-Wall Hollow Tree Shaft -> Star Bone 2!
  L.wallJumpShaft(131, 5, G, 5, { leftOpenBottom: 3, rightOpenBottom: 3, bones: true, starAtTop: '2' });

  // Deep Root Crawl Tunnel (cols 143..161) with Hot Chili Dig Mound & Cracked Bricks!
  L.set(140, G - 1, 'b');
  L.crawlTunnel(144, 15, { roofH: 3, bones: true, brickOffsets: [6, 13] });
  L.ledge(146, G - 6, 11, true);
  L.set(151, G - 7, 'c');
  L.set(162, G - 1, 'd'); // Hot-Chili Dig Mound right after tunnel!
  L.set(166, G - 1, 'h');

  // Checkpoint 2 (col 172)
  L.set(172, G - 1, 'H');
  L.addProp('stump', 175, G);

  // --- ACT 4: DRAWBRIDGE CANYON & TWIN BADGERS (cols 178..238) ---
  L.set(180, G - 1, 'U'); // Mushroom to ring bell!
  L.ledge(178, G - 6, 4, true);
  L.briars(183, 192, G);
  L.bellBridge('s2_bridge1', 183, 10, G - 1, 180, G - 7);
  L.addPendulum({ tx: 188, ty: 3, lengthTiles: 5.5, maxAngle: 0.75, speed: 2.3, phase: 0.6 });

  // Bone Ring 2 across Moving Platforms & Crow Gorge!
  L.addBoneRing({
    id: 's2_ring2',
    tx: 196,
    ty: G - 3,
    maxTime: 7.5,
    offsets: [
      [2, -2], [4, -3], [6, -3], [8, -2], [10, -2], [12, -3], [14, -2], [16, -1],
    ],
  });
  L.pit(199, 214);
  L.addMovingPlatform({ tx1: 200, ty1: G - 2, tx2: 205, ty2: G - 4, tw: 3, speed: 0.88 });
  L.addMovingPlatform({ tx1: 207, ty1: G - 4, tx2: 212, ty2: G - 2, tw: 3, speed: 0.92 });
  L.set(206, G - 9, 'w');

  // Final Twin-Badger & Rolling Barrel Ridge + Star Bone 3!
  L.set(218, G - 1, 'b');
  L.set(221, G - 1, 'F'); // Hot Chili finale!
  L.set(224, G - 1, 'K');
  L.set(227, G - 1, 'b');
  L.set(230, G - 1, 'q');
  L.addBarrelSpawner({ tx: 236, ty: G - 2, dir: -1, interval: 3.2 });
  L.set(233, G - 1, 'U');
  L.ledge(229, G - 6, 5, true);
  L.ledge(231, G - 10, 5, false);
  L.set(233, G - 11, '3'); // STAR BONE 3!

  // --- ACT 5: AUTUMN CLEARING GOAL (cols 238..255) ---
  L.addProp('lantern', 240, G);
  L.set(243, G - 1, 'D');
  L.bonesArc(244, 248, G - 2, 2, 4);
  L.set(249, G - 1, 'G');
  L.addProp('stump', 251, G);

  return L.build({
    index: 1,
    name: 'MAPLE HOLLOW',
    subtitle: 'WORLD 1-2  AUTUMN GAUNTLET',
    theme: 2,
    isBossStage: false,
  });
}

/**
 * STAGE 3: SUNKEN BURROW (World 4 — Crystal Caverns, 265x18!)
 * Solid cave ceiling across the whole cavern — dachshund burrow heaven!
 * Act 1 (0–56): Burrow Arch, Crystal Crawl Labyrinth & Star Bone 1
 * Act 2 (56–118): Chained Pendulum Abyss, Cavern Bell Gate & Checkpoint 1
 * Act 3 (118–186): Crystal Chimney Wall-Jump (Star Bone 2), Twin See-Saws, Long Burrow & Checkpoint 2
 * Act 4 (186–248): Badger King's Treasury Chili Rampage, Crumble Abyss, Bone Ring 2 & Star Bone 3
 * Act 5 (248–265): Deep Burrow Exit Arch!
 */
function buildStage3Burrow(): LevelBlueprint {
  const L = new LevelComposer(265, 18, 15);
  const G = 15;
  L.ceiling(1); // Subterranean cave ceiling across entire level!

  // --- ACT 1: CRYSTAL ENTRANCE & CRAWL LABYRINTH (cols 0..56) ---
  L.set(3, G - 1, 'S');
  L.addProp('burrowarch', 3.5, G);
  L.set(7, G - 1, 'D');
  L.addProp('crystal', 11, G);
  L.ledge(6, G - 3, 5, true);
  L.ledge(12, G - 6, 5, true);

  // Two-part Dachshund Burrow Crawl with Cracked Bricks (Crouch-Roar showcase!)
  L.crawlTunnel(16, 12, { roofH: 3, bones: true, brickOffsets: [5, 11] });
  L.ledge(19, G - 7, 7, false);
  L.set(22, G - 8, '1'); // STAR BONE 1 in upper crystal grotto!
  L.set(31, G - 1, 'b'); // Burly Badger tunnel guard!
  L.addProp('minepost', 35, G);
  L.set(38, G - 1, 'f');
  L.ledge(36, G - 4, 6, true);
  L.set(44, G - 1, 'h');
  L.set(48, G - 1, 'D');
  L.set(52, G - 1, 'B');

  // --- ACT 2: CHAINED PENDULUM ABYSS & CAVERN BELL GATE (cols 56..118) ---
  L.briars(56, 79, G);
  L.addMovingPlatform({ tx1: 57, ty1: G - 2, tx2: 63, ty2: G - 4, tw: 3, speed: 0.80 });
  L.addMovingPlatform({ tx1: 68, ty1: G - 4, tx2: 75, ty2: G - 2, tw: 3, speed: 0.86 });
  L.addPendulum({ tx: 61, ty: 1, lengthTiles: 6.4, maxAngle: 0.72, speed: 2.1, phase: 0.2 });
  L.addPendulum({ tx: 69, ty: 1, lengthTiles: 6.2, maxAngle: 0.76, speed: 2.35, phase: 1.7 });
  L.addPendulum({ tx: 76, ty: 1, lengthTiles: 6.4, maxAngle: 0.74, speed: 2.2, phase: 3.1 });
  L.ledge(64, G - 8, 5, true);
  L.set(66, G - 10, 'v'); // Buzzing Cavern Wasp!
  L.set(75, G - 10, 'v');

  // Cavern Bell Gate (wall at col 93 sealed to ceiling, bell at col 88, y=9)
  L.addProp('crystal', 83, G);
  L.ledge(83, G - 3, 5, true);
  L.ledge(85, G - 6, 5, true);
  L.set(86, G - 1, 'h');
  L.bellGate('s3_gate1', 93, 89, G - 6, 4, G);

  // Checkpoint 1 Sanctuary (cols 97..110)
  L.set(98, G - 1, 'H');
  L.addProp('minepost', 101, G);
  L.set(103, G - 1, 'd'); // Hot-Chili Dig Mound!
  L.set(107, G - 1, 'K');
  L.set(109, G - 1, 'M');

  // --- ACT 3: CRYSTAL CHIMNEY, TWIN SEE-SAWS & LONG BURROW (cols 114..186) ---
  // Wall-Jump Crystal Chimney -> Star Bone 2!
  L.wallJumpShaft(115, 5, G, 5, { leftOpenBottom: 3, rightOpenBottom: 3, bones: true, starAtTop: '2' });

  // Bone Ring 1 over Twin See-Saws!
  L.addBoneRing({
    id: 's3_ring1',
    tx: 127,
    ty: G - 3,
    maxTime: 7.5,
    offsets: [
      [2, -1], [4, -2], [6, -2], [8, -1], [10, -2], [12, -2], [14, -1], [16, 0],
    ],
  });
  L.briars(130, 148, G);
  L.addSeeSaw({ id: 's3_ss1', tx: 134, ty: G - 2, halfTiles: 2.5 });
  L.addSeeSaw({ id: 's3_ss2', tx: 143, ty: G - 3, halfTiles: 2.5 });
  L.set(139, G - 9, 'v');

  // Long Low Burrow Gauntlet (cols 153..175)
  L.addProp('crystal', 151, G);
  L.crawlTunnel(154, 9, { roofH: 3, bones: true, brickOffsets: [4] });
  L.set(164, G - 1, 'D');
  L.crawlTunnel(166, 9, { roofH: 3, bones: true, brickOffsets: [3, 8] });
  L.ledge(156, G - 7, 16, true);
  L.set(163, G - 8, 'b'); // Upper badger patrol!

  // Checkpoint 2 (col 181)
  L.set(181, G - 1, 'H');
  L.addProp('minepost', 184, G);

  // --- ACT 4: BADGER TREASURY CHILI RAMPAGE & STAR BONE 3 (cols 186..248) ---
  L.set(188, G - 1, 'F'); // HOT CHILI!
  L.set(191, G - 1, 'K');
  L.set(194, G - 1, 'b');
  L.set(197, G - 1, 'K');
  L.set(200, G - 1, 'b');
  L.set(203, G - 1, 'h');
  L.set(205, G - 1, 'K');
  L.bonesRow(190, 206, G - 2, 1);

  // Crumble Stone Abyss beneath Ceiling Pendulums
  L.briars(209, 226, G);
  L.crumble(210, G - 2, 4, 4);
  L.addPendulum({ tx: 215, ty: 1, lengthTiles: 6.4, maxAngle: 0.78, speed: 2.5, phase: 0.4 });
  L.addPendulum({ tx: 223, ty: 1, lengthTiles: 6.4, maxAngle: 0.78, speed: 2.5, phase: 2.0 });

  // Bone Ring 2 + Moving Lift + Spring Launch to Star Bone 3!
  L.addBoneRing({
    id: 's3_ring2',
    tx: 229,
    ty: G - 3,
    maxTime: 7.0,
    offsets: [
      [2, -2], [4, -4], [6, -5], [8, -6], [10, -6], [12, -5], [14, -4], [16, -2],
    ],
  });
  L.set(231, G - 1, 'P');
  L.ledge(233, G - 6, 5, true);
  L.ledge(238, G - 10, 6, false);
  L.set(241, G - 11, '3'); // STAR BONE 3!
  L.set(243, G - 1, 'b');

  // --- ACT 5: DEEP BURROW EXIT ARCH (cols 248..265) ---
  L.addProp('crystal', 250, G);
  L.set(252, G - 1, 'D');
  L.bonesArc(253, 257, G - 2, 2, 4);
  L.set(258, G - 1, 'G');
  L.addProp('burrowarch', 260, G);

  return L.build({
    index: 2,
    name: 'SUNKEN BURROW',
    subtitle: 'WORLD 1-3  CRYSTAL TUNNELS',
    theme: 4,
    isBossStage: false,
  });
}

/**
 * STAGE 4: BAKERY TOWN (World 5 — Cozy European Market, 265x18!)
 * Act 1 (0–56): Croissant Plaza, Chained Striped Awnings, Bone Ring 1 & Star Bone 1
 * Act 2 (56–116): Rolling Oak Barrel Alley, Acorn Squirrels, See-Saw Plaza & Checkpoint 1
 * Act 3 (116–180): Wine Cellar Crawl vs. Rooftop Awnings (Star Bone 2), Canal Drawbridge & Checkpoint 2
 * Act 4 (180–248): Grand Market Festival Gauntlet, Bone Ring 2, Rolling Barrels & Star Bone 3
 * Act 5 (248–265): Town Square Bakery Finish!
 */
function buildStage4Bakery(): LevelBlueprint {
  const L = new LevelComposer(265, 18, 15);
  const G = 15;

  // --- ACT 1: CROISSANT PLAZA & AWNING HOP (cols 0..56) ---
  L.set(3, G - 1, 'S');
  L.addProp('breadcart', 4.5, G);
  L.set(7, G - 1, 'D');
  L.addProp('clock', 10.5, G);
  L.set(12, G - 1, 'c');
  L.ledge(6, G - 3, 5, true);
  L.ledge(11, G - 6, 5, true);
  L.set(14, G - 9, 'v');

  // Bone Ring 1 chaining 3 consecutive Striped Shop Awnings over Briar Flowerbeds!
  L.addBoneRing({
    id: 's4_ring1',
    tx: 17,
    ty: G - 3,
    maxTime: 7.2,
    offsets: [
      [2, -2], [4, -4], [6, -5], [9, -4], [12, -5], [15, -4], [18, -5], [21, -4],
    ],
  });
  L.briars(17, 40, G);
  L.set(19, G - 1, 'A'); // Awning 1
  L.set(26, G - 1, 'A'); // Awning 2
  L.set(33, G - 1, 'A'); // Awning 3
  L.ledge(21, G - 7, 4, true);
  L.ledge(30, G - 8, 5, true);
  L.set(36, G - 9, 'v');
  L.set(39, G - 1, 'A'); // Final boost onto high café terrace -> Star Bone 1!
  L.ledge(42, G - 10, 6, false);
  L.set(45, G - 11, '1'); // STAR BONE 1!
  L.set(45, G - 1, 'f');
  L.addProp('well', 49, G);

  // --- ACT 2: BARREL ALLEY & CLOCKTOWER CLIMB (cols 54..116) ---
  L.set(55, G - 1, 'q');
  L.ledge(54, G - 4, 6, true);
  L.plateau(62, G - 1, 22, G);
  L.plateau(69, G - 2, 15, G - 1);
  L.plateau(76, G - 3, 8, G - 2);
  L.set(65, G - 2, 'c');
  L.ledge(65, G - 5, 5, true);
  L.set(72, G - 3, 'h');
  L.ledge(73, G - 7, 5, true);
  L.set(75, G - 8, 'q');
  L.addBarrelSpawner({ tx: 82, ty: G - 4, dir: -1, interval: 3.1 });
  L.addProp('breadcart', 60, G);

  // See-Saw Plaza over briars (cols 86..96)
  L.briars(87, 96, G);
  L.addSeeSaw({ id: 's4_ss1', tx: 91.5, ty: G - 2, halfTiles: 2.7 });
  L.addPendulum({ tx: 92, ty: 2, lengthTiles: 5.0, maxAngle: 0.72, speed: 2.2, phase: 0.5 });
  L.bonesArc(87, 96, G - 5, 2, 5);

  // Checkpoint 1 (col 103)
  L.set(103, G - 1, 'H');
  L.addProp('clock', 106, G);
  L.set(108, G - 1, 'D');
  L.set(112, G - 1, 'B');

  // --- ACT 3: WINE CELLAR CRAWL & CANAL DRAWBRIDGE (cols 116..180) ---
  // Lower Bakery Cellar Crawl Tunnel (with Hot Chili & Cracked Bricks!)
  L.crawlTunnel(118, 16, { roofH: 3, bones: true, brickOffsets: [5, 14], chiliInside: true });
  // Upper Rooftop Awning Express -> Star Bone 2!
  L.set(115, G - 1, 'A');
  L.ledge(118, G - 7, 5, true);
  L.ledge(124, G - 6, 3, false);
  L.set(125, G - 7, 'A');
  L.ledge(127, G - 11, 6, false);
  L.set(130, G - 12, '2'); // STAR BONE 2!
  L.set(132, G - 8, 'v');

  L.set(138, G - 1, 'b'); // Market Badger!
  L.set(142, G - 1, 'A'); // Bounce up to ring Canal Drawbridge Bell!

  // Canal Briar Crossing + Bell-Switch Drawbridge!
  L.briars(146, 158, G);
  L.bellBridge('s4_bridge1', 146, 13, G - 1, 144, G - 7);
  L.addPendulum({ tx: 152, ty: 2, lengthTiles: 5.4, maxAngle: 0.76, speed: 2.4, phase: 1.2 });
  L.ledge(149, G - 7, 6, true);
  L.set(155, G - 10, 'w');

  // Checkpoint 2 (col 168)
  L.addProp('well', 164, G);
  L.set(168, G - 1, 'H');
  L.set(172, G - 1, 'D');
  L.set(175, G - 1, 'M');

  // --- ACT 4: GRAND MARKET FESTIVAL GAUNTLET (cols 180..248) ---
  L.briars(180, 198, G);
  L.addSeeSaw({ id: 's4_ss2', tx: 184, ty: G - 2, halfTiles: 2.4 });
  L.crumble(189, G - 3, 2, 4);
  L.set(196, G - 1, 'A');
  L.set(192, G - 9, 'v');

  // Bone Ring 2 chaining Awnings up to Star Bone 3!
  L.addBoneRing({
    id: 's4_ring2',
    tx: 202,
    ty: G - 3,
    maxTime: 7.2,
    offsets: [
      [2, -2], [5, -4], [8, -5], [11, -4], [14, -5], [17, -4], [20, -3], [23, -2],
    ],
  });
  L.set(204, G - 1, 'A');
  L.ledge(207, G - 6, 5, true);
  L.set(214, G - 1, 'A');
  L.ledge(217, G - 8, 5, true);
  L.set(222, G - 1, 'b');
  L.set(226, G - 1, 'q');
  L.addBarrelSpawner({ tx: 237, ty: G - 2, dir: -1, interval: 3.0 });
  L.addPendulum({ tx: 230, ty: 2, lengthTiles: 5.2, maxAngle: 0.80, speed: 2.5, phase: 0.9 });
  L.set(228, G - 1, 'A');
  L.ledge(231, G - 10, 5, false);
  L.set(233, G - 11, '3'); // STAR BONE 3!

  // --- ACT 5: TOWN SQUARE FINISH (cols 248..265) ---
  L.addProp('breadcart', 246, G);
  L.addProp('clock', 252, G);
  L.set(250, G - 1, 'D');
  L.bonesArc(252, 257, G - 2, 2, 5);
  L.set(259, G - 1, 'G');
  L.addProp('breadcart', 261, G);

  return L.build({
    index: 3,
    name: 'BAKERY TOWN',
    subtitle: 'WORLD 1-4  MARKET DASH',
    theme: 5,
    isBossStage: false,
  });
}

/**
 * STAGE 5: STARLIGHT ROOFS (World 3 — Midnight Rooftop Mastery, 275x18!)
 * Act 1 (0–58): Moonlit Chimney Updrafts, Bone Ring 1 & Star Bone 1
 * Act 2 (58–124): Clockwork Pendulums, Rooftop See-Saw, Bell Gate & Checkpoint 1
 * Act 3 (124–188): Attic Crawl (Star Bone 2), Awning-Updraft Skyway, Bone Ring 2 & Checkpoint 2
 * Act 4 (188–256): Royal Approach Chili Blitz, Rolling Barrels, Belltower Wall-Jump (Star Bone 3) & Mega Updraft
 * Act 5 (256–275): Throne Terrace Gate to King Raccoon!
 */
function buildStage5Roofs(): LevelBlueprint {
  const L = new LevelComposer(275, 18, 15);
  const G = 15;

  // --- ACT 1: MOONLIT CHIMNEY UPDRAFTS (cols 0..58) ---
  L.set(3, G - 1, 'S');
  L.set(6, G - 1, 'D');
  L.addProp('weathervane', 9, G);
  L.ledge(6, G - 3, 5, true);
  L.ledge(11, G - 6, 5, true);
  L.set(13, G - 1, 'c');
  L.set(16, G - 1, 'h');
  L.set(14, G - 10, 'v');

  // Bone Ring 1 riding Chimney Steam Updrafts!
  L.addBoneRing({
    id: 's5_ring1',
    tx: 17,
    ty: G - 3,
    maxTime: 7.5,
    offsets: [
      [2, -2], [3, -4], [5, -6], [8, -7], [11, -7], [14, -6], [17, -5], [20, -4],
    ],
  });
  L.pit(19, 23);
  L.addProp('chimney', 21, G + 1);
  L.addUpdraft({ tx: 19, ty: 4, tw: 5, th: 12, power: 820 });
  L.ledge(24, G - 6, 5, true);
  L.ledge(29, G - 10, 5, false);
  L.set(31, G - 11, '1'); // STAR BONE 1 high in moonlight!
  L.set(30, G - 1, 'b');

  // Second Chimney Steam Chasm!
  L.pit(35, 39);
  L.addProp('chimney', 37, G + 1);
  L.addUpdraft({ tx: 35, ty: 5, tw: 5, th: 11, power: 820 });
  L.set(39, G - 10, 'w'); // Swooping Crow!
  L.ledge(41, G - 7, 6, true);
  L.set(45, G - 1, 'c');
  L.set(49, G - 1, 'P');
  L.addProp('weathervane', 52, G);

  // --- ACT 2: CLOCKWORK PENDULUMS, SEE-SAW & BELL GATE (cols 56..124) ---
  L.pit(56, 76);
  L.addMovingPlatform({ tx1: 57, ty1: G - 2, tx2: 63, ty2: G - 4, tw: 3, speed: 0.88 });
  L.addSeeSaw({ id: 's5_ss1', tx: 68, ty: G - 3, halfTiles: 2.5 });
  L.addMovingPlatform({ tx1: 72, ty1: G - 4, tx2: 75, ty2: G - 2, tw: 3, speed: 0.90 });
  L.addPendulum({ tx: 63, ty: 2, lengthTiles: 5.6, maxAngle: 0.82, speed: 2.5, phase: 0.3 });
  L.addPendulum({ tx: 73, ty: 2, lengthTiles: 5.6, maxAngle: 0.82, speed: 2.6, phase: 1.8 });
  L.set(69, G - 10, 'w');

  // Rooftop Bell-Switch Gate & Cracked Chimney Wall
  L.set(80, G - 1, 'h');
  L.set(83, G - 1, 'K');
  L.ledge(81, G - 4, 5, true);
  L.ledge(84, G - 7, 5, true);
  L.set(86, G - 8, 'q');
  L.bellGate('s5_gate1', 93, 89, G - 7, 4, G);

  // Checkpoint 1 (col 99)
  L.set(99, G - 1, 'H');
  L.addProp('weathervane', 102, G);
  L.set(103, G - 1, 'D');
  L.set(106, G - 1, 'M');

  // --- ACT 3: ATTIC CRAWL (STAR BONE 2) & AWNING-UPDRAFT SKYWAY (cols 110..188) ---
  L.crawlTunnel(111, 14, { roofH: 3, bones: true, brickOffsets: [0, 13], starInside: '2' }); // STAR BONE 2 locked in chimney attic!
  L.ledge(113, G - 6, 10, true);
  L.set(118, G - 7, 'c');

  // Bone Ring 2 chaining Awnings, Crumble Tiles & Updraft!
  L.addBoneRing({
    id: 's5_ring2',
    tx: 131,
    ty: G - 3,
    maxTime: 7.4,
    offsets: [
      [2, -2], [5, -4], [8, -5], [11, -5], [14, -4], [17, -5], [20, -4], [23, -3],
    ],
  });
  L.briars(132, 166, G);
  L.set(134, G - 1, 'A');
  L.crumble(139, G - 4, 2, 4);
  L.set(148, G - 1, 'A');
  L.addProp('chimney', 155, G + 1);
  L.addUpdraft({ tx: 153, ty: 5, tw: 4, th: 11, power: 840 });
  L.crumble(159, G - 5, 2, 4);
  L.set(144, G - 10, 'v');
  L.set(160, G - 11, 'w');

  L.set(170, G - 1, 'b');
  L.set(174, G - 1, 'q');

  // Checkpoint 2 (col 180) + Hot-Chili Dig Mound!
  L.set(180, G - 1, 'H');
  L.addProp('weathervane', 183, G);
  L.set(185, G - 1, 'd'); // Hot-Chili Dig Mound for Royal Approach Blitz!

  // --- ACT 4: ROYAL APPROACH BLITZ & BELLTOWER SHAFT (cols 190..256) ---
  L.set(191, G - 1, 'K');
  L.set(194, G - 1, 'b');
  L.set(198, G - 1, 'h');
  L.set(201, G - 1, 'K');
  L.set(204, G - 1, 'b');
  L.addBarrelSpawner({ tx: 215, ty: G - 2, dir: -1, interval: 2.9 });
  L.addPendulum({ tx: 209, ty: 2, lengthTiles: 5.5, maxAngle: 0.84, speed: 2.7, phase: 0.6 });
  L.ledge(195, G - 5, 6, true);
  L.ledge(206, G - 6, 6, true);

  // Belltower Wall-Jump Shaft -> Star Bone 3!
  L.wallJumpShaft(222, 5, G, 5, { leftOpenBottom: 3, rightOpenBottom: 3, bones: true, starAtTop: '3' });

  // Final Giant Chimney Steam Updraft Vault onto King Raccoon's Outer Terrace!
  L.pit(235, 245);
  L.addProp('chimney', 238, G + 1);
  L.addUpdraft({ tx: 236, ty: 4, tw: 5, th: 12, power: 860 });
  L.addPendulum({ tx: 243, ty: 2, lengthTiles: 5.4, maxAngle: 0.78, speed: 2.6, phase: 1.4 });
  L.bonesArc(236, 246, G - 6, 3, 6);
  L.set(248, G - 1, 'q');
  L.set(252, G - 1, 'P');

  // --- ACT 5: THRONE TERRACE GATE (cols 256..275) ---
  L.set(257, G - 1, 'D');
  L.bonesArc(259, 265, G - 2, 2, 5);
  L.set(267, G - 1, 'G');
  L.addProp('throne', 270, G);

  return L.build({
    index: 4,
    name: 'STARLIGHT ROOFS',
    subtitle: 'WORLD 1-5  MIDNIGHT CHASE',
    theme: 3,
    isBossStage: false,
  });
}

/**
 * STAGE 6: KING RACCOON'S ROOF (FINAL BOSS — 20x15 locked 640x480 Arena!)
 * Tight, instant-action 3-phase boss showdown with bouncy springs, center Dig Mound,
 * supply crates & Hot-Chili Phase 3 finale!
 */
const STAGE_6_BOSS: LevelBlueprint = {
  index: 5,
  name: "KING RACCOON'S ROOF",
  subtitle: 'FINAL BOSS  BANDIT KING',
  theme: 3,
  isBossStage: true,
  grid: normalizeGrid([
    //01234567890123456789
    '#..................#', // 0
    '#..................#', // 1
    '#..................#', // 2
    '#..................#', // 3
    '#..................#', // 4
    '#.......====.......#', // 5
    '#..................#', // 6
    '#..................#', // 7
    '#..===........===..#', // 8
    '#..................#', // 9
    '#..................#', // 10
    '#..................#', // 11
    '#.P.S...D........P.#', // 12
    '####################', // 13
    '####################', // 14
  ]),
  props: [
    { kind: 'weathervane', x: 3.5 * TILE, y: 8 * TILE, layer: 'back' },
    { kind: 'weathervane', x: 16.5 * TILE, y: 8 * TILE, layer: 'back' },
    { kind: 'throne', x: 10 * TILE, y: 13 * TILE, layer: 'back' },
  ],
};

export const LEVELS: LevelBlueprint[] = [
  buildStage1(),
  buildStage2(),
  buildStage3Burrow(),
  buildStage4Bakery(),
  buildStage5Roofs(),
  STAGE_6_BOSS,
];
