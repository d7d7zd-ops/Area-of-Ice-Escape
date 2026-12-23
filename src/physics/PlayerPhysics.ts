import {
  BUMPER_HOLD,
  BUMPER_IMPULSE,
  AIR_CHAIN_DRIFT,
  AIR_CHAIN_GRACE,
  COYOTE_TIME,
  DRIFT_LAG,
  HOP_BUFFER,
  HOP_COOLDOWN,
  HOP_DASH_TIME,
  HOP_DISTANCE,
  ICE_SPEED,
  ICE_TURN_RATE,
  MOUSE_DEADZONE,
  NITRO_SPEED,
  NITRO_TURN_RATE,
  RAFT_GRIP,
  RUSH_IMPULSE,
  RUSH_TIME,
  SNOW_SPEED,
  SPEED_ACCEL,
} from '../config/constants';
import { NO_PERK, type Perk } from '../config/perks';
import { angleDiff, approach, clamp, wrapAngle } from '../engine/MathUtil';
import { TileType, type CheckpointDef, type Vec2 } from '../level/types';
import type { Terrain } from './Collision';

/** Steering intent already resolved into world space for one fixed step. */
export interface SteerInput {
  /** Absolute target heading (mouse / stick) or null to hold course. */
  targetAngle: number | null;
  /** Keyboard relative turn axis: -1 CCW, +1 CW. */
  turnAxis: number;
  /** Keyboard forward held (walks on snow). */
  forward: boolean;
  hop: boolean;
  hopFromForward: boolean;
  /** Any intent at all this step (releases the spawn hold). */
  intent: boolean;
  /**
   * Raft assist: while standing on a raft, circle the deck automatically (player is not steering
   * off it — cursor on the deck, stick released, no turn keys).
   */
  orbit?: boolean;
}

/** Axis-aligned raft deck under the skater (centre + half extents). */
export interface Deck {
  x: number;
  y: number;
  hx: number;
  hy: number;
}

export type StepEvent = 'hop' | 'hop-ready' | 'land' | 'leave-snow' | 'fall';

/**
 * Ice skater kinematics: constant linear speed, heading rotates toward the target at a capped
 * angular rate (minimum turn radius = v/ω), velocity direction lags the heading (drift),
 * zero-inertia walking on snow, a short blink ("hop") and coyote time over the void.
 */
export class PlayerPhysics {
  pos: Vec2 = { x: 0, y: 0 };
  prevPos: Vec2 = { x: 0, y: 0 };
  /** Facing angle θ. */
  heading = 0;
  prevHeading = 0;
  /** Actual velocity direction φ (lags θ). */
  velDir = 0;
  speed = 0;
  /** Surface under the centre at the end of the last step. */
  surface: TileType = TileType.Snow;
  /** Last non-void surface (movement params while hanging over the edge). */
  lastGround: TileType = TileType.Snow;

  /** Waiting on the spawn snow for the first input. */
  spawnHold = true;
  hopUnlocked = true;
  /** Advantage of the character being played. */
  perk: Perk = NO_PERK;
  hopCooldown = 0;
  /** >0 while the blink displacement is in progress. */
  hopTimer = 0;
  private hopFrom: Vec2 = { x: 0, y: 0 };
  private hopTo: Vec2 = { x: 0, y: 0 };
  private hopBuffer = 0;
  private hopBufferForward = false;
  /** Seconds the centre has been over the void. */
  coyote = 0;
  /** Allowed time over the void before falling (extended while hanging in a crystal chain). */
  private coyoteLimit = COYOTE_TIME;
  /** True while hanging in the air between chained blinks. */
  hanging = false;
  /** Bumper impulse timers. */
  private boostT = 0;
  boostMul = 1;
  /** Extra carry velocity from moving platforms (tiles/s). */
  carry: Vec2 = { x: 0, y: 0 };
  /** Signed slip angle heading − velocity (drift amount). */
  slip = 0;
  /** |turn rate| / max turn rate this step, 0..1 (drives scrape audio & sparks). */
  turnIntensity = 0;
  /** True while on curse ice. */
  cursed = false;
  /** Raft deck under the skater this step (set by the sim before step()). */
  deck: Deck | null = null;
  /** Current auto-orbit direction (+1 clockwise / -1 counter-clockwise), 0 = not orbiting. */
  private orbitSign = 0;

