import { MOUSE_REACQUIRE_PX, STICK_DEADZONE_PX } from '../config/constants';
import type { Vec2 } from '../level/types';

export type ControlMode = 'mouse' | 'keyboard' | 'touch';
export type MetaKey = 'pause' | 'restart' | 'confirm' | 'mute' | 'skip';

/** One snapshot of player intent, consumed once per fixed step. */
export interface InputFrame {
  mode: ControlMode;
  /** Mouse position in screen CSS pixels (mouse mode only). */
  mouseScreen: Vec2 | null;
  /** Absolute target heading from the touch stick (radians), or null. */
  stickAngle: number | null;
  /** Keyboard relative turning: -1 = counter-clockwise, +1 = clockwise. */
  turnAxis: number;
  /** Keyboard "forward" (W/↑) held — walks on snow. */
  forward: boolean;
  /** A hop was requested this step. */
  hop: boolean;
  /** The hop came from the forward key (ignored while standing on snow). */
  hopFromForward: boolean;
}

export interface HopButton {
  x: number;
  y: number;
  r: number;
}

/**
 * Unified PC (mouse follow / keyboard relative) and mobile (floating virtual stick + HOP button)
 * input abstraction. The active mode switches automatically on use.
 */
export class InputManager {
  mode: ControlMode = 'mouse';
  /** Set whenever the player shows any intent (used to release the spawn hold). */
  intent = false;
  /** Whether the HOP button should be shown / is hit-testable. */
  hopEnabled = true;
  /** When false (menus open) gameplay input is ignored; meta keys still fire. */
  enabled = true;

  private mouse: Vec2 | null = null;
  private mouseTravel = 0;
  /** Mouse travel since the last flush: a deliberate move is needed to leave the spawn. */
  private intentTravel = 0;
  private keys = new Set<string>();
  private hopQueued = false;
  private hopQueuedForward = false;

  private stickId: number | null = null;
  private stickOrigin: Vec2 = { x: 0, y: 0 };
  private stickPos: Vec2 = { x: 0, y: 0 };
  private stickAngle: number | null = null;
  private touchIds = new Set<number>();

  /** Callbacks for meta keys (pause / restart / confirm). */
  onMetaKey: ((key: MetaKey) => void) | null = null;

  private viewW = 1;
  private viewH = 1;

