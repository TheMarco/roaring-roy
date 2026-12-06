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
  restartPressed: boolean;
}

const PREVENT_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
]);

export class InputManager {
  private held = new Set<string>();
  private justPressed = new Set<string>();
  private prevPadButtons: boolean[] = [];
  public onUserGesture?: () => void;

  constructor(private target: HTMLElement | Window = window) {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    if (target instanceof HTMLElement) {
      target.addEventListener('pointerdown', this.onPointer);
    }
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
    // Poll optional Gamepad
    let gpLeft = false;
    let gpRight = false;
    let gpUp = false;
    let gpDown = false;
    let gpJump = false;
    let gpJumpP = false;
    let gpBarkP = false;
    let gpPounceP = false;
    let gpDashP = false;
    let gpPauseP = false;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads?.[0];
    if (pad) {
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      gpLeft = ax < -0.35 || Boolean(pad.buttons[14]?.pressed);
      gpRight = ax > 0.35 || Boolean(pad.buttons[15]?.pressed);
      gpUp = ay < -0.45 || Boolean(pad.buttons[12]?.pressed);
      gpDown = ay > 0.45 || Boolean(pad.buttons[13]?.pressed);

      const cur = pad.buttons.map((b) => Boolean(b?.pressed));
      const edge = (idx: number) => Boolean(cur[idx]) && !Boolean(this.prevPadButtons[idx]);
      gpJump = Boolean(cur[0]);
      gpJumpP = edge(0);
      gpBarkP = edge(2); // X / Square
      gpPounceP = edge(1); // B / Circle
      gpDashP = edge(5) || edge(7) || edge(3); // RB / RT / Y
      gpPauseP = edge(9);
      this.prevPadButtons = cur;
    }

    const snap: InputSnapshot = {
      left: this.hasAny(['ArrowLeft', 'KeyA']) || gpLeft,
      right: this.hasAny(['ArrowRight', 'KeyD']) || gpRight,
      up: this.hasAny(['ArrowUp', 'KeyW']) || gpUp,
      down: this.hasAny(['ArrowDown', 'KeyS']) || gpDown,
      upPressed: this.pressedAny(['ArrowUp', 'KeyW']),
      downPressed: this.pressedAny(['ArrowDown', 'KeyS']),
      leftPressed: this.pressedAny(['ArrowLeft', 'KeyA']),
      rightPressed: this.pressedAny(['ArrowRight', 'KeyD']),
      jump: this.hasAny(['Space', 'KeyZ', 'ArrowUp', 'KeyW']) || gpJump,
      jumpPressed: this.pressedAny(['Space', 'KeyZ', 'ArrowUp', 'KeyW']) || gpJumpP,
      barkPressed: this.pressedAny(['KeyX', 'KeyJ', 'KeyE']) || gpBarkP,
      pouncePressed: this.pressedAny(['KeyC', 'KeyK']) || gpPounceP,
      dashPressed: this.pressedAny(['ShiftLeft', 'ShiftRight', 'KeyL']) || gpDashP,
      pausePressed: this.pressedAny(['Escape', 'KeyP']) || gpPauseP,
      confirmPressed: this.pressedAny(['Enter', 'Space', 'KeyZ']) || gpJumpP,
      restartPressed: this.pressedAny(['KeyR']),
    };

    this.justPressed.clear();
    return snap;
  }

  public clearPressed() {
    this.justPressed.clear();
  }
}