  readonly events: StepEvent[] = [];

  reset(cp: CheckpointDef): void {
    this.pos = { ...cp.pos };
    this.prevPos = { ...cp.pos };
    this.heading = this.prevHeading = this.velDir = cp.facing;
    this.speed = 0;
    this.surface = TileType.Snow;
    this.lastGround = TileType.Snow;
    this.spawnHold = true;
    this.hopCooldown = 0;
    this.hopTimer = 0;
    this.hopBuffer = 0;
    this.coyote = 0;
    this.coyoteLimit = this.edgeTime;
    this.hanging = false;
    this.boostT = 0;
    this.boostMul = 1;
    this.carry = { x: 0, y: 0 };
    this.slip = 0;
    this.turnIntensity = 0;
    this.cursed = false;
    this.events.length = 0;
  }

  private get edgeTime(): number {
    return COYOTE_TIME * this.perk.coyote;
  }

  get airborne(): boolean {
    return this.hopTimer > 0;
  }

  get moving(): boolean {
    return this.speed > 0.01 || this.hopTimer > 0;
  }

  /** World-space velocity for camera look-ahead and effects. */
  get velocity(): Vec2 {
    return {
      x: Math.cos(this.velDir) * this.speed + this.carry.x,
      y: Math.sin(this.velDir) * this.speed + this.carry.y,
    };
  }

  /** 0 = just used, 1 = ready. */
  get hopReadiness(): number {
    return 1 - clamp(this.hopCooldown / (HOP_COOLDOWN * this.perk.hopCooldown), 0, 1);
  }

  /** Immediately refill the hop (energy crystal). */
  refillHop(): void {
    // Grabbed mid-blink or while slipping off an edge: hang in the air for the follow-up blink.
    if (this.hopUnlocked && (this.airborne || this.surface === TileType.Void)) {
      this.hanging = this.surface === TileType.Void || this.airborne;
      this.coyoteLimit = AIR_CHAIN_GRACE * this.perk.airChain;
      this.coyote = Math.min(this.coyote, COYOTE_TIME);
    }
    if (this.hopCooldown > 0) {
      this.hopCooldown = 0;
      this.events.push('hop-ready');
    }
  }

  /** Bounce off a bumper: elastic reflection with a temporary speed impulse. */
  bounce(newHeading: number, newPos: Vec2): void {
    this.pos = newPos;
    this.heading = this.velDir = wrapAngle(newHeading);
    const base = Math.max(this.speed / Math.max(this.boostMul, 1), ICE_SPEED);
    this.boostT = 0;
    this.boostMul = BUMPER_IMPULSE;
    this.speed = base * BUMPER_IMPULSE;
    this.spawnHold = false;
  }

  /** Frost Rush: a longer, stronger boost along the current course. */
  rush(): void {
    this.boostT = BUMPER_HOLD - RUSH_TIME;
    this.boostMul = RUSH_IMPULSE;
  }

