export enum TileType {
  Void = 0, // abyss / lava (fall = death)
  Snow = 1, // safe snow (can stand still)
  Ice = 2, // regular sliding ice
  NitroIce = 3, // fast blue ice
  CrackedIce = 4, // thin cracked ice
  CurseIce = 5, // reversed-steering ice
  Finish = 6, // finish ribbon zone
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface CheckpointDef {
  id: number;
  pos: Vec2; // checkpoint centre (must sit on Snow)
  facing: number; // default respawn facing (radians)
}

export type EntityConfig =
  | {
      type: 'saw';
      waypoints: Vec2[]; // at least 2 points, ping-pong or closed loop
      closedLoop?: boolean;
      speed: number; // tiles/s
      radius: number; // default 0.45
      phaseOffset?: number; // 0..1 starting phase
    }
  | {
      type: 'spike';
      pos: Vec2;
      radius: number; // default 0.55
      cycleTime: number; // full cycle seconds, e.g. 2.4
      activeDuration: number; // lethal duration, e.g. 0.7
      telegraphTime: number; // red ring warning, default 0.8
      phaseOffset?: number;
    }
  | {
      type: 'laser';
      pivot: Vec2;
      length: number;
      arms: number; // 1..4 symmetric beams
      angularSpeed: number; // rad/s, + clockwise, - counter-clockwise
      initialAngle?: number;
    }
  | {
      type: 'bumper';
      pos: Vec2;
      radius: number; // default 0.48
    }
  | {
      type: 'raft';
      size: Vec2; // e.g. { x: 2.2, y: 2.2 }
      waypoints: Vec2[];
      speed: number;
      pauseAtEnds?: number;
      phaseOffset?: number;
    }
  | {
      type: 'crystal'; // resets hop cooldown, respawns after 3 s
      pos: Vec2;
      respawnTime?: number;
    }
  | {
      type: 'key';
      id: string;
      pos: Vec2;
    }
  | {
      type: 'gate';
      keyId: string;
      from: Vec2;
      to: Vec2;
    }
  | {
      type: 'star'; // 3 per level, needed for Platinum
      id: number;
      pos: Vec2;
    }
  | {
      type: 'avalanche'; // chasing ice wall
      startPos: Vec2;
      direction: Vec2; // unit vector
      speed: number;
      triggerCheckpointId: number;
      width: number;
    }
  | {
      type: 'wind'; // Frozen Wilds: gusts that push the skater sideways
      from: Vec2; // zone corners
      to: Vec2;
      push: Vec2; // drift while it blows, tiles/s
      cycleTime: number;
      blowTime: number;
      telegraphTime: number;
      phaseOffset?: number;
    }
  | {
      type: 'tide'; // Ember Peaks: lava that washes over a stretch of track
      from: Vec2;
      to: Vec2;
      cycleTime: number;
      activeDuration: number;
      telegraphTime: number;
      phaseOffset?: number;
    }
  | {
      type: 'lantern'; // Spirit Glade: a wisp that lights up the dark once you pass it
      pos: Vec2;
    }
  | {
      type: 'bridge'; // Rainbow Dream: solid only while its colour is switched on
      color: PrismColor;
      from: Vec2;
      to: Vec2;
    }
  | {
      type: 'prism'; // switches the bridge colour
      color: PrismColor;
      pos: Vec2;
    };

/** 0 = pink, 1 = gold. Levels start on pink. */
export type PrismColor = 0 | 1;

export interface LevelData {
  id: number; // 1..15, daily challenge = 999
  chapter: 1 | 2 | 3;
  name: string;
  theme: 'glacier' | 'rift' | 'magma' | 'fairy' | 'rainbow';
  unlockHop: boolean; // false for L1-L5
  parTime: number; // gold target seconds (campaign levels: overridden by the baked par)
  silverMaxDeaths: number; // default 5
  width: number;
  height: number;
  grid: TileType[][]; // grid[y][x]
  spawn: CheckpointDef;
  checkpoints: CheckpointDef[];
  entities: EntityConfig[];
  guideCoins?: Vec2[];
  /** Lanes painted with nitro ice, in travel order (which way the arrows point). */
  nitroPaths?: Vec2[][];
  /** Night level: only the kitten and lit lanterns give light. */
  dark?: boolean;
}
