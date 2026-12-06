import type { InputSnapshot } from './input';
import type { Afterimage, Rect, SeeSaw } from './types';
import { GameWorld, overlaps } from './world';

export type RoyVisualState =
  | {
      kind: 'cycle';
      name:
        | 'idle'
        | 'walk'
        | 'run'
        | 'crouch'
        | 'crawl'
        | 'crouch_bark'
        | 'bark'
        | 'pounce'
        | 'dig'
        | 'victory'
        | 'hurt'
        | 'death'
        | 'spin';
      time: number;
    }
  | { kind: 'pose'; name: 'jump' | 'rise' | 'fall' | 'land' | 'crouch_hold' | 'wall' | 'dash' };

export const ROY_STAND_W = 28;
export const ROY_STAND_H = 34; // Tall enough that 1-tile (32px) burrow requires belly-crawl!
export const ROY_CROUCH_W = 30;
export const ROY_CROUCH_H = 20;

export class RoyPlayer {
  public x = 96;
  public y = 384;
  public vx = 0;
  public vy = 0;
  public facing: 1 | -1 = 1;

  public hp = 5;
  public maxHp = 5;
  public invulnTimer = 0;
  public alive = true;
  public deathTimer = 0;

  public onGround = false;
  public wallDir: -1 | 0 | 1 = 0;
  public crouching = false;
  public crouchAnimTimer = 0;
  public crawlPhase = 0;

  public coyoteTimer = 0;
  public jumpBufferTimer = 0;
  public airJumpsLeft = 1;
  public airDashReady = true;

  public dashTimer = 0;
  public dashCooldown = 0;
  public barkTimer = 0;
  public barkWhileCrouched = false;
  public barkCooldown = 0;
  public barkMaxCooldown = 0.52;
  public pounceTimer = 0;
  public pounceCooldown = 0;
  public digTimer = 0;
  public chiliTimer = 0;
  public hurtTimer = 0;
  public landTimer = 0;
  public spinTimer = 0;
  public dropThroughTimer = 0;

  public animTime = 0;
  public stepDustTimer = 0;
  public afterimageTimer = 0;
  public platformCarryVx = 0;
  public platformCarryVy = 0;
  public ridingSeeSaw: SeeSaw | null = null;

  public checkpointX = 96;
  public checkpointY = 384;

  public reset(x: number, y: number, fullHeal = true) {
    this.x = x;
    this.y = y;
    this.checkpointX = x;
    this.checkpointY = y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    if (fullHeal) this.hp = this.maxHp;
    this.alive = true;
    this.deathTimer = 0;
    this.invulnTimer = 0;
    this.onGround = false;
    this.wallDir = 0;
    this.crouching = false;
    this.crouchAnimTimer = 0;
    this.crawlPhase = 0;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.airJumpsLeft = 1;
    this.airDashReady = true;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.barkTimer = 0;
    this.barkWhileCrouched = false;
    this.barkCooldown = 0;
    this.pounceTimer = 0;
    this.pounceCooldown = 0;
    this.digTimer = 0;
    this.chiliTimer = 0;
    this.hurtTimer = 0;
    this.landTimer = 0;
    this.spinTimer = 0;
    this.dropThroughTimer = 0;
    this.ridingSeeSaw = null;
    this.animTime = 0;
  }

  public getHitbox(): Rect {
    const w = this.crouching ? ROY_CROUCH_W : ROY_STAND_W;
    const h = this.crouching ? ROY_CROUCH_H : ROY_STAND_H;
    return { x: this.x - w / 2, y: this.y - h, w, h };
  }

  public getStandingBoxAt(x: number, y: number): Rect {
    return { x: x - ROY_STAND_W / 2, y: y - ROY_STAND_H, w: ROY_STAND_W, h: ROY_STAND_H };
  }

  public getAttackBox(): Rect | null {
    if (this.chiliTimer > 0 && Math.abs(this.vx) > 150) {
      return {
        x: this.x - 24,
        y: this.y - 34,
        w: 48,
        h: 34,
      };
    }
    if (this.pounceTimer > 0.08 && this.pounceTimer < 0.44) {
      return {
        x: this.facing === 1 ? this.x - 4 : this.x - 46,
        y: this.y - 34,
        w: 50,
        h: 34,
      };
    }
    if (this.dashTimer > 0) {
      return {
        x: this.facing === 1 ? this.x - 6 : this.x - 40,
        y: this.y - 30,
        w: 46,
        h: 28,
      };
    }
    return null;
  }

