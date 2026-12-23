import { along } from '../Bot';
import { TileType, type LevelData } from '../types';
import { Course, type LevelDef, bumper, crystalAt, laser, raft } from './course';

/** Mechanics that get a practice room before the first level using them. */
export type Lesson = 'nitro' | 'hop' | 'crystal' | 'cracked' | 'avalanche' | 'laser' | 'bumper' | 'raft' | 'curse' | 'wind' | 'tide' | 'bridge' | 'beat';
/** Mechanics simple enough for a one-line tip. */
export type Tip = 'saw' | 'key' | 'spike' | 'lantern' | 'storm' | 'collapse' | 'leaf';

export interface LessonDef {
  title: string;
  text: string;
  /** Same text for touch players, where the controls differ. */
  touch?: string;
  /** Campaign level that introduces it; clearing that level means it is known. */
  intro: number;
  /** Added later: old saves have cleared the intro level without ever meeting it. */
  late?: boolean;
  build(c: Course): void;
}

const Y = 8.5;
/** Five-wide ice lane with walkable snow on both sides, so steering mistakes are harmless. */
const lane = (c: Course): void => {
  c.rect(6, 4, 33, 12, TileType.Snow).rect(6, 6, 33, 10, TileType.Ice);
};
const home = (c: Course): void => {
  c.via([33, Y]);
};

export const LESSONS: Record<Lesson, LessonDef> = {
  nitro: {
    title: 'Blue ice', intro: 201,
    text: 'You go much <b>faster</b> and turn wider. Steer <b>early</b>!',
    build(c) {
      const pts = [{ x: 9, y: Y }, { x: 13, y: Y }, { x: 18, y: 6 }, { x: 25, y: 11 }, { x: 33, y: Y }];
      c.rect(6, 1, 33, 15, TileType.Snow);
      c.b.corridor(pts, 5, TileType.Ice);
      c.paint(pts.slice(1), 5.6, TileType.NitroIce);
      c.go(...along(pts));
    },
  },
  hop: {
    title: 'Hop unlocked!', intro: 104,
    text: '<b>Click</b> or press <b>Space</b> to blink over gaps. The ring around you shows the recharge.',
    touch: 'Tap <b>HOP</b> (or a 2nd finger) to blink over gaps. The ring around you shows the recharge.',
    build(c) {
      lane(c);
      c.rect(17, 4, 18, 12, TileType.Void);
      home(c);
    },
  },
  crystal: {
    title: 'Energy crystal', intro: 105,
    text: 'Grabbing it <b>recharges your hop</b>, even in mid-air. Hop, grab, <b>hop again</b>!',
    build(c) {
      lane(c);
      c.rect(16, 4, 18, 12, TileType.Void).add(crystalAt(17.6, Y));
      home(c);
    },
  },
  cracked: {
    title: 'Thin ice', intro: 110,
    text: 'It <b>breaks behind you</b> and grows back later. Keep moving, never circle back.',
    build(c) {
      lane(c);
      c.rect(13, 4, 22, 12, TileType.CrackedIce);
      home(c);
    },
  },
  avalanche: {
    title: 'Avalanche', intro: 107, late: true,
    text: 'It chases you as soon as you move. <b>Don\'t stop</b> and take the short line!',
    build(c) {
      lane(c);
      c.add({ type: 'avalanche', startPos: { x: -2, y: Y }, direction: { x: 1, y: 0 }, speed: 3.6, triggerCheckpointId: 0, width: 13 });
      home(c);
    },
  },
  laser: {
    title: 'Laser beams', intro: 204,
    text: 'Wait on the <b>snow</b>, watch the beam turn, then slide through. Hopping passes over it.',
    build(c) {
      lane(c);
      c.rect(11, 6, 13, 10, TileType.Snow).go({ to: { x: 12.5, y: Y }, stop: true });
      c.add(laser(22, 3, 7.5, 2, 1.1, 0));
      home(c);
    },
  },
  bumper: {
    title: 'Bumpers', intro: 204,
    text: 'They <b>bounce</b> you away and give a short speed boost. Harmless, unless you land badly!',
    build(c) {
      lane(c);
      c.add(bumper(16, 9.1, 0.5), bumper(23, 7.9, 0.5));
      home(c);
    },
  },
  raft: {
    title: 'Rafts', intro: 301,
    text: 'Slide on, then keep the <b>cursor on the raft</b> to circle. Point at the shore to leave.',
    touch: 'Slide on, then <b>let go</b> to circle. Drag toward the shore to leave.',
    build(c) {
      const from = { x: 13.5, y: Y };
      const to = { x: 23.5, y: Y };
      c.rect(6, 4, 7, 12, TileType.Snow).rect(6, 6, 7, 10, TileType.Ice).rect(8, 4, 10, 12, TileType.Snow);
      c.rect(26, 4, 33, 12, TileType.Snow).rect(26, 6, 33, 10, TileType.Ice);
      c.add(raft(4, from, to, 2.4, 1, 0));
      c.go(
        { to: { x: 10, y: Y }, stop: true },
        { to: { x: 30, y: Y }, until: (w, p) => !!w.raftAt(p.pos.x, p.pos.y) },
        { raftOrbit: true, until: (w, p) => w.rafts[0]!.pos.x > to.x - 0.2 && Math.abs(Math.atan2(Math.sin(p.heading), Math.cos(p.heading))) < 0.3 },
      );
      home(c);
    },
  },
  curse: {
    title: 'Purple ice', intro: 305,
    text: 'Your steering is <b>reversed</b> here. Aim left to go right, and make small moves.',
    build(c) {
      lane(c);
      c.rect(13, 6, 24, 10, TileType.CurseIce);
      c.via([14, Y], [18, 7.6], [23, 9.4]);
      home(c);
    },
  },
  wind: {
    title: 'Gusts', intro: 109, late: true,
    text: 'The arrows <b>blink</b>, then the wind pushes you that way. <b>Steer against it</b>.',
    build(c) {
      lane(c);
      const gust = { cycleTime: 2.8, blowTime: 1.4, telegraphTime: 0.7 };
      c.add({ type: 'wind', from: { x: 11, y: 5 }, to: { x: 19, y: 12 }, push: { x: 0, y: 1.8 }, ...gust });
      c.add({ type: 'wind', from: { x: 22, y: 5 }, to: { x: 30, y: 12 }, push: { x: 0, y: -1.8 }, phaseOffset: 0.4, ...gust });
      home(c);
    },
  },
  tide: {
    title: 'Lava tide', intro: 202, late: true,
    text: 'Dark ice gets <b>flooded with lava</b> again and again. Wait on the snow and follow <b>right behind</b> the wave.',
    build(c) {
      lane(c);
      c.rect(11, 6, 13, 10, TileType.Snow).go({ to: { x: 12.5, y: Y }, stop: true });
      for (let i = 0; i < 3; i++) c.add({ type: 'tide', from: { x: 16 + i * 5.5, y: 5 }, to: { x: 19.5 + i * 5.5, y: 12 }, cycleTime: 2.8, activeDuration: 0.9, telegraphTime: 0.8, phaseOffset: -(i * 5.5) / 5.2 / 2.8 });
      home(c);
    },
  },
  bridge: {
    title: 'Rainbow bridges', intro: 401, late: true,
    text: 'A bridge is only there while its <b>colour</b> is on. Slide over the <b>matching gem</b> before you reach it!',
    build(c) {
      lane(c);
      c.rect(20, 4, 26, 12, TileType.Void);
      c.add({ type: 'prism', color: 1, pos: { x: 13, y: 7.3 } }, { type: 'prism', color: 0, pos: { x: 13, y: 9.7 } });
      c.add({ type: 'bridge', color: 1, from: { x: 20, y: 6 }, to: { x: 27, y: 11 } });
      c.via([10, 7.5], [13, 7.3, 0.5], [18, Y]);
      home(c);
    },
  },
  beat: {
    title: 'Beat ice', intro: 408, late: true,
    text: 'The two colours <b>take turns</b>. Wait on the snow, go when the first one <b>opens</b>, and keep the rhythm!',
    build(c) {
      lane(c);
      c.rect(11, 6, 13, 10, TileType.Snow).go({ to: { x: 12.5, y: Y }, stop: true });
      c.rect(14, 4, 29, 12, TileType.Void);
      c.beat(0, [{ x: 15, y: Y }, { x: 21, y: Y }], 3, 4).beat(1, [{ x: 22, y: Y }, { x: 29, y: Y }], 3, 4);
      home(c);
    },
  },
};

