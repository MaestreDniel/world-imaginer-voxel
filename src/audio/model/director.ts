/**
 * The director (SP8c1 spec §5.3): from the listener's answer to a weight for each place, each frame. Pure, on the time
 * it is given, no allocation: it fills one `Scene` again and again.
 *
 * It reckons in power, the square of a weight. First the aim: the cave alone, or the land's biomes, the sea, the river
 * and the high wind, three places at most. It stays as it was while there is no answer and under water (spec §5.5); but
 * after a jump to where there is none yet, for `HOLD_S` alone. Then the power goes to the aim in a straight line, all the
 * places together, so that their powers go on adding up. The roof, the deep sea and the high wind's own level are dB on
 * top.
 */
import { CAVE_BIOME, SEA_LEVEL } from '../../core/constants';
import { detCos, detExp, detLog, detSin } from '../../core/detMath';
import { PLACES, UNITS, type UnitId } from '../keys';
import type { Scene } from '../types';
import type { BiomeTable } from './biomePlaces';
import { HEARD, NONE, WHERE } from './listen';

/** The caller fills the same object again. */
export interface DirectorInput {
  /** The listener's answer. */
  heard: Int32Array;
  /** The eye. */
  x: number;
  y: number;
  z: number;
  /** 1 − dayFactor(t). */
  night: number;
  /** Seconds since the last step. */
  dt: number;
  /** A teleport, on the step whose `heard` starts afresh. */
  jumped: boolean;
  /** Whether all the sounds of a unit (an index of UNITS) are made. */
  ready(unit: number): boolean;
}

export interface Director { step(i: DirectorInput): Scene }

const unitOf = (u: UnitId): number => UNITS.indexOf(u);
const FOREST = unitOf('forest');
const FOREST_NIGHT = unitOf('forest-night');
const SNOW = unitOf('snow');
const MOUNTAIN = unitOf('mountain');
const COAST = unitOf('coast');
const RIVER = unitOf('river');
const CAVE = unitOf('cave');
const SKY = unitOf('sky');
/** The place of each `CAVE_BIOME`. */
const CAVE_PLACE = new Uint8Array(4);
CAVE_PLACE[CAVE_BIOME.plain] = CAVE;
CAVE_PLACE[CAVE_BIOME.lush] = unitOf('lush-cave');
CAVE_PLACE[CAVE_BIOME.dripstone] = unitOf('dripstone-cave');
CAVE_PLACE[CAVE_BIOME.abyss] = unitOf('abyss');

/** Places that sound at once; the high wind is not counted. */
const MOST = 3;
/** Less power than this (−30 dB) is no want: it would take a place's turn for nothing. */
const LEAST = 1e-3;
/** A falling power under this (−60 dB) is silence. */
const SILENT = 1e-6;

/** Seconds for a whole change of power, from 0 to 1, and after a jump or for the first answer. A part takes its part. */
const MOVE_S = 3.5;
const FAST_S = 1;
/** So many times as fast does a place go that makes room: half of the land, the most that one can be, in 0.5 s. */
const ROOM_RATE = 3.5;
/** Seconds of want before a place is needed. */
const WANT_S = 0.5;
/** Seconds that what sounds may wait for a place that is not made, or, after a jump, not known. */
const HOLD_S = 3;
/** Time constant of the echoes' sends, of the roof and of the deep sea's fall. */
const SMOOTH_S = 0.7;

const HIGH_FROM = 110;
const HIGH_TO = 150;
/** Blocks to open water: full, and silent. */
const WATER_FULL = 8;
const WATER_NONE = 64;
/** Blocks from the nearest land: where the deep sea starts to fall, and where it has. */
const DEEP_FROM = 32;
const DEEP_TO = 64;
const DEEP_DB = -4;
/** Blocks over the natural ground, or the water on it. */
const SKY_FROM = 24;
const SKY_TO = 96;
const SKY_DB = -4;
const ROOF_DB = -15;
const RAYS = 14;
const SKY_LIGHT = 15;
/** The open's index in the two tables below: the whole sky, no ray shut. */
const OPEN_AIR = SKY_LIGHT * (RAYS + 1);

// What needs an exponential, a logarithm or a sine is reckoned once, here: a call left uninlined boxes its numbers.
const factor = (db: number): number => detExp((db * Math.LN10) / 20);
const SKY_GAIN = factor(SKY_DB);
/** How shut in the eye is, 0…1, and the roof's gain, by sky light × (RAYS + 1) + blocked. */
const SHUT = Float64Array.from({ length: (SKY_LIGHT + 1) * (RAYS + 1) }, (_v, i) =>
  (1 - Math.floor(i / (RAYS + 1)) / SKY_LIGHT) * ((i % (RAYS + 1)) / RAYS));