  step(dt: number, input: SteerInput, terrain: Terrain): void {
    this.events.length = 0;
    this.prevPos.x = this.pos.x;
    this.prevPos.y = this.pos.y;
    this.prevHeading = this.heading;

    // ---- Cooldowns ----
    if (this.hopCooldown > 0) {
      this.hopCooldown -= dt;
      if (this.hopCooldown <= 0) {
        this.hopCooldown = 0;
        this.events.push('hop-ready');
      }
    }
    if (this.boostMul > 1) {
      this.boostT += dt;
      if (this.boostT > BUMPER_HOLD) {
        this.boostMul = approach(this.boostMul, 1, ((BUMPER_IMPULSE - 1) / 0.25) * dt);
      }
    }

    // ---- Hop request (buffered, also while mid-blink so chains can be queued) ----
    if (input.hop) {
      this.hopBuffer = HOP_BUFFER;
      this.hopBufferForward = input.hopFromForward;
    } else if (this.hopBuffer > 0) {
      this.hopBuffer -= dt;
    }

    // ---- Blink in progress ----
    if (this.hopTimer > 0) {
      this.hopTimer -= dt;
      const t = clamp(1 - this.hopTimer / HOP_DASH_TIME, 0, 1);
      this.pos.x = this.hopFrom.x + (this.hopTo.x - this.hopFrom.x) * t;
      this.pos.y = this.hopFrom.y + (this.hopTo.y - this.hopFrom.y) * t;
      if (this.hopTimer <= 0) {
        this.hopTimer = 0;
        this.coyote = 0;
        this.events.push('land');
        const s = this.updateSurface(terrain);
        // Ended over the void with the blink recharged (crystal mid-air): hang for the next one.
        const chained = this.hanging || this.hopCooldown <= 0;
        this.hanging = s === TileType.Void && this.hopUnlocked && chained;
        this.coyoteLimit = this.hanging ? AIR_CHAIN_GRACE * this.perk.airChain : this.edgeTime;
      }
      return;
    }

    let surface = terrain.surfaceAt(this.pos.x, this.pos.y);
    const onSnow = surface === TileType.Snow;

    if (this.spawnHold) {
      if (!input.intent) {
        this.speed = 0;
        this.surface = surface;
        return;
      }
      this.spawnHold = false;
    }

    if (this.hopBuffer > 0 && this.hopUnlocked && this.hopCooldown <= 0) {
      const ignored = this.hopBufferForward && onSnow; // W/↑ walks on snow instead
      if (!ignored) {
        this.hopBuffer = 0;
        this.startHop();
        return;
      }
    }

    // ---- Movement ----
    const groundForParams = surface === TileType.Void ? this.lastGround : surface;
    if (onSnow) {
      this.cursed = false;
      this.boostMul = 1;
      let desired: number | null = null;
      if (input.targetAngle !== null) desired = input.targetAngle;
      else if (input.turnAxis !== 0 || input.forward) {
        this.heading = wrapAngle(this.heading + input.turnAxis * ICE_TURN_RATE * dt);
        if (input.forward) desired = this.heading;
      }
      if (desired !== null) {
        this.turnIntensity = 0;
        this.heading = this.velDir = desired;
        this.speed = SNOW_SPEED;
      } else {
        this.speed = 0;
        this.velDir = this.heading;
        this.turnIntensity = 0;
      }
      this.slip = 0;
    } else {
      const nitro = groundForParams === TileType.NitroIce;
      // Raft decks are rough floe ice: twice the grip, so a full circle fits on the deck.
      const turnRate = (nitro ? NITRO_TURN_RATE : ICE_TURN_RATE * this.perk.turn) * (this.deck ? RAFT_GRIP : 1);
      const baseSpeed = (nitro ? NITRO_SPEED : ICE_SPEED) * this.boostMul;
      this.cursed = groundForParams === TileType.CurseIce;
      const inv = this.cursed ? -1 : 1;
      const maxStep = turnRate * dt;
      let turn = 0;
      if (input.orbit && this.deck && !this.cursed) {
        turn = this.orbitTurn(this.deck, turnRate) * maxStep;
      } else if (input.targetAngle !== null) {
        turn = clamp(angleDiff(input.targetAngle, this.heading) * inv, -maxStep, maxStep);
      } else if (input.turnAxis !== 0) {
        turn = input.turnAxis * inv * maxStep;
      }
      if (!(input.orbit && this.deck)) this.orbitSign = 0;
      this.heading = wrapAngle(this.heading + turn);
      this.turnIntensity = Math.abs(turn) / maxStep;
      // Velocity direction trails the facing: drift lag.
      const k = 1 - Math.exp(-dt / DRIFT_LAG);
      this.velDir = wrapAngle(this.velDir + angleDiff(this.heading, this.velDir) * k);
      this.slip = angleDiff(this.heading, this.velDir);
      if (this.speed <= 0.01) this.speed = SNOW_SPEED;
      this.speed = approach(this.speed, baseSpeed, SPEED_ACCEL * dt);
    }

    const drift = this.hanging ? AIR_CHAIN_DRIFT : 1;
    this.pos.x += (Math.cos(this.velDir) * this.speed * drift + this.carry.x) * dt;
    this.pos.y += (Math.sin(this.velDir) * this.speed * drift + this.carry.y) * dt;

    const before = surface;
    surface = this.updateSurface(terrain);
    if (before === TileType.Snow && surface !== TileType.Snow && surface !== TileType.Void) {
      this.events.push('leave-snow');
    }

    // ---- Edge / coyote ----
    if (surface === TileType.Void) {
      this.coyote += dt;
      if (this.coyote > this.coyoteLimit) this.events.push('fall');
    } else {
      this.coyote = 0;
      this.coyoteLimit = this.edgeTime;
      this.hanging = false;
    }
  }