export const TIPS: Record<Tip, { text: string; intro: number; late?: boolean }> = {
  saw: { text: '<b>Saws</b> follow a fixed path. Wait on the snow, then slip past', intro: 102 },
  key: { text: 'Grab the <b>key</b> first: a locked gate is deadly', intro: 106 },
  spike: { text: '<b>Spikes</b> pop up when their ring fills. Cross right after they drop', intro: 105 },
  lantern: { text: 'It\'s dark! Pass the <b>wisps</b> to light the way: they stay lit, even after a fall', intro: 306, late: true },
  storm: { text: 'Blizzard! When everything turns white, steer between the <b>orange flags</b>', intro: 114, late: true },
  leaf: { text: '<b>Lily pads</b> sink soon after you land. Grab the crystal and hop on', intro: 302, late: true },
  collapse: { text: 'The track <b>crumbles behind you</b>. Go, and don\'t look back!', intro: 214, late: true },
};

const LESSON_ORDER = Object.keys(LESSONS) as Lesson[];

/** Every taught mechanic present in a level, in teaching order. */
export const mechanicsIn = (lv: LevelData): { lessons: Lesson[]; tips: Tip[] } => {
  const has = new Set<string>(lv.entities.map((e) => e.type));
  if (lv.unlockHop) has.add('hop');
  if (lv.storm) has.add('storm');
  if (!lv.dark) has.delete('lantern'); // just pretty by day
  for (const row of lv.grid) {
    for (const t of row) {
      if (t === TileType.NitroIce) has.add('nitro');
      else if (t === TileType.CrackedIce) has.add('cracked');
      else if (t === TileType.CurseIce) has.add('curse');
    }
  }
  return { lessons: LESSON_ORDER.filter((m) => has.has(m)), tips: (Object.keys(TIPS) as Tip[]).filter((m) => has.has(m)) };
};

/** A ten-second room for one mechanic: no stars, one spawn, in the look of the world it leads to. */
export const practiceRoom = (m: Lesson, theme: LevelData['theme']): LevelDef => {
  const c = new Course({ id: 900 + LESSON_ORDER.indexOf(m), chapter: 1, name: LESSONS[m].title, theme, unlockHop: LESSONS[m].intro >= LESSONS.hop.intro, parTime: 99, width: 42, height: 17 });
  c.pad(4, 8, 0);
  LESSONS[m].build(c);
  c.finish(34, 6, 37, 10);
  return c.build();
};
