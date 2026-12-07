# Roaring Roy

A native **640×480 hard-pixel 2D platformer** starring **Roy**, a spotted dapple dachshund on a 6-stage, 5-biome adventure to recover his stolen bones and dethrone **King Raccoon**.

> Watch the 640×480 @ 60fps gameplay showcase: [`roaring-roy-trailer.mp4`](./roaring-roy-trailer.mp4)

## Highlights

- **True 640×480 Hard-Pixel Presentation**: Integer-snapped nearest-neighbor rendering (`imageSmoothingEnabled = false`), custom 5×7 hard-pixel bitmap font, atmospheric parallax depth veils, and pre-baked crisp sprite silhouettes & rim highlights.
- **Full Dachshund Move Set (13 Animations)**: Run, Jump, Spin Double-Jump, Wall-Jump, Air Dash, **Animated Belly-Crawl** through 1-tile burrows, **Sonic ROAR**, **Crouch-Roar**, **Dachshund Dig** on sparkling mounds, Pounce, and an ecstatic ear-flapping **Victory Dance**.
- **6 Stages Across 5 Biomes (65+ Screens of Platforming)**:
  1. **Sunny Backyard** (`245×18`) — Dig mounds, belly-crawl tunnels, cracked-brick vaults, bell-switch gates, canopy vs. burrow split routes, and rolling barrel orchards.
  2. **Maple Hollow** (`255×18`) — Giant bouncy mushrooms, physics see-saws, swinging pendulums, timed golden bone rings, and hollow-tree wall-jump shafts.
  3. **Sunken Burrow** (`265×18`) — Subterranean crystal caverns, crouch-roar burrow corridors, chained ceiling pendulums, and Hot-Chili Super Turbo rampages.
  4. **Bakery Town** (`265×18`) — Cozy European cobblestone market with chained bouncy striped shop awnings, rolling oak barrels, cellar crawls, and canal drawbridges.
  5. **Starlight Roofs** (`275×18`) — Moonlit rooftop chimney steam updrafts, clockwork pendulums, locked attic burrows, and a belltower ascent.
  6. **King Raccoon's Roof** (`20×15`) — 3-phase final boss duel with crown-rattling roars, projectile deflection, supply dig mound, and Hot-Chili finale.
- **7 Distinct Enemies + Final Boss**: Alley Cat, Spiky Hedgehog, Swooping Crow, Acorn Squirrel (roar-deflectable acorns), Burly Badger (armored tunnel charger), Buzzing Garden Wasp, Garden Frog, and King Raccoon.
- **Chiptune Soundtrack & Procedural Web Audio SFX**: Custom Adventure & Boss BGM loops paired with real-time Web Audio effects.

## Controls

| Action | Keys | Gamepad |
| :--- | :--- | :--- |
| Move | `←` `→` or `A` `D` | Left Stick / D-Pad |
| Jump & Spin Double-Jump | `Space`, `Z`, `↑`, or `W` | `A` / Cross |
| Belly-Crawl (Crouch + Move) | Hold `↓` or `S` | Stick Down / D-Pad Down |
| Sonic ROAR / Crouch-Roar | `X`, `J`, or `E` | `X` / Square |
| Pounce / Dig Mound / Back | `C` or `K` | `B` / Circle |
| Air Dash | `Shift` or `L` | `Y` / Triangle / `LB` / `RB` / `LT` / `RT` |
| Pause / Restart / Mute / Fullscreen | `Esc` or `P` / `R` / `M` / `F` | `Start` / `Select` |

> Plug-and-play controller support works across Xbox, PlayStation (DualSense / DualShock), Nintendo Switch Pro, 8BitDo, and generic USB/Bluetooth gamepads — with automatic button prompts, multi-slot detection, dual-rumble haptics, and auto-pause on disconnect.

## Running Locally

```bash
npm install
npm run dev
```

Open http://127.0.0.1:5173/ in your browser.

### Build & Trailer Export

```bash
npm run build     # Type-check & production bundle into dist/
npm run preview   # Preview production build
npm run trailer   # Re-render 640x480 @ 60fps showcase video (requires Chrome + ffmpeg)
```

## Credits

- Built with TypeScript, HTML5 Canvas 2D, Web Audio API, and Vite.
- Pixel-art environments, enemy/boss sprites, extra dachshund animations, props, items, and chiptune BGM created via [Scenario](https://www.scenario.com/).