  public canStandUp(world: GameWorld): boolean {
    const box = this.getStandingBoxAt(this.x, this.y);
    const check = { x: box.x + 2, y: box.y, w: box.w - 4, h: box.h - 2 };
    const solids = world.getSolidRects(check);
    return !solids.some((s) => overlaps(check, s));
  }

  public startDig() {
    this.digTimer = 0.56;
    this.vx = 0;
    this.crouching = false;
    this.pounceTimer = 0;
    this.dashTimer = 0;
  }

  public update(
    dt: number,
    input: InputSnapshot,
    world: GameWorld,
    callbacks: {
      onJump: (kind: 'jump' | 'spin' | 'wall') => void;
      onLand: () => void;
      onDash: () => void;
      onBark: (x: number, y: number, facing: 1 | -1, superCharged: boolean) => void;
      onPounce: () => void;
      onTryDig: () => boolean;
      onDust: (x: number, y: number, count: number, color?: string) => void;
      onAfterimage: (img: Afterimage) => void;
    }
  ) {
    this.animTime += dt;

    if (!this.alive) {
      this.deathTimer += dt;
      this.vy = Math.min(620, this.vy + 1100 * dt);
      this.vx *= 0.92;
      this.moveAndCollide(dt, world, false);
      return;
    }

    // Active Digging lock (short snappy dachshund dig animation!)
    if (this.digTimer > 0) {
      this.digTimer = Math.max(0, this.digTimer - dt);
      this.vx *= 0.8;
      this.stepDustTimer -= dt;
      if (this.stepDustTimer <= 0) {
        this.stepDustTimer = 0.08;
        callbacks.onDust(this.x - this.facing * 10, this.y - 2, 3, '#a66b38');
      }
      this.moveAndCollide(dt, world, true);
      return;
    }

    // Timers
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.barkCooldown > 0) this.barkCooldown = Math.max(0, this.barkCooldown - dt);
    if (this.pounceCooldown > 0) this.pounceCooldown = Math.max(0, this.pounceCooldown - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);
    if (this.spinTimer > 0) this.spinTimer = Math.max(0, this.spinTimer - dt);
    if (this.dropThroughTimer > 0) this.dropThroughTimer = Math.max(0, this.dropThroughTimer - dt);
    if (this.barkTimer > 0) this.barkTimer = Math.max(0, this.barkTimer - dt);
    if (this.pounceTimer > 0) this.pounceTimer = Math.max(0, this.pounceTimer - dt);
    if (this.chiliTimer > 0) this.chiliTimer = Math.max(0, this.chiliTimer - dt);

    const isSuper = this.chiliTimer > 0;
    const wasOnGround = this.onGround;