const ROOF_GAIN = SHUT.map((v) => factor(ROOF_DB * v));
/** The deep sea's gain, by 64ths of its fall. */
const DEEP_STEPS = 64;
const DEEP_GAIN = Float64Array.from({ length: DEEP_STEPS + 1 }, (_v, i) => factor((DEEP_DB * i) / DEEP_STEPS));
/** The tunnel's and the cave's share of the echo, by the rays' mean in 1/64 block over 2 blocks: alone at 2, and at 8. */
const SMALL = 2 * 64;
const LARGE = 8 * 64;
const quarter = (i: number): number => ((detLog((SMALL + i) / SMALL) / Math.LN2 / 2) * Math.PI) / 2;
const TUNNEL_SHARE = Float64Array.from({ length: LARGE - SMALL + 1 }, (_v, i) => (i === LARGE - SMALL ? 0 : detCos(quarter(i))));
const CAVE_SHARE = Float64Array.from({ length: LARGE - SMALL + 1 }, (_v, i) => (i === LARGE - SMALL ? 1 : detSin(quarter(i))));
/** All but the caves and the abyss. */
const outdoors = (u: number): boolean => u < CAVE || u === SKY;

// These two write their fraction into `near`: one that a call returns may be boxed. So is the clamp written out.
const SEA_NEAR = 0, RIVER_NEAR = 1, LAND_FAR = 2;

/** How near open water is, 0…1; its point is at the sea's level. */
function nearWater(i: DirectorInput, at: number, near: Float64Array, to: number): void {
  const wx = i.heard[at]!;
  near[to] = 0;
  if (wx === NONE) return;
  const dx = wx - i.x;
  const dy = SEA_LEVEL - i.y;
  const dz = i.heard[at + 1]! - i.z;
  near[to] = Math.max(0, Math.min(1, (WATER_NONE - Math.sqrt(dx * dx + dy * dy + dz * dz)) / (WATER_NONE - WATER_FULL)));
}

/** How far the deep sea has fallen, 0…1. */
function farFromLand(i: DirectorInput, near: Float64Array): void {
  const h = i.heard;
  near[LAND_FAR] = 0;
  if (h[HEARD.seaX] === NONE || h[HEARD.deep] === 0) return;
  near[LAND_FAR] = 1;
  if (h[HEARD.landX] === NONE) return;
  const dx = h[HEARD.landX]! - i.x;
  const dz = h[HEARD.landZ]! - i.z;
  near[LAND_FAR] = Math.max(0, Math.min(1, (Math.sqrt(dx * dx + dz * dz) - DEEP_FROM) / (DEEP_TO - DEEP_FROM)));
}

/** The weakest place of `p` over 0, among those that do not sound where `but` is given; −1: none. */
function weakest(p: Float64Array, but: Float64Array | null): number {
  let at = -1;
  for (let u = 0; u < PLACES.length; u++) {
    if (p[u]! > 0 && (but === null || but[u] === 0) && (at < 0 || p[u]! <= p[at]!)) at = u;
  }
  return at;
}

function countOver0(p: Float64Array): number {
  let n = 0;
  for (let u = 0; u < PLACES.length; u++) if (p[u]! > 0) n++;
  return n;
}

