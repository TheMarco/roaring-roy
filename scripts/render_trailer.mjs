#!/usr/bin/env node
/**
 * Renders an exact 640x480 @ 60fps hard-pixel gameplay showcase trailer
 * (`roaring-roy-trailer.mp4`) directly from the live Roaring Roy canvas,
 * featuring choreographed live gameplay across all 6 stages, all new animations
 * (belly-crawl, crouch-roar, dig, victory dance), new enemies, gizmos, Hot-Chili
 * Turbo mode, King Raccoon boss fight, and muxed chiptune BGM tracks!
 *
 * Usage:
 *   npm run build
 *   npx --yes -p playwright-core node scripts/render_trailer.mjs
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

  // 1. Spawn ffmpeg to encode exact 640x480 @ 60fps raw RGBA frames -> crisp lossless-like H.264
  const ff = spawn(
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

  let ffStderr = '';
  ff.stderr.on('data', (d) => (ffStderr += d.toString()));

  let totalFrames = 0;
  const writeFrame = (buf) =>
    new Promise((resolve, reject) => {
      if (buf.length !== W * H * 4) {
        reject(new Error(`Unexpected frame size ${buf.length}`));
        return;
      }
      totalFrames++;
      if (!ff.stdin.write(buf)) {
        ff.stdin.once('drain', resolve);
      } else {
        resolve();
      }
    });

  // 2. Ephemeral local HTTP server serving dist/ + POST /frame binary receiver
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
  console.log(`[trailer] Serving dist/ at ${url}`);

  // 3. Launch headless Chrome pointing to our local server
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox', '--autoplay-policy=no-user-gesture-required'],
  });

  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  page.on('pageerror', (e) => console.error('[pageerror]', e));
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  // Wait until all game assets have loaded and mode === 'title'
  await page.waitForFunction(() => {
    const eng = window.__ROARING_ROY__;
    return eng && eng.getDebugState().mode === 'title';
  }, { timeout: 25000 });

  console.log('[trailer] Game loaded! Starting choreographed 640x480 @ 60fps capture...');

  // 4. Execute choreographed multi-stage gameplay showcase inside the browser!
  const bossStartFrame = await page.evaluate(async () => {
    const eng = window.__ROARING_ROY__;
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    eng.setManualStepMode(true);

    let frameIdx = 0;
    const capture = async () => {
      const img = ctx.getImageData(0, 0, 640, 480);
      const res = await fetch('/frame', {
        method: 'POST',
        body: img.data,
      });
      if (!res.ok) throw new Error('Frame upload failed');
      frameIdx++;
    };

    /** Run `n` frames using `inputFn(i, state)` with optional fade-in/fade-out and caption ribbon. */
    const runClip = async (n, opts, inputFn) => {
      const fadeIn = opts.fadeIn ?? 14;
      const fadeOut = opts.fadeOut ?? 14;
      const captionStart = opts.captionStart ?? 16;
      const captionEnd = opts.captionEnd ?? n - 24;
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

        const st = eng.getDebugState();
        const inp = inputFn ? inputFn(i, st) : {};
        eng.stepManual(inp);
        await capture();
      }
      eng.setTrailerOverlay({});
    };

    // =========================================================================
    // CLIP 1: TITLE SCREEN & 6-STAGE SELECT (4.4s = 264 frames)
    // =========================================================================
    eng.setTrailerScene({ mode: 'title', stageSelectOpen: false, titleCursor: 0 });
    await runClip(126, { fadeIn: 18, fadeOut: 0 }, (i) => {
      if (i === 95) return { downPressed: true };
      return {};
    });
    eng.setTrailerScene({ mode: 'title', stageSelectOpen: true, titleCursor: 0 });
    await runClip(138, { fadeIn: 0, fadeOut: 14 }, (i) => {
      if (i === 24 || i === 44 || i === 64 || i === 84 || i === 104) {
        return { downPressed: true };
      }
      return {};
    });

    // =========================================================================
    // CLIP 2: STAGE 1 — SUNNY BACKYARD: DIG, CRATE, BELLY-CRAWL & ROAR (9.2s = 552 frames)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 0, tx: 3.5, ty: 14, facing: 1, keepScore: false });
    let dugMound = false;
    let digWait = 0;
    let smashedCrate = false;
    let roaredCat = false;
    let jumpedAfterRoar = false;
    await runClip(
      552,
      {
        caption: 'DIG, BELLY-CRAWL & ROAR!',
        sub: 'SUNNY BACKYARD  |  4 NEW DACHSHUND ANIMATIONS',
        fadeIn: 14,
        fadeOut: 14,
        captionStart: 12,
        captionEnd: 240,
      },
      (i, st) => {
        const tx = st.royX / 32;
        // 1. Walk to Dig Mound at col 8 and DIG!
        if (!dugMound) {
          if (tx < 7.8) return { right: true };
          dugMound = true;
          digWait = 46;
          return { pouncePressed: true }; // Triggers dog_dig!
        }
        if (digWait > 0) {
          digWait--;
          if (digWait < 12) return { right: true };
          return {};
        }
        // 2. Sprint right & pounce-smash Crate at col 13!
        if (!smashedCrate && tx >= 11.4 && tx < 13.6) {
          smashedCrate = true;
          return { right: true, pouncePressed: true };
        }
        // 3. Belly-crawl through the 1-tile tunnel (cols 18..25)!
        if (tx >= 16.4 && tx <= 25.8) {
          return { down: true, right: true };
        }
        // 4. Emerge and ROAR at Alley Cat (col 29) then Spin-Stomp it!
        if (!roaredCat && tx >= 26.8) {
          roaredCat = true;
          return { right: true, barkPressed: true };
        }
        if (roaredCat && !jumpedAfterRoar && tx >= 28.0) {
          jumpedAfterRoar = true;
          return { right: true, jump: true, jumpPressed: true };
        }
        // 5. Leap cleanly over creek pit (cols 40..43) & spin double-jump!
        if (tx >= 38.4 && tx <= 40.5) {
          return { right: true, jump: true, jumpPressed: tx < 39.0 };
        }
        if (tx > 40.5 && tx < 43.2) {
          return { right: true, jump: true, jumpPressed: i % 16 === 0 };
        }
        if (tx >= 31.2 && tx <= 31.7) {
          return { right: true, jump: true, jumpPressed: true };
        }
        return { right: true };
      }
    );

    // =========================================================================
    // CLIP 3: STAGE 2 — MAPLE HOLLOW: MUSHROOMS, SEE-SAW & BURLY BADGER (7.5s = 450 frames)
    // =========================================================================
    // Part 3A: Giant Bouncy Mushroom -> Physics See-Saw over Briars!
    eng.setTrailerScene({ stageIndex: 1, tx: 19.5, ty: 14, facing: 1, keepScore: true });
    let hoppedSeeSaw = false;
    await runClip(
      235,
      {
        caption: 'PHYSICS SEE-SAWS & MUSHROOMS!',
        sub: 'MAPLE HOLLOW  |  AUTUMN GAUNTLET',
        fadeIn: 12,
        fadeOut: 10,
        captionStart: 10,
        captionEnd: 215,
      },
      (i, st) => {
        const tx = st.royX / 32;
        if (tx < 22.8) return { right: true };
        // Wait while bouncing off mushroom onto seesaw (col 28)
        if (tx >= 28.2 && !hoppedSeeSaw) {
          hoppedSeeSaw = true;
          return { right: true, jump: true, jumpPressed: true };
        }
        if (tx >= 32.5 && tx < 34.5) return { right: true, barkPressed: i % 35 === 0 };
        return { right: true };
      }
    );

    // Part 3B: Burly Badger charge -> ROAR stun -> Spin-Stomp -> Brick smash!
    eng.setTrailerScene({ stageIndex: 1, tx: 77.2, ty: 14, facing: 1, keepScore: true });
    let stunnedBadger = false;
    let stompFrame = -1;
    let smashedS2Brick = false;
    await runClip(
      215,
      {
        caption: 'NEW ENEMY: BURLY BADGER!',
        sub: 'STUN ARMORED CHARGERS WITH YOUR SONIC ROAR',
        fadeIn: 10,
        fadeOut: 12,
        captionStart: 10,
        captionEnd: 195,
      },
      (i, st) => {
        const tx = st.royX / 32;
        if (!stunnedBadger && tx >= 79.0) {
          stunnedBadger = true;
          stompFrame = i + 10;
          return { right: true, barkPressed: true };
        }
        if (stunnedBadger && i === stompFrame) {
          return { right: true, jump: true, jumpPressed: true };
        }
        if (tx >= 86.2 && !smashedS2Brick) {
          smashedS2Brick = true;
          return { right: true, barkPressed: true };
        }
        return { right: tx < 93.0, jump: stunnedBadger && i > stompFrame && i < stompFrame + 22 };
      }
    );

    // =========================================================================
    // CLIP 4: STAGE 3 — SUNKEN BURROW: CROUCH-ROAR & HOT-CHILI TURBO! (8.2s = 492 frames)
    // =========================================================================
    // Part 4A: Crystal Caverns belly-crawl + CROUCH-ROAR shattering brick wall!
    eng.setTrailerScene({ stageIndex: 2, tx: 14.0, ty: 14, facing: 1, keepScore: true });
    let crouchRoared1 = false;
    let crouchRoared2 = false;
    await runClip(
      240,
      {
        caption: 'NEW BIOME: SUNKEN BURROW!',
        sub: 'BELLY-CRAWL & CROUCH-ROAR THROUGH CRACKED WALLS',
        fadeIn: 12,
        fadeOut: 10,
        captionStart: 10,
        captionEnd: 220,
      },
      (_i, st) => {
        const tx = st.royX / 32;
        if (tx >= 19.3 && !crouchRoared1) {
          crouchRoared1 = true;
          return { down: true, right: true, barkPressed: true };
        }
        if (tx >= 25.0 && !crouchRoared2) {
          crouchRoared2 = true;
          return { down: true, right: true, barkPressed: true };
        }
        if (tx >= 15.0 && tx <= 28.2) {
          return { down: true, right: true };
        }
        return { right: true };
      }
    );

    // Part 4B: HOT CHILI SUPER TURBO RAMPAGE through Bricks & Badgers!
    eng.setTrailerScene({ stageIndex: 2, tx: 185.0, ty: 14, facing: 1, keepScore: true });
    await runClip(
      252,
      {
        caption: 'HOT-CHILI SUPER TURBO MODE!',
        sub: 'SMASH STRAIGHT THROUGH BRICKS, BADGERS & SPIKES',
        fadeIn: 10,
        fadeOut: 12,
        captionStart: 12,
        captionEnd: 234,
      },
      (i, st) => {
        const tx = st.royX / 32;
        const bark = i === 65 || i === 125;
        const jmp = tx >= 206.5 && tx < 207.8;
        return { right: true, barkPressed: bark, jump: jmp || tx >= 207.0, jumpPressed: jmp };
      }
    );

    // =========================================================================
    // CLIP 5: STAGE 4 — BAKERY TOWN: STRIPED AWNINGS, BONE RING & BARRELS! (8.0s = 480 frames)
    // =========================================================================
    // Part 5A: Golden Bone Ring + 3 Chained Striped Shop Awnings!
    eng.setTrailerScene({ stageIndex: 3, tx: 12.8, ty: 14, facing: 1, keepScore: true });
    let ringJump = false;
    await runClip(
      260,
      {
        caption: 'NEW BIOME: BAKERY TOWN!',
        sub: 'CHAIN BOUNCY AWNINGS & TIMED GOLDEN BONE RINGS',
        fadeIn: 12,
        fadeOut: 10,
        captionStart: 10,
        captionEnd: 240,
      },
      (i, st) => {
        const tx = st.royX / 32;
        if (!ringJump && tx >= 15.2) {
          ringJump = true;
          return { right: true, jump: true, jumpPressed: true };
        }
        // Subtle mid-air adjustments to keep chaining awnings cleanly across the plaza!
        const dash = i === 155;
        return { right: true, jump: i > 40 && i < 180, dashPressed: dash };
      }
    );

    // Part 5B: Barrel Alley — Rolling Oak Barrels & Acorn Squirrels!
    eng.setTrailerScene({ stageIndex: 3, tx: 65.5, ty: 13, facing: 1, keepScore: true });
    await runClip(
      220,
      {
        caption: 'ROLLING BARRELS & ACORN SQUIRRELS!',
        sub: 'JUMP OR ROAR-SMASH TUMBLING OAK BARRELS',
        fadeIn: 10,
        fadeOut: 12,
        captionStart: 10,
        captionEnd: 200,
      },
      (i, st) => {
        const tx = st.royX / 32;
        const jmp = i === 32 || i === 98 || (tx > 68 && tx < 69.2) || (tx > 75 && tx < 76.2);
        const bark = i === 60 || i === 128 || i === 172;
        return { right: i > 15 && tx < 80, jump: jmp, jumpPressed: jmp, barkPressed: bark };
      }
    );

    // =========================================================================
    // CLIP 6: STAGE 5 — STARLIGHT ROOFS: CHIMNEY STEAM UPDRAFTS! (6.0s = 360 frames)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 4, tx: 14.2, ty: 14, facing: 1, keepScore: true });
    let jumpedIntoUpdraft = false;
    let airDashed = false;
    await runClip(
      360,
      {
        caption: 'STARLIGHT ROOFS & STEAM UPDRAFTS!',
        sub: '65+ SCREENS OF MULTI-ACT PLATFORMING',
        fadeIn: 12,
        fadeOut: 16,
        captionStart: 12,
        captionEnd: 335,
      },
      (i, st) => {
        const tx = st.royX / 32;
        const ty = st.royY / 32;
        if (!jumpedIntoUpdraft && tx >= 17.0) {
          jumpedIntoUpdraft = true;
          return { right: true, jump: true, jumpPressed: true };
        }
        // Ride updraft high, then glide right onto upper roof ledges & dash!
        if (tx >= 19.0 && tx <= 23.2 && ty > 6.5) {
          return { right: tx < 21.0, jump: true };
        }
        if (!airDashed && tx >= 27.5 && i > 180) {
          airDashed = true;
          return { right: true, dashPressed: true };
        }
        const roar = i === 150 || i === 250;
        const spin = i === 210;
        return { right: true, jump: ty > 9.5 || spin, jumpPressed: spin, barkPressed: roar };
      }
    );

    // Record exact frame index where Boss Showdown music crossfade starts!
    const bossMusicFrame = frameIdx;

    // =========================================================================
    // CLIP 7: STAGE 6 — KING RACCOON BOSS DUEL + VICTORY DANCE + END CARD (9.5s = 570 frames)
    // =========================================================================
    eng.setTrailerScene({ stageIndex: 5, tx: 4.5, ty: 12, facing: 1, keepScore: true });
    await runClip(
      290,
      {
        caption: 'FINAL BOSS: KING RACCOON!',
        sub: 'RATTLE HIS CROWN, DEFLECT PROJECTILES & STOMP TO WIN',
        fadeIn: 14,
        fadeOut: 14,
        captionStart: 10,
        captionEnd: 270,
      },
      (i, st) => {
        const tx = st.royX / 32;
        // 1. Run to center dig mound (col 8), ROAR to rattle King Raccoon's crown!
        if (i < 34) return { right: tx < 8.4 };
        if (i === 34) return { right: true, barkPressed: true };
        // 2. Leap right and spin-stomp stunned King Raccoon!
        if (i >= 46 && i < 82) return { right: tx < 14.5, jump: true, jumpPressed: i === 46 || i === 62 };
        // 3. Retreat cleanly left onto spring pad & bounce up onto the high roof ledge!
        if (i >= 82 && i < 125) return { left: tx > 2.2 };
        if (i >= 125 && i < 160) return { right: tx < 8.0, jump: i === 130, jumpPressed: i === 130 };
        // 4. Fire dramatic second ROAR from mid-arena & spring leap over shockwave!
        if (i === 162) return { right: true, barkPressed: true };
        if (i >= 175 && i < 215) return { right: tx < 13.0, jump: i === 182 || i === 196, jumpPressed: i === 182 || i === 196 };
        if (i >= 215 && i < 250) return { left: tx > 6.5 };
        if (i === 252) return { right: true, barkPressed: true };
        return { right: tx < 9.5 };
      }
    );

    // Victory Celebration Screen showing Roy's ecstatic `dog_victory` ear-flap dance!
    eng.setTrailerScene({ mode: 'victory' });
    await runClip(135, { fadeIn: 12, fadeOut: 8 }, () => ({}));

    // Final Punchy Pixel End Card ("ROARING ROY — PLAY NOW!")
    await runClip(150, { fadeIn: 8, fadeOut: 22, endCard: true }, () => ({}));

    return bossMusicFrame;
  });

  console.log(`[trailer] Captured ${totalFrames} crisp 640x480 frames (${(totalFrames / FPS).toFixed(2)}s). Boss cut at ${(bossStartFrame / FPS).toFixed(2)}s.`);

  // 5. Close ffmpeg stdin and wait for video encoding to finish
  ff.stdin.end();
  await new Promise((resolve, reject) => {
    ff.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg encode exited ${code}:\n${ffStderr.slice(-1200)}`));
    });
  });

  await browser.close();
  server.close();

  // 6. Mux real Scenario chiptune BGM (adventure_bgm.mp3 -> seamless crossfade -> boss_bgm.mp3)!
  const totalSec = totalFrames / FPS;
  const bossSec = bossStartFrame / FPS;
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
