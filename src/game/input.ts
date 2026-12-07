export type InputDevice = 'keyboard' | 'gamepad';
export type GamepadFamily = 'xbox' | 'playstation' | 'nintendo' | 'generic';

export interface GamepadInfo {
  index: number;
  id: string;
  label: string;
  family: GamepadFamily;
  hasRumble: boolean;
}

export interface InputSnapshot {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  upPressed: boolean;
  downPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  jump: boolean;
  jumpPressed: boolean;
  barkPressed: boolean;
  pouncePressed: boolean;
  dashPressed: boolean;
  pausePressed: boolean;
  confirmPressed: boolean;
  cancelPressed: boolean;
  restartPressed: boolean;
}

const PREVENT_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
]);

const STICK_DEADZONE = 0.36;
const CROUCH_DEADZONE = 0.50;
const TRIGGER_THRESHOLD = 0.35;

function detectFamily(id: string): GamepadFamily {
  const s = id.toLowerCase();
  if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) {
    return 'xbox';
  }
  if (
    s.includes('nintendo') ||
    s.includes('pro controller') ||
    s.includes('joy-con') ||
    s.includes('057e')
  ) {
    return 'nintendo';
  }
  if (
    s.includes('dualsense') ||
    s.includes('dualshock') ||
    s.includes('playstation') ||
    s.includes('054c') ||
    s.includes('wireless controller')
  ) {
    return 'playstation';
  }
  return 'generic';
}

function shortPadLabel(id: string, family: GamepadFamily): string {
  if (family === 'playstation') return 'PS PAD';
  if (family === 'nintendo') return 'SWITCH PAD';
  if (family === 'xbox') return 'XBOX PAD';
  const clean = id.replace(/\(.*?\)/g, '').trim();
  return clean ? clean.slice(0, 12).toUpperCase() : 'GAMEPAD';
}

function hasVibration(pad: Gamepad): boolean {
  const act = (pad as unknown as { vibrationActuator?: { playEffect?: unknown } }).vibrationActuator;
  return Boolean(act && typeof act.playEffect === 'function');
}

function isPressed(btn: GamepadButton | undefined, threshold = 0.5): boolean {
  if (!btn) return false;
  return Boolean(btn.pressed) || (typeof btn.value === 'number' && btn.value > threshold);
}

/** Decode common non-standard macOS/USB POV hat axis (axes[9] in [-1..1]). */
function decodePovHat(val: number | undefined): { left: boolean; right: boolean; up: boolean; down: boolean } {
  if (typeof val !== 'number' || Math.abs(val) > 1.05) {
    return { left: false, right: false, up: false, down: false };
  }
  // Standard HID hat mapping: -1=N, -0.71=NE, -0.43=E, -0.14=SE, 0.14=S, 0.43=SW, 0.71=W, 1=NW, >1.2=neutral
  if (val > 1.1) return { left: false, right: false, up: false, down: false };
  const up = val < -0.65 || val > 0.85;
  const right = val > -0.85 && val < -0.02;
  const down = val > -0.25 && val < 0.55;
  const left = val > 0.30 && val <= 1.02;
  return { left, right, up, down };
}

export class InputManager {
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private prevPadButtons: boolean[] = [];
  private prevGpDirs = { left: false, right: false, up: false, down: false };
  private activePadIndex: number | null = null;
  private connectedInfo: GamepadInfo | null = null;
  private device: InputDevice = 'keyboard';
  private rumbleEnabled = true;

  public onUserGesture?: () => void;
  public onGamepadChange?: (info: GamepadInfo | null, event: 'connected' | 'disconnected') => void;
  public onDeviceChange?: (device: InputDevice) => void;

  constructor(private target: HTMLElement | Window = window) {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('gamepadconnected', this.onGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.onGamepadDisconnected);
    if (target instanceof HTMLElement) {
      target.addEventListener('pointerdown', this.onPointer);
    }
    this.scanInitialPads();
  }

  public getInputDevice(): InputDevice {
    return this.device;
  }

  public getGamepadInfo(): GamepadInfo | null {
    return this.connectedInfo;
  }

  public setRumbleEnabled(enabled: boolean) {
    this.rumbleEnabled = enabled;
  }

