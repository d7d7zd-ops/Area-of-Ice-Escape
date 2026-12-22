/**
 * Global tuning constants. 1 tile = 1.0 world unit. All physics runs at a fixed 60 Hz step.
 */

// ---- Simulation ----
export const FIXED_DT = 1 / 60;
/** Clamp for a single real frame delta, prevents tunnelling after tab switches. */
export const MAX_FRAME_DT = 0.05;
/** Safety cap on fixed steps simulated per rendered frame. */
export const MAX_STEPS_PER_FRAME = 5;

// ---- Player movement ----
export const ICE_SPEED = 5.2; // tiles/s
export const ICE_TURN_RATE = 4.19; // rad/s (240°/s) -> Rmin ≈ 1.24 tiles
export const NITRO_SPEED = 7.5; // tiles/s
export const NITRO_TURN_RATE = 3.32; // rad/s (190°/s) -> Rmin ≈ 2.26 tiles
export const SNOW_SPEED = 4.4; // tiles/s, zero inertia
/** Velocity direction lags behind facing by this time constant (drift feel). */
export const DRIFT_LAG = 0.08; // s
/** How fast the scalar speed converges to the surface's base speed. */
export const SPEED_ACCEL = 14; // tiles/s²

/** Turn-rate multiplier on raft decks (rough floe ice): radius 1.24 → 0.62 tiles. */
export const RAFT_GRIP = 2;

// ---- Hop (micro blink) ----
export const HOP_DISTANCE = 2.2; // tiles
export const HOP_COOLDOWN = 2.5; // s
export const HOP_DASH_TIME = 0.06; // s, visual displacement duration
/** Hop presses are buffered for this long if they arrive a hair too early. */
export const HOP_BUFFER = 0.15; // s

// ---- Body / hit detection ----
export const VISUAL_R = 0.4; // tiles
export const HITBOX_R = 0.26; // tiles (forgiving, ~65% of the visual)
export const COYOTE_TIME = 0.06; // s over the void before falling
/**
 * Crystal chains: a blink that ends over the void with the hop already recharged (a crystal was
 * grabbed mid-blink) hangs in the air this long, drifting slowly, so the next blink is humane.
 */
export const AIR_CHAIN_GRACE = 0.4; // s
export const AIR_CHAIN_DRIFT = 0.3; // speed multiplier while hanging
/** Crystal pickup reach (generous: they are grabbed at blink speed). */
export const CRYSTAL_PICKUP_R = 0.85; // tiles

// ---- Terrain ----
export const CRACK_DELAY = 0.35; // s from first touch to collapse
export const CRACK_RESTORE = 5.0; // s until a collapsed tile reforms

// ---- Bumper ----
export const BUMPER_IMPULSE = 1.15; // speed multiplier after a bounce
export const BUMPER_HOLD = 0.25; // s at full impulse before decaying

// ---- Frost Rush (full Frost Energy on levels without the hop) ----
export const RUSH_IMPULSE = 1.3; // speed multiplier
export const RUSH_TIME = 1.3; // s at full speed before decaying

// ---- Input ----
/** Mouse must be at least this far (tiles) from the player to steer. */
export const MOUSE_DEADZONE = 0.35;
/** Mouse travel (px) needed to hand control back from keyboard to mouse. */
export const MOUSE_REACQUIRE_PX = 15;
/** Touch drag distance (px) before the virtual stick produces a heading. */
export const STICK_DEADZONE_PX = 12;

// ---- Death / respawn timeline ----
export const DEATH_HITSTOP = 0.07; // s
export const DEATH_RESPAWN_AT = 0.32; // s (camera pull ends, player re-appears)
export const SPAWN_POP_TIME = 0.22; // s bounce-in animation

// ---- Camera ----
/** The camera leads by this many seconds of travel, so faster ice shows more of the road. */
export const CAMERA_LOOK_TIME = 2.8 / ICE_SPEED;
/** …but never by more than this fraction of the view on either axis. */
export const CAMERA_LOOK_MAX = 0.3;
/** Portrait screens zoom out until at least this many tiles fit across. */
export const CAMERA_MIN_TILES_X = 14;
export const CAMERA_FOLLOW_RATE = 7.5; // 1/s exponential follow
export const CAMERA_LOOK_RATE = 3.2; // 1/s look-ahead vector smoothing
/** Target number of tiles² visible on screen; scale adapts to viewport area. */
export const CAMERA_VISIBLE_AREA = 235;
export const CAMERA_MIN_PX = 26;
export const CAMERA_MAX_PX = 120;

// ---- Rendering ----
export const MAX_DPR = 2;
export const getDpr = (): number => Math.min(window.devicePixelRatio || 1, MAX_DPR);

// ---- Palettes ----
export interface ThemePalette {
  abyss: string;
  iceTop: string;
  iceSide: string;
  hazard: string;
}

export type ThemeId = 'glacier' | 'rift' | 'magma' | 'fairy' | 'rainbow';

/** Same danger colour in every world, never used by scenery, so it can be learned once. */
export const HAZARD = '#FF2456';
/** Dark outline around every hazard: readable on any ice. */
export const HAZARD_EDGE = '#2B0616';

export const THEMES: Record<ThemeId, ThemePalette> = {
  glacier: { abyss: '#0B1D3A', iceTop: '#5CE1E6', iceSide: '#1E6B8C', hazard: HAZARD },
  rift: { abyss: '#140B2D', iceTop: '#63F5FF', iceSide: '#284B8A', hazard: HAZARD },
  magma: { abyss: '#1F0B0B', iceTop: '#74EBD5', iceSide: '#2C5364', hazard: HAZARD },
  /** Spirit Glade: jade crystal ice under a firefly night. */
  fairy: { abyss: '#08201F', iceTop: '#7CF2C9', iceSide: '#1D6B60', hazard: HAZARD },
  /** Rainbow Dream: pastel candy ice in a twilight sky. */
  rainbow: { abyss: '#4E3C9C', iceTop: '#D2F0FF', iceSide: '#7C66D6', hazard: HAZARD },
};

export const TILE_COLORS = {
  snowTop: '#F4FAFF',
  snowSide: '#9FB7CC',
  nitro: '#1E90FF',
  cracked: '#B8D8E8',
  curse: '#A855F7',
  finishA: '#FFFFFF',
  finishB: '#22335C',
};
