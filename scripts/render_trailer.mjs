#!/usr/bin/env node
/**
 * Renders an exact 640x480 @ 60fps hard-pixel gameplay showcase trailer
 * (`roaring-roy-trailer.mp4`) directly from the live Roaring Roy canvas,
 * driven by a reactive TAS-grade speedrun pilot using live world telemetry!
 *
 * Usage:
 *   npm run build
 *   node scripts/render_trailer.mjs --check   # Fast 2s scorecard dry-run (no ffmpeg)
 *   node scripts/render_trailer.mjs           # Full 640x480 @ 60fps MP4 + BGM render
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT_MP4 = path.join(ROOT, 'roaring-roy-trailer.mp4');
const RAW_MP4 = path.join(ROOT, 'raw_assets', 'trailer_video_only.mp4');
const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FPS = 60;
const W = 640;
const H = 480;
const DRY_RUN = process.argv.includes('--check');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

function runCmd(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    p.stderr.on('data', (d) => (stderr += d.toString()));
    p.on('close', (code) => {
      if (code === 0) resolve(stderr);
      else reject(new Error(`${cmd} exited ${code}:\n${stderr.slice(-1200)}`));
    });
  });
}

async function main() {
  if (!fs.existsSync(DIST)) {
    throw new Error('dist/ not found — run `npm run build` first.');
  }
  fs.mkdirSync(path.dirname(RAW_MP4), { recursive: true });

  let ff = null;
  let ffStderr = '';
  let totalFrames = 0;

  if (!DRY_RUN) {
    ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-f', 'rawvideo',
        '-pix_fmt', 'rgba',
        '-s', `${W}x${H}`,
        '-r', String(FPS),
        '-i', 'pipe:0',
        '-c:v', 'libx264',
        '-preset', 'medium',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-color_range', 'tv',
        RAW_MP4,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    ff.stderr.on('data', (d) => (ffStderr += d.toString()));
  }

  const writeFrame = (buf) =>
    new Promise((resolve, reject) => {
      if (buf.length !== W * H * 4) {
        reject(new Error(`Unexpected frame size ${buf.length}`));
        return;
      }
      totalFrames++;
      if (!ff) {
        resolve();
        return;
      }
      if (!ff.stdin.write(buf)) {
        ff.stdin.once('drain', resolve);
      } else {
        resolve();
      }
    });

  const server = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/frame') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', async () => {
        try {
          await writeFrame(Buffer.concat(chunks));
          res.writeHead(200);
          res.end('ok');
        } catch (err) {
          res.writeHead(500);
          res.end(String(err));
        }
      });
      return;
    }

    const urlPath = (req.url || '/').split('?')[0];
    const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const filePath = path.join(DIST, rel);
    if (!filePath.startsWith(DIST) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}/`;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });

  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on('pageerror', (e) => console.error('[pageerror]', e));
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  await page.waitForFunction(() => {
    const eng = window.__ROARING_ROY__;
    return eng && eng.getDebugState().mode === 'title';
  }, { timeout: 25000 });

  console.log(`[trailer] ${DRY_RUN ? 'DRY-RUN SCORECARD' : 'FULL 640x480 @ 60fps CAPTURE'} started...`);

  const result = await page.evaluate(async (dryRun) => {
    const eng = window.__ROARING_ROY__;
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    eng.setManualStepMode(true);

    let frameIdx = 0;
    const capture = async () => {
      if (!dryRun) {
        const img = ctx.getImageData(0, 0, 640, 480);
        const res = await fetch('/frame', { method: 'POST', body: img.data });
        if (!res.ok) throw new Error('Frame upload failed');
      }
      frameIdx++;
    };

    const report = [];

    const runClip = async (label, n, opts, inputFn) => {
      const fadeIn = opts.fadeIn ?? 12;
      const fadeOut = opts.fadeOut ?? 12;
      const captionStart = opts.captionStart ?? 12;
      const captionEnd = opts.captionEnd ?? n - 20;

      const startRadar = eng.getWorldRadar();
      let minHp = startRadar.roy.hp;
      let hits = 0;
      let prevHp = startRadar.roy.hp;
      let maxCombo = 0;
      const startEnemies = startRadar.enemies.length;
      const startBricks = startRadar.bricks.length;
      const startCrates = startRadar.crates.length;
      const startDigs = startRadar.digMounds.length;
      const startBossHp = startRadar.boss?.hp ?? null;
      let maxRingCollected = 0;
      let ringCompleted = false;

      for (let i = 0; i < n; i++) {
        let fade = 0;
        if (fadeIn > 0 && i < fadeIn) fade = 1 - i / fadeIn;
        else if (fadeOut > 0 && i >= n - fadeOut) fade = (i - (n - fadeOut)) / fadeOut;

        const showCap = Boolean(opts.caption) && i >= captionStart && i < captionEnd;
        eng.setTrailerOverlay({
          caption: showCap ? opts.caption : '',
          sub: showCap ? opts.sub : '',
          fade,
          endCard: Boolean(opts.endCard),
        });

        const radar = eng.getWorldRadar();
        const inp = inputFn ? inputFn(i, radar) : {};
        eng.stepManual(inp);
        await capture();

        const after = eng.getWorldRadar();
        if (after.roy.hp < prevHp) hits += prevHp - after.roy.hp;
        prevHp = after.roy.hp;
        if (after.roy.hp < minHp) minHp = after.roy.hp;
        if (after.combo > maxCombo) maxCombo = after.combo;
        for (const br of after.boneRings) {
          if (br.collected > maxRingCollected) maxRingCollected = br.collected;
          if (br.completed) ringCompleted = true;
        }
      }
      eng.setTrailerOverlay({});

      const endRadar = eng.getWorldRadar();
      report.push({
        label,
        frames: n,
        endTx: Number((endRadar.roy.x / 32).toFixed(1)),
        endTy: Number((endRadar.roy.y / 32).toFixed(1)),
        hits,
        hp: `${startRadar.roy.hp}->${endRadar.roy.hp}`,
        score: endRadar.score,
        bones: endRadar.bones,
        ko: startEnemies - endRadar.enemies.length,
        bricks: startBricks - endRadar.bricks.length,
        crates: startCrates - endRadar.crates.length,
        digs: startDigs - endRadar.digMounds.length,
        stars: endRadar.stars.filter(Boolean).length,
        maxCombo,
        ring: ringCompleted ? 'DONE!' : maxRingCollected > 0 ? `${maxRingCollected}/8` : '-',
        bossHp: startBossHp !== null ? `${startBossHp}->${endRadar.boss?.hp ?? 0}` : '-',
      });
    };

    // Helper: steer horizontally toward targetX smoothly
    const steerX = (rx, targetX, tol = 6) => {
      if (rx < targetX - tol) return { right: true };
      if (rx > targetX + tol) return { left: true };
      return {};
    };

    // =========================================================================
    // CLIP 1: TITLE SCREEN & 6-STAGE SELECT (4.0s = 240 frames)
    // =========================================================================
    eng.setTrailerScene({ mode: 'title', stageSelectOpen: false, titleCursor: 0 });
    await runClip('1A Title', 114, { fadeIn: 16, fadeOut: 0 }, (i) => {
      if (i === 86) return { downPressed: true };
      return {};
    });
    eng.setTrailerScene({ mode: 'title', stageSelectOpen: true, titleCursor: 0 });
    await runClip('1B StageSelect', 126, { fadeIn: 0, fadeOut: 12 }, (i) => {
      if (i === 20 || i === 38 || i === 56 || i === 74 || i === 92) return { downPressed: true };
      return {};
    });

    // =========================================================================
    // CLIP 2: STAGE 1 — SUNNY BACKYARD PRO RUN (9.2s = 552 frames)
    // Dig mound -> collect burst -> smash crate -> belly-crawl tunnel ->
    // ROAR stun & STOMP Alley Cat -> leap onto Squirrel ledge & STOMP ->
    // Spring Pad boost -> clear creek pit & STOMP Garden Frog!
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 0, tx: 3.5, ty: 14, facing: 1, keepScore: false });
    let s1Dug = false;
    let s1DigHold = 0;
    let s1CrateSmashed = false;
    let s1JumpLock = 0;
    await runClip(
      '2 SunnyBackyard',
      552,
      {
        caption: 'DIG, BELLY-CRAWL & ROAR!',
        sub: 'SUNNY BACKYARD  |  ZERO-DAMAGE PRO RUN',
        fadeIn: 12,
        fadeOut: 12,
        captionStart: 10,
        captionEnd: 230,
      },
      (i, r) => {
        const rx = r.roy.x;
        const tx = rx / 32;
        if (s1JumpLock > 0) s1JumpLock--;

        // 1. Dig first mound at col 8 cleanly!
        if (!s1Dug) {
          const dm = r.digMounds.find((d) => d.x > 200 && d.x < 310);
          if (dm && Math.abs(rx - dm.x) > 8) return steerX(rx, dm.x, 6);
          s1Dug = true;
          s1DigHold = 36;
          return { pouncePressed: true };
        }
        if (s1DigHold > 0) {
          s1DigHold--;
          return {};
        }

        // 2. Pounce-smash crate at col 13!
        const crate = r.crates.find((c) => c.x > 380 && c.x < 460);
        if (crate && !s1CrateSmashed && crate.x - rx < 48 && crate.x - rx > 10) {
          s1CrateSmashed = true;
          return { right: true, pouncePressed: true };
        }

        // 3. Belly-crawl through the 1-tile tunnel (cols 18..25)!
        if (tx >= 16.5 && tx <= 25.8) {
          return { down: true, right: true };
        }

        // 4. Smart reactive combat vs Cat (col 29), Squirrel (col 33, ledge), Frog (col 50)!
        const cat = r.enemies.find((e) => e.kind === 'cat');
        if (cat) {
          const dx = cat.x - rx;
          if (cat.state !== 'stunned' && dx > 35 && dx < 120 && r.roy.barkCooldown <= 0) {
            return { right: true, barkPressed: true };
          }
          if (dx > -10 && dx < 90 && r.roy.onGround && s1JumpLock <= 0) {
            s1JumpLock = 14;
            return { right: true, jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround && Math.abs(dx) < 50) {
            return { ...steerX(rx, cat.x, 4), jump: r.roy.vy < 0 };
          }
        }

        // 5. Deflect any incoming acorn!
        const incomingAcorn = r.enemyProjectiles.find((p) => !p.reflected && p.x > rx && p.x - rx < 110);
        if (incomingAcorn && r.roy.barkCooldown <= 0) {
          return { right: true, barkPressed: true };
        }

        // 6. Hop cleanly over creek pit (cols 40..43)!
        if (tx >= 38.6 && tx <= 40.2 && r.roy.onGround) {
          return { right: true, jump: true, jumpPressed: true };
        }
        if (tx > 40.2 && tx < 43.8 && !r.roy.onGround) {
          const needDouble = r.roy.vy > 40 && r.roy.airJumpsLeft > 0;
          return { right: true, jump: true, jumpPressed: needDouble };
        }

        // 7. Leap onto Garden Frog (col 50) to stomp it cleanly!
        const frog = r.enemies.find((e) => e.kind === 'frog');
        if (frog) {
          const dx = frog.x - rx;
          if (dx > 15 && dx < 110 && r.roy.onGround && s1JumpLock <= 0) {
            s1JumpLock = 16;
            return { right: true, jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround && dx > -20 && dx < 70) {
            return { ...steerX(rx, frog.x, 4), jump: r.roy.vy < 0 };
          }
        }

        return { right: true, jump: !r.roy.onGround && r.roy.vy < 0 };
      }
    );

    // =========================================================================
    // CLIP 3A: STAGE 2 — MAPLE HOLLOW: BOUNCY MUSHROOM & PHYSICS SEE-SAW! (4.0s = 240f)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 1, tx: 19.0, ty: 14, facing: 1, keepScore: true });
    let s2SawHop = false;
    await runClip(
      '3A MapleSeeSaw',
      240,
      {
        caption: 'PHYSICS SEE-SAWS & MUSHROOMS!',
        sub: 'MAPLE HOLLOW  |  BOUNCE & LAUNCH OVER BRIARS',
        fadeIn: 10,
        fadeOut: 10,
        captionStart: 8,
        captionEnd: 220,
      },
      (_i, r) => {
        const rx = r.roy.x;
        const tx = rx / 32;
        // Hop cleanly over Hedgehog at col 20 onto Giant Mushroom at col 23!
        const hog = r.enemies.find((e) => e.kind === 'hedgehog');
        if (hog && hog.x - rx > 20 && hog.x - rx < 95 && r.roy.barkCooldown <= 0) {
          return { right: true, barkPressed: true }; // Flip hedgehog!
        }
        if (hog && Math.abs(hog.x - rx) < 42 && r.roy.onGround) {
          return { right: true, jump: true, jumpPressed: true };
        }
        // Steer cleanly onto See-Saw center (col 28) after mushroom bounce, then launch off right end!
        if (tx >= 23.2 && tx < 27.6 && !r.roy.onGround) {
          return { right: true, jump: r.roy.vy < -150 };
        }
        if (tx >= 28.4 && tx < 31.2 && r.roy.onGround && !s2SawHop) {
          s2SawHop = true;
          return { right: true, jump: true, jumpPressed: true };
        }
        if (tx >= 29.0 && tx < 32.5 && !r.roy.onGround && r.roy.vy > 60 && r.roy.airJumpsLeft > 0) {
          return { right: true, jump: true, jumpPressed: true };
        }
        // Stomp Garden Frog at col 35!
        const frog = r.enemies.find((e) => e.kind === 'frog');
        if (frog && frog.x - rx > 15 && frog.x - rx < 95 && r.roy.onGround) {
          return { right: true, jump: true, jumpPressed: true };
        }
        return { right: true, jump: !r.roy.onGround && r.roy.vy < 0 };
      }
    );

    // =========================================================================
    // CLIP 3B: STAGE 2 — BURLY BADGER STUN + DOUBLE-STOMP KO + BRICK SMASH! (3.8s = 228f)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 1, tx: 75.5, ty: 14, facing: 1, keepScore: true });
    let badgerJumpCd = 0;
    await runClip(
      '3B BurlyBadger',
      228,
      {
        caption: 'NEW ENEMY: BURLY BADGER!',
        sub: 'STUN ARMORED CHARGERS WITH ROAR, THEN DOUBLE-STOMP',
        fadeIn: 10,
        fadeOut: 12,
        captionStart: 8,
        captionEnd: 208,
      },
      (_i, r) => {
        const rx = r.roy.x;
        if (badgerJumpCd > 0) badgerJumpCd--;

        // Bat back or jump over any falling acorn from the Squirrel perched above (col 84)!
        const acorn = r.enemyProjectiles.find((p) => !p.reflected && Math.abs(p.x - rx) < 90 && Math.abs(p.y - (r.roy.y - 18)) < 56);
        if (acorn && r.roy.barkCooldown <= 0) {
          return { right: acorn.x >= rx, left: acorn.x < rx, barkPressed: true };
        }

        const badger = r.enemies.find((e) => e.kind === 'badger' && Math.abs(e.x - rx) < 280);
        if (badger) {
          const dx = badger.x - rx;
          // 1. Wait until Badger is cleanly inside the 126px sonic ROAR range, then ROAR!
          if (badger.state !== 'stunned') {
            if (dx > 40 && dx < 122 && r.roy.barkCooldown <= 0) {
              return { right: true, barkPressed: true };
            }
            if (dx < 75 && r.roy.onGround && badgerJumpCd <= 0) {
              badgerJumpCd = 16;
              return { right: true, jump: true, jumpPressed: true };
            }
            if (!r.roy.onGround) return { ...steerX(rx, badger.x, 4), jump: r.roy.vy < 0 };
            return { right: dx > 118 };
          }
          // 2. Badger is STUNNED! Sprint & leap cleanly onto his head for Double-Stomp KO!
          if (r.roy.onGround && badgerJumpCd <= 0 && Math.abs(dx) < 135) {
            badgerJumpCd = 14;
            return { ...steerX(rx, badger.x, 6), jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround) {
            return { ...steerX(rx, badger.x, 4), jump: r.roy.vy < 0 };
          }
          return steerX(rx, badger.x, 8);
        }

        // After Badger KO -> smash Cracked Brick (col 89) with ROAR and grab Heart Steak (col 91)!
        const brick = r.bricks.find((b) => b.x > rx && b.x - rx < 115);
        if (brick && r.roy.barkCooldown <= 0) {
          return { right: true, barkPressed: true };
        }
        return { right: rx / 32 < 92.8 };
      }
    );

    // =========================================================================
    // CLIP 4A: STAGE 3 — SUNKEN BURROW: BELLY-CRAWL & CROUCH-ROAR! (4.4s = 264f)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 2, tx: 14.4, ty: 14, facing: 1, keepScore: true });
    await runClip(
      '4A SunkenBurrow',
      264,
      {
        caption: 'NEW BIOME: SUNKEN BURROW!',
        sub: 'BELLY-CRAWL & CROUCH-ROAR THROUGH CRACKED WALLS',
        fadeIn: 12,
        fadeOut: 10,
        captionStart: 8,
        captionEnd: 244,
      },
      (_i, r) => {
        const rx = r.roy.x;
        const tx = rx / 32;
        const inTunnel = tx >= 15.2 && tx <= 27.9;
        // Smash any brick ahead inside tunnel with CROUCH-ROAR!
        const brick = r.bricks.find((b) => b.x > rx && b.x - rx < 105);
        if (brick && r.roy.barkCooldown <= 0) {
          return { down: inTunnel, right: true, barkPressed: true };
        }
        // Also CROUCH-ROAR any approaching Burly Badger right at the tunnel exit so he gets stunned!
        const badger = r.enemies.find((e) => e.kind === 'badger' && Math.abs(e.x - rx) < 220);
        if (badger) {
          const dx = badger.x - rx;
          if (badger.state !== 'stunned' && dx > 25 && dx < 170 && r.roy.barkCooldown <= 0) {
            return { down: inTunnel, right: true, barkPressed: true };
          }
          if (inTunnel && badger.state !== 'stunned' && dx < 90) {
            return { down: true, left: true }; // Back up safely inside burrow until ROAR ready!
          }
          if (!inTunnel && r.roy.onGround && Math.abs(dx) < 120) {
            return { ...steerX(rx, badger.x, 8), jump: true, jumpPressed: true };
          }
          if (!inTunnel && !r.roy.onGround) {
            return { ...steerX(rx, badger.x, 4), jump: r.roy.vy < 0 };
          }
        }
        if (inTunnel) {
          return { down: true, right: true };
        }
        return { right: true };
      }
    );

    // =========================================================================
    // CLIP 4B: STAGE 3 — HOT-CHILI SUPER TURBO RAMPAGE! (4.6s = 276f)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 2, tx: 187.0, ty: 14, facing: 1, keepScore: true });
    await runClip(
      '4B ChiliTurbo',
      276,
      {
        caption: 'HOT-CHILI SUPER TURBO MODE!',
        sub: 'INVINCIBLE SPEED BLITZ THROUGH BRICKS & BADGERS',
        fadeIn: 10,
        fadeOut: 12,
        captionStart: 10,
        captionEnd: 256,
      },
      (i, r) => {
        const tx = r.roy.x / 32;
        const megaRoar = (i === 42 || i === 100) && r.roy.barkCooldown <= 0;
        if (tx >= 207.2 && tx <= 209.0 && r.roy.onGround) {
          return { right: true, jump: true, jumpPressed: true };
        }
        if (tx > 211.0 && !r.roy.onGround && r.roy.vy > 70 && r.roy.airJumpsLeft > 0) {
          return { right: true, jump: true, jumpPressed: true };
        }
        if (tx > 210.5 && r.roy.onGround) {
          return { right: true, jump: true, jumpPressed: true };
        }
        return { right: true, barkPressed: megaRoar, jump: !r.roy.onGround && r.roy.vy < 0 };
      }
    );

    // =========================================================================
    // CLIP 5A: STAGE 4 — BAKERY TOWN: 4-AWNING BONE RING + STAR BONE 1! (6.0s = 360f)
    // Stomp Cat -> trigger Golden Bone Ring -> chain ALL 4 Striped Awnings
    // (cols 19, 26, 33, 39) -> collect Ring Bones + grab STAR BONE 1 at col 45!!
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 3, tx: 10.5, ty: 14, facing: 1, keepScore: true });
    const awningCols = [19.5, 26.5, 33.5, 39.5];
    let nextAwningIdx = 0;
    let lastVy = 0;
    await runClip(
      '5A BakeryAwnings',
      360,
      {
        caption: 'NEW BIOME: BAKERY TOWN!',
        sub: 'CHAIN BOUNCY AWNINGS, BONE RINGS & STAR BONES',
        fadeIn: 12,
        fadeOut: 10,
        captionStart: 10,
        captionEnd: 340,
      },
      (_i, r) => {
        const rx = r.roy.x;
        const ry = r.roy.y;
        const tx = rx / 32;

        // Detect exact awning bounce impulse (vy suddenly jumps up strongly!)
        const justBounced = r.roy.vy < -440 && lastVy >= -120;
        lastVy = r.roy.vy;
        if (justBounced && nextAwningIdx < awningCols.length && Math.abs(tx - awningCols[nextAwningIdx]) < 2.6) {
          nextAwningIdx++;
        }

        // 1. Stomp or ROAR-stun Alley Cat at col 12!
        const cat = r.enemies.find((e) => e.kind === 'cat' && Math.abs(e.x - rx) < 140);
        if (cat && tx < 15.0) {
          const dx = cat.x - rx;
          if (cat.state !== 'stunned' && dx > 25 && dx < 110 && r.roy.barkCooldown <= 0) {
            return { right: true, barkPressed: true };
          }
          if (r.roy.onGround && dx > 0 && dx < 85) {
            return { right: true, jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround) return { ...steerX(rx, cat.x, 4), jump: r.roy.vy < 0 };
        }

        // 2. Leap straight through Golden Bone Ring (col 17.5, row 12.5) onto Awning 1 (col 19.5)!
        const ring = r.boneRings[0];
        if (ring && !ring.triggered && tx >= 14.5 && tx < 18.0) {
          if (r.roy.onGround && tx >= 15.2) {
            return { right: true, jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround && ry > ring.y + 18 && r.roy.vy > 0 && r.roy.airJumpsLeft > 0) {
            return { right: true, jump: true, jumpPressed: true };
          }
          return { right: true, jump: ry > ring.y };
        }

        // ROAR any buzzing Wasp near Roy mid-flight!
        const wasp = r.enemies.find((e) => e.kind === 'wasp' && e.x > rx - 10 && e.x - rx < 125 && Math.abs(e.y - ry) < 72);
        const barkWasp = Boolean(wasp) && r.roy.barkCooldown <= 0;

        // 3. Precision air-steering onto Awnings 1 -> 2 -> 3 -> 4!
        if (tx >= 16.5 && nextAwningIdx < awningCols.length) {
          const targetX = awningCols[nextAwningIdx] * 32;
          const distToTarget = targetX - rx;
          const steer = steerX(rx, targetX, 8);
          const needDash = !r.roy.onGround && distToTarget > 72 && r.roy.vy > -180 && r.roy.airDashReady;
          const rescue = !r.roy.onGround && ry > 12.6 * 32 && r.roy.vy > 40 && r.roy.airJumpsLeft > 0;
          return {
            ...steer,
            jump: r.roy.vy < 0 || rescue,
            jumpPressed: rescue,
            dashPressed: needDash,
            barkPressed: barkWasp,
          };
        }

        // 4. After Awning 4 launch -> soar right onto Café Terrace & grab STAR BONE 1 (col 45, row 4)!
        const star = r.collectibles.find((c) => c.kind === 'star_bone');
        if (star) {
          const needSpin = !r.roy.onGround && ry > star.y + 12 && r.roy.vy > 10 && r.roy.airJumpsLeft > 0;
          const needDash = !r.roy.onGround && Math.abs(ry - star.y) < 46 && star.x - rx > 36 && r.roy.airDashReady && r.roy.vy > -60;
          return {
            ...steerX(rx, star.x, 6),
            jump: r.roy.vy < 0 || needSpin,
            jumpPressed: needSpin,
            dashPressed: needDash,
            barkPressed: barkWasp,
          };
        }
        return { right: tx < 47, barkPressed: barkWasp };
      }
    );

    // =========================================================================
    // CLIP 5B: STAGE 4 — BARREL ALLEY: DODGE & ROAR-SMASH ROLLING BARRELS! (3.8s = 228f)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 3, tx: 63.0, ty: 13, facing: 1, keepScore: true });
    let jumpedBarrelOnce = false;
    let barrelJumpCd = 0;
    await runClip(
      '5B BarrelAlley',
      228,
      {
        caption: 'ROLLING BARRELS & ACORN SQUIRRELS!',
        sub: 'LEAP OVER OR ROAR-SMASH TUMBLING OAK BARRELS',
        fadeIn: 10,
        fadeOut: 12,
        captionStart: 8,
        captionEnd: 208,
      },
      (_i, r) => {
        const rx = r.roy.x;
        const tx = rx / 32;
        if (barrelJumpCd > 0) barrelJumpCd--;

        // 1. Detect incoming Rolling Oak Barrel early! Jump #1 cleanly, ROAR-SMASH #2!
        const barrel = r.barrels.find((b) => b.x > rx - 14 && b.x - rx < 155);
        if (barrel) {
          const dx = barrel.x - rx;
          if (!jumpedBarrelOnce && dx < 95 && r.roy.onGround && barrelJumpCd <= 0) {
            jumpedBarrelOnce = true;
            barrelJumpCd = 18;
            return { right: true, jump: true, jumpPressed: true };
          }
          if (jumpedBarrelOnce && dx > 32 && dx < 145 && r.roy.barkCooldown <= 0) {
            return { right: true, barkPressed: true };
          }
          if (dx < 82 && r.roy.onGround && barrelJumpCd <= 0) {
            barrelJumpCd = 18;
            return { right: true, jump: true, jumpPressed: true };
          }
        }

        // 2. Deflect incoming acorns!
        const acorn = r.enemyProjectiles.find((p) => !p.reflected && p.x > rx && p.x - rx < 120);
        if (acorn && r.roy.barkCooldown <= 0) return { right: true, barkPressed: true };

        // 3. ROAR-stun Cat (col 65) & flip Hedgehog (col 72) early, then cleanly jump/stomp!
        const threat = r.enemies.find((e) => (e.kind === 'cat' || e.kind === 'hedgehog') && e.x > rx - 10 && e.x - rx < 145);
        if (threat) {
          const dx = threat.x - rx;
          if (threat.state !== 'stunned' && dx > 35 && dx < 140 && r.roy.barkCooldown <= 0) {
            return { right: true, barkPressed: true };
          }
          if (r.roy.onGround && dx < 90 && barrelJumpCd <= 0) {
            barrelJumpCd = 16;
            return { right: true, jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround && threat.kind === 'cat' && Math.abs(dx) < 55) {
            return { ...steerX(rx, threat.x, 4), jump: r.roy.vy < 0 };
          }
        }

        // 4. Hop cleanly up stepped cobblestone risers at col 69 and col 76!
        if (((tx >= 67.6 && tx <= 69.2) || (tx >= 74.6 && tx <= 76.2)) && r.roy.onGround && barrelJumpCd <= 0) {
          barrelJumpCd = 14;
          return { right: true, jump: true, jumpPressed: true };
        }
        return { right: tx < 80.5, jump: !r.roy.onGround && r.roy.vy < 0 };
      }
    );

    // =========================================================================
    // CLIP 6: STAGE 5 — STARLIGHT ROOFS: UPDRAFT FLIGHT + WASP ROAR-KO + STAR BONE 1! (5.6s = 336f)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 4, tx: 11.2, ty: 14, facing: 1, keepScore: true });
    await runClip(
      '6 StarlightRoofs',
      336,
      {
        caption: 'STARLIGHT ROOFS & STEAM UPDRAFTS!',
        sub: 'SOAR INTO THE MOONLIT SKY FOR STAR BONES',
        fadeIn: 12,
        fadeOut: 14,
        captionStart: 10,
        captionEnd: 312,
      },
      (_i, r) => {
        const rx = r.roy.x;
        const ry = r.roy.y;
        const tx = rx / 32;
        const ty = ry / 32;

        // 1. ROAR-stun Cat (col 13) & Flip Hedgehog (col 16), then leap cleanly into Bone Ring + Updraft!
        const groundThreat = r.enemies.find((e) => (e.kind === 'cat' || e.kind === 'hedgehog') && e.x > rx - 6 && e.x - rx < 115);
        if (groundThreat && tx < 17.5) {
          const dx = groundThreat.x - rx;
          if (groundThreat.state !== 'stunned' && dx > 25 && dx < 110 && r.roy.barkCooldown <= 0) {
            return { right: true, barkPressed: true };
          }
          if (r.roy.onGround && dx < 72) {
            return { right: true, jump: true, jumpPressed: true };
          }
        }

        // 2. Leap through Bone Ring (col 17) into Chimney Steam Updraft (cols 19..23)!
        if (tx >= 16.5 && tx < 19.2 && r.roy.onGround) {
          return { right: true, jump: true, jumpPressed: true };
        }

        // 3. Inside updraft column (cols 19..23.5): hover/climb straight up to ty <= 5.6!
        if (tx >= 18.8 && tx <= 23.6 && ty > 5.6) {
          const wasp = r.enemies.find((e) => e.kind === 'wasp' && Math.abs(e.y - ry) < 60 && Math.abs(e.x - rx) < 130);
          return {
            ...steerX(rx, 21.3 * 32, 14),
            jump: true,
            barkPressed: Boolean(wasp) && r.roy.barkCooldown <= 0,
          };
        }

        // 4. Once high (ty <= 6.5) -> fly right directly to STAR BONE 1 (col 31, row 4)!
        const star = r.collectibles.find((c) => c.kind === 'star_bone');
        const airThreat = r.enemies.find((e) => (e.kind === 'wasp' || e.kind === 'crow') && e.x > rx - 10 && e.x - rx < 120 && Math.abs(e.y - ry) < 60);
        const barkAir = Boolean(airThreat) && r.roy.barkCooldown <= 0;
        if (star && tx >= 21.0) {
          const needSpin = !r.roy.onGround && ry > star.y + 12 && r.roy.vy > 10 && r.roy.airJumpsLeft > 0;
          const needDash = !r.roy.onGround && Math.abs(ry - star.y) < 40 && star.x - rx > 45 && r.roy.airDashReady && r.roy.vy > -60;
          if (r.roy.onGround && tx >= 24.0 && tx <= 29.5) {
            return { right: true, jump: true, jumpPressed: true, barkPressed: barkAir };
          }
          return {
            ...steerX(rx, star.x, 6),
            jump: r.roy.vy < 0 || needSpin,
            jumpPressed: needSpin,
            dashPressed: needDash,
            barkPressed: barkAir,
          };
        }
        return { right: true, jump: !r.roy.onGround && r.roy.vy < 0, barkPressed: barkAir };
      }
    );

    const bossMusicFrame = frameIdx;

    // =========================================================================
    // CLIP 7: STAGE 6 — KING RACCOON'S ROOF ZERO-DAMAGE BOSS MASTERCLASS! (7.0s = 420f)
    // ROAR rattle crown -> STOMP #1 -> deflect trash-lid projectile / dodge shockwave ->
    // ROAR rattle crown -> STOMP #2! Zero damage taken!
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 5, tx: 4.5, ty: 12, facing: 1, keepScore: true });
    let bossJumpCd = 0;
    await runClip(
      '7 KingRaccoonBoss',
      420,
      {
        caption: 'FINAL BOSS: KING RACCOON!',
        sub: 'RATTLE HIS CROWN, DEFLECT PROJECTILES & STOMP TO WIN',
        fadeIn: 14,
        fadeOut: 14,
        captionStart: 10,
        captionEnd: 396,
      },
      (_i, r) => {
        const rx = r.roy.x;
        const ry = r.roy.y;
        const boss = r.boss;
        if (bossJumpCd > 0) bossJumpCd--;
        if (!boss) return {};

        const dx = boss.x - rx;
        const dist = Math.abs(dx);
        const faceBoss = dx >= 0 ? { right: true } : { left: true };

        // 1. Priority #1: Jump cleanly over any approaching ground shockwave!
        const sw = boss.shockwaves.find((s) => Math.abs(s.x - rx) < 92 && Math.sign(s.vx) === Math.sign(rx - s.x));
        if (sw) {
          if (r.roy.onGround && bossJumpCd <= 0) {
            bossJumpCd = 16;
            return { ...faceBoss, jump: true, jumpPressed: true };
          }
          return { ...faceBoss, jump: true };
        }

        // 2. Priority #2: ROAR-DEFLECT any incoming unreflected boss trash-can lid projectile!
        const proj = boss.projectiles.find((p) => !p.reflected && Math.abs(p.x - rx) < 135 && Math.abs(p.y - (ry - 24)) < 58);
        if (proj) {
          const faceProj = proj.x >= rx ? { right: true } : { left: true };
          if (r.roy.barkCooldown <= 0) {
            return { ...faceProj, barkPressed: true };
          }
          if (r.roy.onGround && Math.abs(proj.x - rx) < 75) {
            return { ...faceProj, jump: true, jumpPressed: true };
          }
        }

        // 3. Priority #3: When King Raccoon is STUNNED, immediately leap & air-steer dead-center onto his head for a STOMP!
        if (boss.state === 'stunned' && boss.invulnTimer <= 0) {
          if (r.roy.onGround && bossJumpCd <= 0) {
            bossJumpCd = 14;
            return { ...steerX(rx, boss.x, 8), jump: true, jumpPressed: true };
          }
          if (!r.roy.onGround) {
            const needSpin = ry > boss.y - 68 && r.roy.vy > 0 && dist > 38 && r.roy.airJumpsLeft > 0;
            return { ...steerX(rx, boss.x, 4), jump: r.roy.vy < 0 || needSpin, jumpPressed: needSpin };
          }
        }

        // 4. Priority #4: If King Raccoon is hurt/invuln/jumping/slamming, keep tight ready spacing!
        if (boss.state === 'hurt' || boss.invulnTimer > 0 || boss.state === 'jump' || boss.state === 'slam') {
          const safeX = boss.x > 320 ? 220 : 420;
          if (dist < 100 && r.roy.onGround && bossJumpCd <= 0) {
            bossJumpCd = 16;
            return { ...steerX(rx, safeX, 12), jump: true, jumpPressed: true };
          }
          return steerX(rx, safeX, 14);
        }

        // 5. Priority #5: When King Raccoon is strutting/winding up, get into ROAR range and RATTLE HIS CROWN!
        if ((boss.state === 'strut' || boss.state === 'windup') && dist < 210 && dist > 74 && r.roy.barkCooldown <= 0) {
          return { ...faceBoss, barkPressed: true };
        }
        if (dist <= 74) {
          const away = dx >= 0 ? { left: true } : { right: true };
          return { ...away, jump: r.roy.onGround, jumpPressed: r.roy.onGround };
        }
        const idealX = boss.x > 320 ? boss.x - 135 : boss.x + 135;
        return steerX(rx, idealX, 14);
      }
    );

    // =========================================================================
    // CLIP 8: VICTORY CELEBRATION + ANIMATED PLAY NOW END CARD (4.5s = 270f)
    // =========================================================================
    eng.setTrailerScene({ mode: 'victory' });
    await runClip('8A Victory', 120, { fadeIn: 10, fadeOut: 8 }, () => ({}));
    await runClip('8B EndCard', 150, { fadeIn: 8, fadeOut: 22, endCard: true }, () => ({}));

    return { bossMusicFrame, report };
  }, DRY_RUN);

  console.log('\n=== TRAILER TAS SCORECARD ===');
  let totalHits = 0;
  for (const row of result.report) {
    totalHits += row.hits;
    console.log(
      `${row.label.padEnd(18)} | ${(row.frames / FPS).toFixed(1)}s | hp:${row.hp.padEnd(4)} hits:${row.hits} | KO:${row.ko} brk:${row.bricks} crt:${row.crates} dig:${row.digs} | star:${row.stars} ring:${row.ring.padEnd(5)} boss:${row.bossHp.padEnd(6)} | combo:${row.maxCombo} score:${row.score} end:(${row.endTx},${row.endTy})`
    );
  }
  console.log(`TOTAL HITS TAKEN ACROSS ENTIRE TRAILER: ${totalHits}\n`);

  if (ff) {
    ff.stdin.end();
    await new Promise((resolve, reject) => {
      ff.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg encode exited ${code}:\n${ffStderr.slice(-1200)}`));
      });
    });
  }

  await browser.close();
  server.close();

  if (DRY_RUN) {
    console.log('[trailer] Dry-run complete!');
    return;
  }

  const totalSec = totalFrames / FPS;
  const bossSec = result.bossMusicFrame / FPS;
  const advBg = path.join(ROOT, 'public/assets/audio/adventure_bgm.mp3');
  const bossBg = path.join(ROOT, 'public/assets/audio/boss_bgm.mp3');
  const fadeOutStart = Math.max(0, totalSec - 1.6);

  console.log('[trailer] Muxing chiptune adventure + boss soundtrack...');
  await runCmd('ffmpeg', [
    '-y',
    '-i', RAW_MP4,
    '-stream_loop', '-1', '-i', advBg,
    '-stream_loop', '-1', '-i', bossBg,
    '-filter_complex',
    `[1:a]atrim=0:${(bossSec + 0.5).toFixed(3)},asetpts=PTS-STARTPTS,volume=0.82[a1];` +
    `[2:a]atrim=0:${(totalSec - bossSec + 0.8).toFixed(3)},asetpts=PTS-STARTPTS,volume=0.88[a2];` +
    `[a1][a2]acrossfade=d=0.55:c1=tri:c2=tri,atrim=0:${totalSec.toFixed(3)},afade=t=in:st=0:d=0.35,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.6[aout]`,
    '-map', '0:v:0',
    '-map', '[aout]',
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    '-shortest',
    OUT_MP4,
  ]);

  const stat = fs.statSync(OUT_MP4);
  console.log(`[trailer] SUCCESS! Wrote ${OUT_MP4} (${(stat.size / (1024 * 1024)).toFixed(2)} MB, ${W}x${H} @ ${FPS}fps, ${totalSec.toFixed(1)}s)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