  /** Trigger dual-rumble haptic feedback on the active controller (safe no-op if unsupported). */
  public rumble(durationMs: number, weakMagnitude = 0.35, strongMagnitude = 0.2) {
    if (!this.rumbleEnabled || this.device !== 'gamepad') return;
    const pad = this.getActivePad();
    if (!pad) return;
    const act = (pad as unknown as {
      vibrationActuator?: {
        playEffect?: (
          type: string,
          params: {
            startDelay: number;
            duration: number;
            weakMagnitude: number;
            strongMagnitude: number;
          }
        ) => Promise<unknown>;
      };
    }).vibrationActuator;
    if (!act?.playEffect) return;
    try {
      void act
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.max(20, Math.min(500, Math.round(durationMs))),
          weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
          strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
        })
        .catch(() => {
          /* ignore unsupported actuator rejections */
        });
    } catch {
      /* ignore */
    }
  }

  private setDevice(next: InputDevice) {
    if (this.device !== next) {
      this.device = next;
      this.onDeviceChange?.(next);
    }
  }

  private buildInfo(pad: Gamepad): GamepadInfo {
    const family = detectFamily(pad.id);
    return {
      index: pad.index,
      id: pad.id,
      label: shortPadLabel(pad.id, family),
      family,
      hasRumble: hasVibration(pad),
    };
  }

  private scanInitialPads() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (p && p.connected) {
        this.activePadIndex = p.index;
        this.connectedInfo = this.buildInfo(p);
        break;
      }
    }
  }

  private onGamepadConnected = (ev: Event) => {
    const ge = ev as GamepadEvent;
    const pad = ge.gamepad;
    if (!pad) return;
    this.activePadIndex = pad.index;
    this.connectedInfo = this.buildInfo(pad);
    this.prevPadButtons = [];
    this.prevGpDirs = { left: false, right: false, up: false, down: false };
    this.setDevice('gamepad');
    this.onGamepadChange?.(this.connectedInfo, 'connected');
  };

  private onGamepadDisconnected = (ev: Event) => {
    const ge = ev as GamepadEvent;
    const pad = ge.gamepad;
    if (!pad) return;
    if (this.activePadIndex === pad.index) {
      this.activePadIndex = null;
      this.connectedInfo = null;
      this.prevPadButtons = [];
      this.prevGpDirs = { left: false, right: false, up: false, down: false };

      // Fall back to any other still-connected gamepad
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const p of pads) {
        if (p && p.connected && p.index !== pad.index) {
          this.activePadIndex = p.index;
          this.connectedInfo = this.buildInfo(p);
          break;
        }
      }
      if (!this.connectedInfo) {
        this.setDevice('keyboard');
      }
      this.onGamepadChange?.(this.connectedInfo, 'disconnected');
    }
  };

  private getActivePad(): Gamepad | null {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (!pads) return null;

    // 1. Check if ANY connected pad has active input -> hot-switch to it!
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const anyBtn = p.buttons.some((b) => isPressed(b, 0.5));
      const anyAxis =
        Math.abs(p.axes[0] ?? 0) > STICK_DEADZONE || Math.abs(p.axes[1] ?? 0) > STICK_DEADZONE;
      if (anyBtn || anyAxis) {
        if (this.activePadIndex !== p.index) {
          const hadPad = this.connectedInfo !== null;
          this.activePadIndex = p.index;
          this.connectedInfo = this.buildInfo(p);
          this.prevPadButtons = [];
          if (!hadPad) this.onGamepadChange?.(this.connectedInfo, 'connected');
        }
        return p;
      }
    }

    // 2. Otherwise return currently tracked pad if still connected
    if (this.activePadIndex !== null) {
      const cur = pads[this.activePadIndex];
      if (cur && cur.connected) return cur;
    }

    // 3. Otherwise pick first connected standard-mapped (or any) pad
    let fallback: Gamepad | null = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (p.mapping === 'standard') {
        if (!this.connectedInfo) {
          this.activePadIndex = p.index;
          this.connectedInfo = this.buildInfo(p);
          this.onGamepadChange?.(this.connectedInfo, 'connected');
        }
        return p;
      }
      if (!fallback) fallback = p;
    }
    if (fallback && !this.connectedInfo) {
      this.activePadIndex = fallback.index;
      this.connectedInfo = this.buildInfo(fallback);
      this.onGamepadChange?.(this.connectedInfo, 'connected');
    }
    return fallback;
  }

  private onPointer = () => {
    this.onUserGesture?.();
    if (this.target instanceof HTMLElement) {
      this.target.focus();
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (PREVENT_KEYS.has(e.code)) {
      e.preventDefault();
    }
    this.setDevice('keyboard');
    this.onUserGesture?.();
    if (!this.held.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.held.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.held.delete(e.code);
  };

  private onBlur = () => {
    this.held.clear();
    this.justPressed.clear();
  };

  private hasAny(codes: string[]): boolean {
    for (const c of codes) {
      if (this.held.has(c)) return true;
    }
    return false;
  }

  private pressedAny(codes: string[]): boolean {
    for (const c of codes) {
      if (this.justPressed.has(c)) return true;
    }
    return false;
  }

  public sample(): InputSnapshot {
    let gpLeft = false;
    let gpRight = false;
    let gpUp = false;
    let gpDown = false;
    let gpLeftP = false;
    let gpRightP = false;
    let gpUpP = false;
    let gpDownP = false;

    let gpJump = false;
    let gpJumpP = false;
    let gpBarkP = false;
    let gpPounceP = false;
    let gpDashP = false;
    let gpPauseP = false;
    let gpConfirmP = false;
    let gpCancelP = false;
    let gpRestartP = false;

    const pad = this.getActivePad();
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const pov = pad.mapping !== 'standard' && pad.axes.length >= 10 ? decodePovHat(pad.axes[9]) : null;

      gpLeft = ax < -STICK_DEADZONE || isPressed(pad.buttons[14]) || Boolean(pov?.left);
      gpRight = ax > STICK_DEADZONE || isPressed(pad.buttons[15]) || Boolean(pov?.right);
      gpUp = ay < -CROUCH_DEADZONE || isPressed(pad.buttons[12]) || Boolean(pov?.up);
      gpDown = ay > CROUCH_DEADZONE || isPressed(pad.buttons[13]) || Boolean(pov?.down);

      gpLeftP = gpLeft && !this.prevGpDirs.left;
      gpRightP = gpRight && !this.prevGpDirs.right;
      gpUpP = gpUp && !this.prevGpDirs.up;
      gpDownP = gpDown && !this.prevGpDirs.down;
      this.prevGpDirs = { left: gpLeft, right: gpRight, up: gpUp, down: gpDown };

      const cur = pad.buttons.map((b, idx) =>
        isPressed(b, idx === 6 || idx === 7 ? TRIGGER_THRESHOLD : 0.5)
      );
      const edge = (idx: number) => Boolean(cur[idx]) && !Boolean(this.prevPadButtons[idx]);

      // Standard layout (Xbox / PlayStation / Switch Pro / 8BitDo):
      // A / Cross (0): Jump & Spin / Confirm
      // B / Circle (1): Pounce / Dig Mound / Menu Back
      // X / Square (2): Sonic ROAR / Crouch-Roar
      // Y / Triangle (3) or LB/RB/LT/RT (4,5,6,7): Air Dash
      // Select / Share (8): Quick Restart
      // Start / Options (9): Pause / Confirm
      gpJump = Boolean(cur[0]);
      gpJumpP = edge(0);
      gpPounceP = edge(1);
      gpBarkP = edge(2);
      gpDashP = edge(3) || edge(4) || edge(5) || edge(6) || edge(7);
      gpRestartP = edge(8);
      gpPauseP = edge(9);
      gpConfirmP = edge(0) || edge(9);
      gpCancelP = edge(1);

      const anyNewPadInput =
        gpLeft ||
        gpRight ||
        gpUp ||
        gpDown ||
        cur.some((v, idx) => v && !this.prevPadButtons[idx]);
      if (anyNewPadInput) {
        this.setDevice('gamepad');
        this.onUserGesture?.();
      }
      this.prevPadButtons = cur;
    } else {
      this.prevPadButtons = [];
      this.prevGpDirs = { left: false, right: false, up: false, down: false };
    }

    const snap: InputSnapshot = {
      left: this.hasAny(['ArrowLeft', 'KeyA']) || gpLeft,
      right: this.hasAny(['ArrowRight', 'KeyD']) || gpRight,
      up: this.hasAny(['ArrowUp', 'KeyW']) || gpUp,
      down: this.hasAny(['ArrowDown', 'KeyS']) || gpDown,
      upPressed: this.pressedAny(['ArrowUp', 'KeyW']) || gpUpP,
      downPressed: this.pressedAny(['ArrowDown', 'KeyS']) || gpDownP,
      leftPressed: this.pressedAny(['ArrowLeft', 'KeyA']) || gpLeftP,
      rightPressed: this.pressedAny(['ArrowRight', 'KeyD']) || gpRightP,
      jump: this.hasAny(['Space', 'KeyZ', 'ArrowUp', 'KeyW']) || gpJump,
      jumpPressed: this.pressedAny(['Space', 'KeyZ', 'ArrowUp', 'KeyW']) || gpJumpP,
      barkPressed: this.pressedAny(['KeyX', 'KeyJ', 'KeyE']) || gpBarkP,
      pouncePressed: this.pressedAny(['KeyC', 'KeyK']) || gpPounceP,
      dashPressed: this.pressedAny(['ShiftLeft', 'ShiftRight', 'KeyL']) || gpDashP,
      pausePressed: this.pressedAny(['Escape', 'KeyP']) || gpPauseP,
      confirmPressed: this.pressedAny(['Enter', 'Space', 'KeyZ']) || gpConfirmP,
      cancelPressed: this.pressedAny(['Escape', 'Backspace']) || gpCancelP,
      restartPressed: this.pressedAny(['KeyR']) || gpRestartP,
    };

    this.justPressed.clear();
    return snap;
  }

  public clearPressed() {
    this.justPressed.clear();
  }
}