export function createDirector(t: BiomeTable): Director {
  const biomes = t.place.length;
  const scene: Scene = { weight: new Float32Array(UNITS.length), wanted: new Uint8Array(UNITS.length), warmNight: 0, tunnel: 0, cave: 0 };
  /** By UNITS, all in power: where the answer wants each, where it goes in this step, and where it is. */
  const aim = new Float64Array(UNITS.length);
  const goal = new Float64Array(UNITS.length);
  const power = new Float64Array(UNITS.length);
  /** Seconds each has been wanted without a break. */
  const wantedS = new Float64Array(UNITS.length);
  const ahead = new Uint8Array(UNITS.length);
  /** `SEA_NEAR`, `RIVER_NEAR` and `LAND_FAR`. */
  const near = new Float64Array(3);
  /** Aims of what moves on its own, the gains where they are now, for how long a place has been missing, and an answer. */
  const own = { tunnel: 0, cave: 0, warm: 0, roofAim: 1, deepAim: 1, roof: 1, deep: 1, late: 0, lost: 0 };
  /** False until the first answer, and from a jump to the next. */
  let known = false;
  let fast = true;

  /** A dry point of a water biome sounds as itself only in the frozen ones: a drained sea is silent. Ice is counted apart. */
  const sounds = (b: number): boolean => t.water[b] === 0 || t.place[b] === SNOW;

  function aimLand(i: DirectorInput): void {
    const h = i.heard;
    const cells = h[HEARD.cells]!;
    // The natural ground, here and for the height: what the player builds is no mountain, and no ground of its own.
    const up = Math.max(0, Math.min(1, (h[HEARD.naturalY]! - HIGH_FROM) / (HIGH_TO - HIGH_FROM)));
    let wood = 0;
    let warm = 0;
    for (let b = 0; b < biomes; b++) {
      const n = h[HEARD.biome + b]!;
      if (n === 0 || !sounds(b)) continue;
      const place = t.place[b]!;
      const high = t.high[b] === 1 ? up : 0;
      aim[place]! += (n / cells) * (1 - high);
      aim[MOUNTAIN]! += (n / cells) * high;
      if (place !== FOREST) continue;
      wood += n;
      if (t.coldNight[b] === 0) warm += n;
    }
    // The ice of any sea or river is a frozen one's: snow, and the mountain never takes it.
    if (h[HEARD.ice]! > 0) aim[SNOW]! += h[HEARD.ice]! / cells;
    if (wood > 0) own.warm = warm / wood;
    const night = Math.max(0, Math.min(1, i.night));
    aim[FOREST_NIGHT] = aim[FOREST]! * night;
    aim[FOREST]! *= 1 - night;

    nearWater(i, HEARD.seaX, near, SEA_NEAR);
    const sea = near[SEA_NEAR]!;
    for (let u = 0; u < PLACES.length; u++) aim[u]! *= 1 - sea;
    aim[COAST]! += sea;
    nearWater(i, HEARD.riverX, near, RIVER_NEAR);
    aim[RIVER]! += near[RIVER_NEAR]!;

    const height = Math.max(0, Math.min(1, (i.y - h[HEARD.naturalY]! - SKY_FROM) / (SKY_TO - SKY_FROM)));
    for (let u = 0; u < PLACES.length; u++) aim[u]! *= 1 - height;
    aim[SKY] = height;
    for (let u = 0; u < UNITS.length; u++) if (aim[u]! < LEAST) aim[u] = 0;
    for (let n = countOver0(aim); n > MOST; n--) aim[weakest(aim, null)] = 0;
  }

  function lookAhead(h: Int32Array): void {
    ahead.fill(0);
    ahead[CAVE] = 1;
    for (let b = 0; b < biomes; b++) if (h[HEARD.near + b]! > 0 && sounds(b)) ahead[t.place[b]!] = 1;
    if (h[HEARD.nearIce]! > 0) ahead[SNOW] = 1;
    if (h[HEARD.seaX] !== NONE) ahead[COAST] = 1;
    if (h[HEARD.riverX] !== NONE) ahead[RIVER] = 1;
    ahead[FOREST_NIGHT] = ahead[FOREST]!;
  }

  function readAnswer(i: DirectorInput): void {
    const h = i.heard;
    const where = h[HEARD.where]!;
    aim.fill(0);
    if (where === WHERE.cave || where === WHERE.abyss) aim[where === WHERE.abyss ? CAVE_PLACE[CAVE_BIOME.abyss]! : CAVE_PLACE[h[HEARD.caveBiome]!]!] = 1;
    else aimLand(i);
    lookAhead(h);
    // In a fluid only a first answer is read. There the open is open water, whose own dimming is no roof and no cave.
    const at = h[HEARD.fluid] !== 0 && where === WHERE.open ? OPEN_AIR : h[HEARD.sky]! * (RAYS + 1) + h[HEARD.blocked]!;
    own.roofAim = ROOF_GAIN[at]!;
    farFromLand(i, near);
    own.deepAim = DEEP_GAIN[Math.round(near[LAND_FAR]! * DEEP_STEPS)]!;
    const size = Math.max(0, Math.min(LARGE - SMALL, h[HEARD.mean]! - SMALL));
    own.tunnel = SHUT[at]! * TUNNEL_SHARE[size]!;
    own.cave = SHUT[at]! * CAVE_SHARE[size]!;
  }

  /**
   * Room for a place that waits: the weakest of those that go for good gives its power to the strongest land that falls,
   * and that one alone is then crossed with the new place. Without it all would reach 0 together, and the new one would
   * start from silence. False if there is no such pair: what falls then falls as ever.
   */
  function makeRoom(i: DirectorInput): boolean {
    let heir = -1;
    for (let u = 0; u < PLACES.length; u++) {
      if (u !== RIVER && power[u]! > goal[u]! && (heir < 0 || power[u]! > power[heir]!)) heir = u;
    }
    let out = -1;
    for (let u = 0; u < PLACES.length; u++) {
      if (u !== heir && goal[u] === 0 && power[u]! > 0 && (out < 0 || power[u]! < power[out]!)) out = u;
    }
    if (out < 0) return false;
    const left = power[out]! - (i.dt / (fast ? FAST_S : MOVE_S)) * ROOM_RATE;
    const given = left < SILENT ? power[out]! : power[out]! - left;
    power[out] = left < SILENT ? 0 : left;
    // The river is over the land: its power is not the land's.
    if (out !== RIVER) power[heir]! += given;
    return true;
  }

  /** One step of the power to the aim. */
  function move(i: DirectorInput): void {
    let sounding = false;
    let missing = 0;
    // What the ready ones take, and what the others could hold; the river is over the land, in neither.
    let taken = 0;
    for (let u = 0; u < UNITS.length; u++) {
      if (power[u]! > 0) sounding = true;
      const here = aim[u]! > 0 && (power[u]! > 0 || i.ready(u));
      goal[u] = here ? aim[u]! : 0;
      if (!here) missing += aim[u]!;
      else if (u !== RIVER) taken += aim[u]!;
    }
    // The wait counts from the first place that was missing until all that is wanted is there, whatever it is by then.
    const holds = own.late < HOLD_S;
    if (missing > 0 || own.late > 0) own.late += i.dt;
    // A fourth place waits for its turn.
    let waiting = false;
    let free = MOST - countOver0(power);
    for (let u = 0; u < PLACES.length; u++) if (goal[u]! > 0 && power[u] === 0) free--;
    for (; free < 0; free++) {
      goal[weakest(goal, power)] = 0;
      waiting = true;
    }
    if (waiting && makeRoom(i)) return;
    // While a place is not made, what falls stays in its stead, as much of it as the missing one would have;
    // the river by the same part, out of the sum.
    if (missing > 0 && sounding && holds) {
      let falling = 0;
      for (let u = 0; u < UNITS.length; u++) if (u !== RIVER) falling += Math.max(0, power[u]! - goal[u]!);
      const share = Math.max(0, Math.min(missing, 1 - taken));
      const held = share < falling ? share / falling : share > 0 ? 1 : 0;
      for (let u = 0; u < UNITS.length; u++) goal[u]! += Math.max(0, power[u]! - goal[u]!) * held;
    }

    let far = 0;
    for (let u = 0; u < UNITS.length; u++) far = Math.max(far, Math.abs(goal[u]! - power[u]!));
    const part = i.dt / (fast ? FAST_S : MOVE_S);
    for (let u = 0; u < UNITS.length; u++) {
      if (part >= far) power[u] = goal[u]!;
      else power[u]! += (goal[u]! - power[u]!) * (part / far);
      if (goal[u] === 0 && power[u]! < SILENT) power[u] = 0;
    }
    if (missing === 0 && !waiting && part >= far) {
      own.late = 0;
      if (known) fast = false;
    }
  }

  return {
    step(i) {
      if (i.jumped) {
        known = false;
        fast = true;
      }
      const h = i.heard;
      // The cave is known from the rays; the open and a room need the biomes, a whole grid.
      const first = !known;
      if (h[HEARD.loaded] === 1 && (h[HEARD.fluid] === 0 || first) && (h[HEARD.where]! >= WHERE.cave || h[HEARD.passes]! > 0)) {
        readAnswer(i);
        known = true;
      }
      // Two writes, as for `wantedS` below.
      if (known) own.lost = 0;
      else own.lost += i.dt;
      if (own.lost >= HOLD_S) aim.fill(0);
      const { weight, wanted } = scene;
      for (let u = 0; u < UNITS.length; u++) {
        // Three writes: one of a choice between whole numbers and a fraction boxes the fraction.
        if (aim[u] === 0) wantedS[u] = 0;
        else if (first && known) wantedS[u] = WANT_S;
        else wantedS[u]! += i.dt;
        wanted[u] = wantedS[u]! >= WANT_S ? 2 : ahead[u]!;
      }

      const smooth = i.dt / (i.dt + SMOOTH_S);
      // From silence there is nothing to smooth.
      let silent = true;
      for (let u = 0; u < UNITS.length; u++) if (power[u]! > 0) silent = false;
      own.roof += (own.roofAim - own.roof) * (silent ? 1 : smooth);
      own.deep += (own.deepAim - own.deep) * (silent ? 1 : smooth);
      const turn = power[FOREST_NIGHT] === 0 ? 1 : i.dt / MOVE_S;
      scene.warmNight += Math.max(-turn, Math.min(turn, own.warm - scene.warmNight));
      scene.tunnel += (own.tunnel - scene.tunnel) * smooth;
      scene.cave += (own.cave - scene.cave) * smooth;

      move(i);
      for (let u = 0; u < UNITS.length; u++) weight[u] = Math.sqrt(power[u]!) * (outdoors(u) ? own.roof : 1);
      weight[COAST]! *= own.deep;
      weight[SKY]! *= SKY_GAIN;
      return scene;
    },
  };
}