  /**
   * Auto-orbit on a raft: steer the centre of the tightest turning circle onto the deck centre.
   * Full lock most of the time; when the circle is off-centre, briefly run straight while the
   * velocity points toward where the circle should move. Returns -1..1 (fraction of max turn).
   */
  private orbitTurn(d: Deck, turnRate: number): number {
    const R = Math.max(this.speed, 0.1) / turnRate;
    const vx = Math.cos(this.velDir);
    const vy = Math.sin(this.velDir);
    // Turning from straight, the drift lag pushes the circle forward by ~v·lag.
    const lead = this.turnIntensity < 0.5 ? this.speed * DRIFT_LAG : 0;
    const centre = (sg: number): { x: number; y: number } => ({
      x: this.pos.x + vx * lead - sg * vy * R,
      y: this.pos.y + vy * lead + sg * vx * R,
    });
    const err = (sg: number): number => {
      const c = centre(sg);
      return Math.hypot(d.x - c.x, d.y - c.y);
    };
    if (this.orbitSign === 0) this.orbitSign = err(1) <= err(-1) ? 1 : -1;
    else if (err(-this.orbitSign) + 0.6 < err(this.orbitSign)) this.orbitSign = -this.orbitSign;
    const c = centre(this.orbitSign);
    const ex = d.x - c.x;
    const ey = d.y - c.y;
    const e = Math.hypot(ex, ey);
    if (e > 0.12 && (vx * ex + vy * ey) / e > 0.6) return 0;
    return this.orbitSign;
  }

  private updateSurface(terrain: Terrain): TileType {
    const s = terrain.surfaceAt(this.pos.x, this.pos.y);
    this.surface = s;
    if (s !== TileType.Void) this.lastGround = s;
    return s;
  }

  private startHop(): void {
    this.hanging = false;
    this.coyoteLimit = this.edgeTime;
    this.hopCooldown = HOP_COOLDOWN * this.perk.hopCooldown;
    this.hopTimer = HOP_DASH_TIME;
    this.hopFrom = { ...this.pos };
    const reach = HOP_DISTANCE * this.perk.hopRange;
    this.hopTo = {
      x: this.pos.x + Math.cos(this.heading) * reach,
      y: this.pos.y + Math.sin(this.heading) * reach,
    };
    // A blink straightens the drift and keeps the current speed.
    this.velDir = this.heading;
    this.slip = 0;
    this.coyote = 0;
    if (this.speed <= 0.01) this.speed = this.lastGround === TileType.Snow ? 0 : ICE_SPEED;
    this.events.push('hop');
  }
}

/** Resolve a raw mouse world position into a target heading (with the deadzone). */
export const mouseTargetAngle = (player: Vec2, mouseWorld: Vec2): number | null => {
  const dx = mouseWorld.x - player.x;
  const dy = mouseWorld.y - player.y;
  if (dx * dx + dy * dy < MOUSE_DEADZONE * MOUSE_DEADZONE) return null;
  return Math.atan2(dy, dx);
};