  constructor(private readonly el: HTMLElement) {
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.releaseStick();
    });
    if (navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches) this.mode = 'touch';
  }

  setViewport(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
  }

  get hopButton(): HopButton {
    const r = Math.max(40, Math.min(78, Math.min(this.viewW, this.viewH) * 0.11));
    const pad = 18;
    return { x: this.viewW - r - pad - 6, y: this.viewH - r - pad - 6, r };
  }

  /** Touch stick state for rendering (screen px). */
  get stick(): { origin: Vec2; pos: Vec2 } | null {
    return this.stickId === null ? null : { origin: this.stickOrigin, pos: this.stickPos };
  }

  /** Produce the input for one fixed step and clear one-shot flags. */
  sample(): InputFrame {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const frame: InputFrame = {
      mode: this.mode,
      mouseScreen: this.mode === 'mouse' ? this.mouse : null,
      stickAngle: this.mode === 'touch' ? this.stickAngle : null,
      turnAxis: this.mode === 'keyboard' ? (right ? 1 : 0) - (left ? 1 : 0) : 0,
      forward: this.mode === 'keyboard' && (this.keys.has('KeyW') || this.keys.has('ArrowUp')),
      hop: this.hopQueued,
      hopFromForward: this.hopQueuedForward,
    };
    this.hopQueued = false;
    this.hopQueuedForward = false;
    return frame;
  }

  /** Drop all held keys / sticks (used when menus open). */
  releaseAll(): void {
    this.keys.clear();
    this.releaseStick();
    this.flush();
  }

  /** Discard pending one-shot input (e.g. on respawn / level start). */
  flush(): void {
    this.intentTravel = 0;
    this.hopQueued = false;
    this.hopQueuedForward = false;
    this.intent = false;
  }

  private queueHop(fromForward = false): void {
    this.hopQueued = true;
    this.hopQueuedForward = fromForward;
    this.intent = true;
  }

  // ---------- Pointer ----------
  private onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      e.preventDefault();
      this.mode = 'touch';
      this.touchIds.add(e.pointerId);
      const b = this.hopButton;
      if (this.hopEnabled && Math.hypot(e.clientX - b.x, e.clientY - b.y) <= b.r * 1.15) {
        this.queueHop();
        return;
      }
      if (this.stickId === null) {
        this.stickId = e.pointerId;
        this.stickOrigin = { x: e.clientX, y: e.clientY };
        this.stickPos = { x: e.clientX, y: e.clientY };
        this.intent = true;
        try {
          this.el.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      } else {
        // Second finger anywhere = hop.
        this.queueHop();
      }
      return;
    }
    // Mouse
    this.mode = 'mouse';
    this.mouse = { x: e.clientX, y: e.clientY };
    this.mouseTravel = 0;
    if (e.button === 0) this.queueHop();
    this.intent = true;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      if (e.pointerId !== this.stickId) return;
      this.stickPos = { x: e.clientX, y: e.clientY };
      const dx = this.stickPos.x - this.stickOrigin.x;
      const dy = this.stickPos.y - this.stickOrigin.y;
      const d = Math.hypot(dx, dy);
      if (d >= STICK_DEADZONE_PX) {
        this.stickAngle = Math.atan2(dy, dx);
        this.intent = true;
        // Floating stick: drag the origin along so direction changes stay responsive.
        const maxR = 70;
        if (d > maxR) {
          this.stickOrigin.x = this.stickPos.x - (dx / d) * maxR;
          this.stickOrigin.y = this.stickPos.y - (dy / d) * maxR;
        }
      }
      return;
    }
    const prev = this.mouse;
    this.mouse = { x: e.clientX, y: e.clientY };
    if (prev) {
      const moved = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (this.mode === 'keyboard') {
        this.mouseTravel += moved;
        if (this.mouseTravel > MOUSE_REACQUIRE_PX) {
          this.mode = 'mouse';
          this.mouseTravel = 0;
          this.intent = true;
        }
      } else if (this.mode === 'mouse') {
        this.intentTravel += moved;
        if (this.intentTravel > 20) this.intent = true;
      }
    }
    if (this.mode === 'touch' && e.pointerType === 'mouse') this.mode = 'mouse';
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.touchIds.delete(e.pointerId);
    if (e.pointerId === this.stickId) this.releaseStick();
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse') this.mouse = null;
  };

  private releaseStick(): void {
    this.stickId = null;
    // Releasing keeps the current heading: no target angle.
    this.stickAngle = null;
  }

  // ---------- Keyboard ----------
  private onKeyDown = (e: KeyboardEvent): void => {
    const c = e.code;
    // Typing a name must never trigger shortcuts (R would throw the finished run away).
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea')) return;
    // Not Escape: on game portals it leaves fullscreen.
    if (c === 'KeyP') {
      if (!e.repeat) this.onMetaKey?.('pause');
      return;
    }
    if (c === 'KeyR') {
      if (!e.repeat) this.onMetaKey?.('restart');
      return;
    }
    if (c === 'KeyM') {
      if (!e.repeat) this.onMetaKey?.('mute');
      return;
    }
    if (c === 'KeyN') {
      if (!e.repeat) this.onMetaKey?.('skip');
      return;
    }
    if (c === 'Enter') {
      const onButton = !!(e.target as HTMLElement | null)?.closest?.('button');
      if (!e.repeat && !onButton) this.onMetaKey?.('confirm');
      return;
    }
    if (!this.enabled) return;
    if ((e.target as HTMLElement | null)?.closest?.('button, input, select, textarea')) return;
    const steer = c === 'KeyA' || c === 'KeyD' || c === 'ArrowLeft' || c === 'ArrowRight';
    const fwd = c === 'KeyW' || c === 'ArrowUp';
    if (steer || fwd || c === 'Space') {
      e.preventDefault();
      // Space hops in any mode; steering keys take over control from mouse/touch.
      if ((steer || fwd) && this.mode !== 'keyboard') {
        this.mode = 'keyboard';
        this.mouseTravel = 0;
      }
      this.intent = true;
    }
    if (e.repeat) return;
    this.keys.add(c);
    if (c === 'Space') this.queueHop();
    else if (fwd) this.queueHop(true);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };
}