    if (this.onGround) {
      this.coyoteTimer = 0.11;
      this.airJumpsLeft = 1;
      this.airDashReady = true;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (input.jumpPressed) {
      this.jumpBufferTimer = 0.12;
    } else {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }

    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Check Digging on a sparkling Dig Mound (Down + Pounce or Pounce while standing directly on a mound!)
    if (this.onGround && (input.pouncePressed || (input.down && input.barkPressed))) {
      if (callbacks.onTryDig()) {
        return;
      }
    }

    // Crouch / Animated Belly-Crawl logic!
    const wantsCrouch = input.down && this.onGround && this.dashTimer <= 0 && this.pounceTimer <= 0;
    if (wantsCrouch) {
      if (!this.crouching) {
        this.crouching = true;
        this.crouchAnimTimer = 0;
      } else {
        this.crouchAnimTimer += dt;
      }
    } else if (this.crouching) {
      if (this.canStandUp(world)) {
        this.crouching = false;
      } else {
        this.crouchAnimTimer += dt;
      }
    }

    // Trigger ROAR (Bark — supports BOTH standing Bark AND adorable Crouch-Bark!)
    if (input.barkPressed && this.barkCooldown <= 0 && this.hurtTimer <= 0 && this.dashTimer <= 0) {
      this.barkTimer = 0.36;
      this.barkWhileCrouched = this.crouching;
      this.barkCooldown = isSuper ? 0.34 : this.barkMaxCooldown;
      if (this.onGround && !this.crouching) {
        this.vx *= 0.35;
      }
      const roarY = this.crouching ? this.y - 12 : this.y - 20;
      callbacks.onBark(this.x + this.facing * 20, roarY, this.facing, isSuper);
    }

    // Trigger POUNCE Attack
    if (input.pouncePressed && this.pounceCooldown <= 0 && this.hurtTimer <= 0 && this.dashTimer <= 0 && !this.crouching) {
      this.pounceTimer = 0.46;
      this.pounceCooldown = 0.54;
      if (moveDir !== 0) this.facing = moveDir as 1 | -1;
      this.vx = this.facing * (isSuper ? 335 : 280);
      this.vy = this.onGround ? -245 : Math.min(this.vy, -120);
      this.onGround = false;
      callbacks.onPounce();
      callbacks.onDust(this.x, this.y, 6, '#f6d88b');
    }

    // Trigger SAUSAGE ROCKET DASH (even while crouched -> low tunnel speed-slide!)
    if (input.dashPressed && this.dashCooldown <= 0 && this.airDashReady && this.hurtTimer <= 0) {
      this.dashTimer = 0.17;
      this.dashCooldown = isSuper ? 0.25 : 0.36;
      if (!this.onGround) this.airDashReady = false;
      if (moveDir !== 0) this.facing = moveDir as 1 | -1;
      this.vx = this.facing * (isSuper ? 510 : 445);
      this.vy = 0;
      this.pounceTimer = 0;
      this.spinTimer = 0;
      callbacks.onDash();
      callbacks.onDust(this.x, this.y - 10, 8, isSuper ? '#ff7b24' : '#fff2b2');
    }

    // Active Dash motion
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.vx = this.facing * (isSuper ? 510 : 445);
      this.vy = 0;
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.032;
        callbacks.onAfterimage({
          x: this.x,
          y: this.y,
          facing: this.facing,
          pose: isSuper ? 'chili' : 'dash',
          life: 0.16,
          maxLife: 0.16,
        });
      }
      if (this.dashTimer <= 0) {
        this.vx = this.facing * (isSuper ? 235 : 185);
      }
    } else if (this.hurtTimer > 0) {
      this.vy = Math.min(620, this.vy + 1150 * dt);
      this.vx *= Math.pow(0.25, dt);
    } else {
      if (moveDir !== 0 && this.pounceTimer <= 0.18) {
        this.facing = moveDir as 1 | -1;
      }

      const maxSpeed = this.crouching ? (isSuper ? 148 : 112) : (isSuper ? 272 : 212);
      const accel = this.onGround ? (this.crouching ? 960 : 1900) : 1320;
      const friction = this.onGround ? 1750 : 280;

      if (this.pounceTimer > 0.22) {
        this.vx *= Math.pow(0.75, dt);
      } else if (moveDir !== 0) {
        const target = moveDir * maxSpeed;
        if (this.vx < target) this.vx = Math.min(target, this.vx + accel * dt);
        else this.vx = Math.max(target, this.vx - accel * dt);
      } else {
        if (Math.abs(this.vx) <= friction * dt) this.vx = 0;
        else this.vx -= Math.sign(this.vx) * friction * dt;
      }

      // Advance belly-crawl animation proportional to horizontal crawl speed!
      if (this.crouching && Math.abs(this.vx) > 8) {
        this.crawlPhase += dt * (Math.abs(this.vx) / 78);
        this.stepDustTimer -= dt;
        if (this.stepDustTimer <= 0) {
          this.stepDustTimer = 0.24;
          callbacks.onDust(this.x - this.facing * 14, this.y, 2, '#d8cba8');
        }
      }

      // Drop through one-way platforms when holding Down + Jump on ground
      const tryingDrop = input.down && input.jumpPressed && this.onGround && !this.ridingSeeSaw;
      let droppedThrough = false;
      if (tryingDrop) {
        const feetCheck = { x: this.x - 10, y: this.y + 1, w: 20, h: 4 };
        const onSolid = world.getSolidRects(feetCheck).length > 0;
        if (!onSolid) {
          this.dropThroughTimer = 0.22;
          this.y += 4;
          this.vy = 60;
          this.onGround = false;
          this.coyoteTimer = 0;
          this.jumpBufferTimer = 0;
          droppedThrough = true;
        }
      }

      // Jump / Wall-Jump / Air-Spin Double Jump
      if (!droppedThrough && this.jumpBufferTimer > 0) {
        if (this.coyoteTimer > 0 && (!this.crouching || this.canStandUp(world))) {
          this.crouching = false;
          // Extra launch boost when jumping off the rising end of a physical See-Saw!
          let seeSawBoost = 0;
          if (this.ridingSeeSaw) {
            const lever = (this.x - this.ridingSeeSaw.cx) / this.ridingSeeSaw.halfW;
            const endRise = Math.max(0, -lever * this.ridingSeeSaw.angle) * 280;
            seeSawBoost = Math.min(95, endRise);
          }
          this.vy = -(isSuper ? 478 : 444) - seeSawBoost;
          this.onGround = false;
          this.ridingSeeSaw = null;
          this.coyoteTimer = 0;
          this.jumpBufferTimer = 0;
          this.pounceTimer = 0;
          callbacks.onJump('jump');
          callbacks.onDust(this.x, this.y, 5, '#e8dec6');
        } else if (!this.onGround && this.wallDir !== 0) {
          this.vx = -this.wallDir * 248;
          this.vy = -(isSuper ? 452 : 424);
          this.facing = (-this.wallDir) as 1 | -1;
          this.wallDir = 0;
          this.jumpBufferTimer = 0;
          this.airDashReady = true;
          this.pounceTimer = 0;
          callbacks.onJump('wall');
          callbacks.onDust(this.x - this.facing * 12, this.y - 16, 6, '#e8dec6');
        } else if (!this.onGround && this.airJumpsLeft > 0) {
          this.airJumpsLeft--;
          this.vy = -(isSuper ? 430 : 404);
          this.spinTimer = 0.48;
          this.jumpBufferTimer = 0;
          this.pounceTimer = 0;
          callbacks.onJump('spin');
          callbacks.onDust(this.x, this.y - 10, 7, '#ffe89e');
        }
      }

      if (!input.jump && this.vy < -180 && this.pounceTimer <= 0) {
        this.vy *= Math.pow(0.08, dt);
      }

      let grav = this.vy < 0 ? 1160 : 1440;
      if (this.pounceTimer > 0 && this.vy > 0) grav = 1750;
      this.vy += grav * dt;

      // Apply chimney steam updrafts
      const hb = this.getHitbox();
      for (const u of world.updrafts) {
        if (overlaps(hb, u)) {
          this.vy -= (u.power + grav * 0.45) * dt;
          if (this.vy < -285) this.vy = -285;
          this.airDashReady = true;
        }
      }

      if (!this.onGround && this.wallDir !== 0 && this.vy > 95 && moveDir === this.wallDir) {
        this.vy = 95;
        this.airDashReady = true;
        this.stepDustTimer -= dt;
        if (this.stepDustTimer <= 0) {
          this.stepDustTimer = 0.14;
          callbacks.onDust(this.x + this.wallDir * 12, this.y - 18, 2, '#d8d2c5');
        }
      } else {
        this.vy = Math.min(610, this.vy);
      }
    }

    if (this.onGround && (this.platformCarryVx !== 0 || this.platformCarryVy !== 0)) {
      this.x += this.platformCarryVx * dt;
      this.y += this.platformCarryVy * dt;
    }

    this.moveAndCollide(dt, world, this.dropThroughTimer <= 0);

    // Apply physical torque to See-Saw if Roy is standing on one!
    if (this.ridingSeeSaw && this.onGround) {
      const lever = (this.x - this.ridingSeeSaw.cx) / this.ridingSeeSaw.halfW;
      this.ridingSeeSaw.angVel += lever * 2.4 * dt;
    }

    if (!wasOnGround && this.onGround) {
      this.landTimer = 0.11;
      this.spinTimer = 0;
      callbacks.onLand();
      callbacks.onDust(this.x, this.y, 5, '#e0d3b8');
    }

    // Running dust & Hot-Chili fire sparkles
    if (isSuper) {
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0 && Math.abs(this.vx) > 90) {
        this.afterimageTimer = 0.065;
        callbacks.onAfterimage({ x: this.x, y: this.y, facing: this.facing, pose: 'chili', life: 0.16, maxLife: 0.16 });
        callbacks.onDust(this.x - this.facing * 12, this.y - 10, 2, '#ff7b24');
      }
    } else if (this.onGround && Math.abs(this.vx) > 125 && !this.crouching) {
      this.stepDustTimer -= dt;
      if (this.stepDustTimer <= 0) {
        this.stepDustTimer = 0.16;
        callbacks.onDust(this.x - this.facing * 12, this.y, 2, '#dfd4bd');
      }
    }

    if (this.pounceTimer > 0.12 && this.pounceTimer < 0.42) {
      this.afterimageTimer -= dt;
      if (this.afterimageTimer <= 0) {
        this.afterimageTimer = 0.055;
        callbacks.onAfterimage({ x: this.x, y: this.y, facing: this.facing, pose: 'pounce', life: 0.14, maxLife: 0.14 });
      }
    }
  }

  private moveAndCollide(dt: number, world: GameWorld, collideOneWay: boolean) {
    this.platformCarryVx = 0;
    this.platformCarryVy = 0;
    this.ridingSeeSaw = null;

    // 1. Horizontal step
    this.x += this.vx * dt;
    this.wallDir = 0;
    let box = this.getHitbox();
    let solids = world.getSolidRects(box);
    for (const s of solids) {
      if (overlaps(box, s)) {
        if (this.vx > 0) {
          this.x = s.x - box.w / 2;
          this.vx = 0;
          this.wallDir = 1;
        } else if (this.vx < 0) {
          this.x = s.x + s.w + box.w / 2;
          this.vx = 0;
          this.wallDir = -1;
        }
        box = this.getHitbox();
      }
    }

    if (!this.onGround && this.wallDir === 0) {
      const rightProbe: Rect = { x: box.x + box.w, y: box.y + 6, w: 3, h: box.h - 12 };
      const leftProbe: Rect = { x: box.x - 3, y: box.y + 6, w: 3, h: box.h - 12 };
      if (world.getSolidRects(rightProbe).some((s) => overlaps(rightProbe, s))) this.wallDir = 1;
      else if (world.getSolidRects(leftProbe).some((s) => overlaps(leftProbe, s))) this.wallDir = -1;
    }

    // 2. Vertical step
    const prevBottom = this.y;
    this.y += this.vy * dt;
    this.onGround = false;
    box = this.getHitbox();
    solids = world.getSolidRects(box);

    for (const s of solids) {
      if (overlaps(box, s)) {
        if (this.vy >= 0) {
          this.y = s.y;
          this.vy = 0;
          this.onGround = true;
        } else if (this.vy < 0) {
          const overlapL = box.x + box.w - s.x;
          const overlapR = s.x + s.w - box.x;
          if (overlapL <= 6 && !world.getSolidRects({ ...box, x: box.x - overlapL - 1 }).some((o) => overlaps({ ...box, x: box.x - overlapL - 1 }, o))) {
            this.x -= overlapL + 1;
          } else if (overlapR <= 6 && !world.getSolidRects({ ...box, x: box.x + overlapR + 1 }).some((o) => overlaps({ ...box, x: box.x + overlapR + 1 }, o))) {
            this.x += overlapR + 1;
          } else {
            this.y = s.y + s.h + box.h;
            this.vy = 0;
          }
        }
        box = this.getHitbox();
      }
    }

    // 3. One-way platforms (ledges, crumble, moving)
    if (collideOneWay && this.vy >= 0) {
      const oneWays = world.getOneWayPlatforms();
      for (const p of oneWays) {
        const horizOverlap = box.x + box.w > p.x + 2 && box.x < p.x + p.w - 2;
        if (horizOverlap && prevBottom <= p.y + 8 && this.y >= p.y) {
          this.y = p.y;
          this.vy = 0;
          this.onGround = true;
          this.platformCarryVx = p.vx;
          this.platformCarryVy = p.vy;
          if (p.crumble && p.crumble.state === 'solid') {
            p.crumble.state = 'shaking';
            p.crumble.timer = 0.48;
          }
          break;
        }
      }
    }

    // 4. Physical Tilting See-Saw Beams!
    if (collideOneWay && this.vy >= 0 && !this.onGround) {
      for (const ss of world.seesaws) {
        const surfY = world.getSeeSawSurfaceY(ss, this.x);
        if (surfY !== null && prevBottom <= surfY + 14 && this.y >= surfY - 2) {
          this.y = surfY;
          this.vy = 0;
          this.onGround = true;
          this.ridingSeeSaw = ss;
          break;
        }
      }
    }
  }

  public bounce(vy = -395) {
    this.vy = vy;
    this.onGround = false;
    this.ridingSeeSaw = null;
    this.airJumpsLeft = 1;
    this.airDashReady = true;
    this.spinTimer = 0.34;
    this.pounceTimer = 0;
  }

  public takeDamage(fromX: number): boolean {
    if (!this.alive || this.invulnTimer > 0) return false;
    if (this.chiliTimer > 0) return false; // Invincible while blazing in Hot-Chili Super Mode!
    this.hp = Math.max(0, this.hp - 1);
    this.invulnTimer = 1.45;
    this.dashTimer = 0;
    this.pounceTimer = 0;
    this.barkTimer = 0;
    this.spinTimer = 0;
    this.digTimer = 0;

    const pushDir = this.x < fromX ? -1 : 1;
    this.vx = pushDir * 210;
    this.vy = -275;
    this.onGround = false;

    if (this.hp <= 0) {
      this.alive = false;
      this.deathTimer = 0;
      this.hurtTimer = 0;
    } else {
      this.hurtTimer = 0.36;
    }
    return true;
  }

  public getVisualState(): RoyVisualState {
    if (!this.alive) return { kind: 'cycle', name: 'death', time: this.deathTimer };
    if (this.hurtTimer > 0) return { kind: 'cycle', name: 'hurt', time: 0.36 - this.hurtTimer };
    if (this.digTimer > 0) return { kind: 'cycle', name: 'dig', time: 0.56 - this.digTimer };
    if (this.dashTimer > 0) return { kind: 'pose', name: 'dash' };
    if (this.barkTimer > 0) {
      return {
        kind: 'cycle',
        name: this.barkWhileCrouched ? 'crouch_bark' : 'bark',
        time: 0.36 - this.barkTimer,
      };
    }
    if (this.pounceTimer > 0) return { kind: 'cycle', name: 'pounce', time: 0.46 - this.pounceTimer };
    if (!this.onGround) {
      if (this.wallDir !== 0 && this.vy > 0) return { kind: 'pose', name: 'wall' };
      if (this.spinTimer > 0) return { kind: 'cycle', name: 'spin', time: 0.48 - this.spinTimer };
      if (this.vy < -220) return { kind: 'pose', name: 'jump' };
      if (this.vy < -30) return { kind: 'pose', name: 'rise' };
      return { kind: 'pose', name: 'fall' };
    }
    if (this.crouching) {
      // BRAND-NEW ANIMATED BELLY-CRAWL CYCLE when moving while crouched!
      if (Math.abs(this.vx) > 8) {
        return { kind: 'cycle', name: 'crawl', time: this.crawlPhase };
      }
      if (this.crouchAnimTimer > 0.28) {
        return { kind: 'pose', name: 'crouch_hold' };
      }
      return { kind: 'cycle', name: 'crouch', time: this.crouchAnimTimer };
    }
    if (this.landTimer > 0 && Math.abs(this.vx) < 40) return { kind: 'pose', name: 'land' };
    const speed = Math.abs(this.vx);
    if (speed > 130) return { kind: 'cycle', name: 'run', time: this.animTime };
    if (speed > 14) return { kind: 'cycle', name: 'walk', time: this.animTime };
    return { kind: 'cycle', name: 'idle', time: this.animTime };
  }
}
