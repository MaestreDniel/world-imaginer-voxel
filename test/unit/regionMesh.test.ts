import { Frustum, Matrix4, PerspectiveCamera, Quaternion, Sphere, Vector3, type BufferAttribute, type Camera, type Material, type Mesh, type Object3D } from 'three';
import { describe, expect, test } from 'vitest';
import { REVEAL_NEVER } from '../../src/core/constants';
import { MESH_PASS_CUTOUT, MESH_PASS_OPAQUE, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY, ROW_INTS, type ColumnMeshPayload } from '../../src/mesh/column';
import { createMaterialSystem, type MaterialSystem, type MaterialVariant } from '../../src/render/materials/index';
import { RESERVATION } from '../../src/render/regionGrid';
import { createFreeList, firstFit, giveRange, HIDDEN_RANGES_MAX, takeFirstFit } from '../../src/render/regionMesh';
import {
  createRevealProbe, createSectionRenderer, createSectionRendererCounts, regionOf, selectSectionRenderer,
  type RevealProbe, type SectionRenderer, type SectionRendererCounts,
} from '../../src/render/sectionRenderer';
import { GHOST_ORDER, XRAY_ORDER } from '../../src/render/selection';
import { createFlatColorArray } from '../../src/render/textureArray';
import { fakePayload, revealFall, revealFallHidden, revealKey, revealPayload, type FakeRow, type Listed } from './fixtures/payloads';
import {
  fakeGate, indexSum, opaque, pumpAll, regionObjects, revealNeighbours, sectionRendererContract, SELF, UNBOUNDED, visibleIndices, water,
  wireReveal,
} from './sectionRendererContract';

sectionRendererContract('mesh');

const ALBEDO = createFlatColorArray();
const system = (variant: MaterialVariant): MaterialSystem => createMaterialSystem({ variant, ao: true, smoothLight: true }, ALBEDO);

/**
 * Region (−1, 2): the four corner columns (local (0, 0), (7, 7), (0, 7), (7, 0)), with sections at sy 0 and 23 and
 * every pass. Each row's first vertex is moved to the section's (0, 0, 0) corner and its last to (128, 128, 128), so the
 * merged positions reach the region's corners (1024, 3072, 1024 at most).
 */
const CORNER_COLUMNS: ReadonlyArray<{ readonly cx: number; readonly cz: number; readonly rows: readonly FakeRow[] }> = [
  { cx: -8, cz: 16, rows: [{ sy: 0, pass: 0, quads: 2 }, { sy: 5, pass: 2, quads: 1 }] },
  { cx: -1, cz: 23, rows: [{ sy: 23, pass: 0, quads: 1 }, { sy: 23, pass: 1, quads: 2 }] },
  { cx: -8, cz: 23, rows: [{ sy: 10, pass: 0, quads: 3 }] },
  { cx: -1, cz: 16, rows: [{ sy: 7, pass: 2, quads: 2 }, { sy: 7, pass: 0, quads: 1 }, { sy: 0, pass: 1, quads: 1 }] },
];

function cornerPayloads(): ColumnMeshPayload[] {
  return CORNER_COLUMNS.map(({ cx, cz, rows }) => {
    const p = fakePayload(cx, cz, rows.map((r) => ({ ...r })));
    for (let o = 0; o < p.rows.length; o += ROW_INTS) {
      const first = p.rows[o + 2]!;
      const last = first + p.rows[o + 3]! - 1;
      p.position.set([0, 0, 0, 0], 4 * first);
      p.position.set([128, 128, 128, 0], 4 * last);
    }
    return p;
  });
}

/** Stages `ps` (seq 1, in this order), uploads them all under an unbounded gate and reveals the root. */
function built(ps: readonly ColumnMeshPayload[], materials = system('mesh')): SectionRenderer {
  const r = createSectionRenderer('mesh', materials);
  for (const p of ps) r.stage(p, 1);
  pumpAll(r);
  r.revealAll();
  return r;
}

function meshes(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if ((o as Mesh).isMesh) out.push(o as Mesh);
  });
  return out;
}

const passOf = (m: Mesh): number => m.userData['pass'] as number;
const counts = (r: SectionRenderer): SectionRendererCounts => r.counts(createSectionRendererCounts());

/** The arena of `pass` in region (rx, rz). */
const arenaOf = (r: SectionRenderer, pass: number, rx = 0, rz = 0): Mesh | undefined =>
  regionObjects(r.root).find((m) => passOf(m) === pass && m.userData['rx'] === rx && m.userData['rz'] === rz);

/**
 * The meshes three's render call lists under `root`, in scene order (r186 `projectObject`, WebGLRenderer.js:1860-1975):
 * an object whose `visible` is false is skipped with its subtree (`traverseVisible`: no `objects.update`, so no upload,
 * and no draw); a mesh is listed when its layers meet the camera's, it is unculled or meets the frustum, and its material
 * is visible. Each listed mesh is a draw call: `renderBufferDirect` returns before the draw only on a negative count
 * (WebGLRenderer.js:1250), so a zero draw range still draws.
 */
function threeDrawList(root: Object3D, camera: Camera): Mesh[] {
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const out: Mesh[] = [];
  root.traverseVisible((o) => {
    const m = o as Mesh;
    if (m.isMesh !== true || !m.layers.test(camera.layers) || !(m.material as Material).visible) return;
    if (!m.frustumCulled || m.intersectsFrustum(frustum)) out.push(m);
  });
  return out;
}

/** The arena's position, data and index attributes. */
const attributesOf = (m: Mesh): [BufferAttribute, BufferAttribute, BufferAttribute] => [
  m.geometry.getAttribute('position') as BufferAttribute,
  m.geometry.getAttribute('data') as BufferAttribute,
  m.geometry.getIndex()!,
];

/** What three's upload of the arena does after `bufferData` / `bufferSubData`: each attribute's `onUploadCallback`. */
function uploaded(m: Mesh): void {
  for (const a of attributesOf(m)) a.onUploadCallback();
}

/** The non-degenerate triangles of the arena's draw range, each as its three (x, y, z, w, data) corners. */
function drawnTriangles(m: Mesh): string[] {
  const [position, data, index] = attributesOf(m);
  const pos = position.array as Uint16Array;
  const end = Math.min(index.array.length, m.geometry.drawRange.start + m.geometry.drawRange.count);
  const out: string[] = [];
  const corner = (v: number): string => [pos[4 * v], pos[4 * v + 1], pos[4 * v + 2], pos[4 * v + 3], data.array[v]].join(',');
  for (let k = m.geometry.drawRange.start; k + 2 < end; k += 3) {
    const [a, b, c] = [index.array[k]!, index.array[k + 1]!, index.array[k + 2]!];
    if (a === b && b === c) continue;
    out.push([a, b, c].map(corner).join(' '));
  }
  return out;
}

/** The arena positions a payload's rows get at vertex `v0` onwards (region-local, w 0), in row order. */
function placed(p: ColumnMeshPayload): number[] {
  const out: number[] = [];
  for (let o = 0; o < p.rows.length; o += ROW_INTS) {
    const [sy, vs, vc] = [p.rows[o]!, p.rows[o + 2]!, p.rows[o + 3]!];
    for (let k = 0; k < vc; k++) {
      const s = 4 * (vs + k);
      out.push(p.position[s]! + 128 * (p.cx & 7), p.position[s + 1]! + 128 * sy, p.position[s + 2]! + 128 * (p.cz & 7), 0);
    }
  }
  return out;
}

/** The payload's indices rebased to the arena: each row's by its first vertex, the column's rows from vertex `v0`. */
function rebased(p: ColumnMeshPayload, v0: number): number[] {
  const out: number[] = [];
  let v = v0;
  for (let o = 0; o < p.rows.length; o += ROW_INTS) {
    const [vc, is, ic] = [p.rows[o + 3]!, p.rows[o + 4]!, p.rows[o + 5]!];
    for (let k = 0; k < ic; k++) out.push(p.index[is + k]! + v);
    v += vc;
  }
  return out;
}

/** `n` opaque rows of `quads` quads (1,024 quads: 4,096 vertices and 6,144 indices; 32 fill the opaque reservation). */
const big = (n: number, quads = 1024): FakeRow[] => Array.from({ length: n }, (_, k) => ({ sy: k % 24, pass: 0, quads }));
const ROW_V = 4096;
const ROW_I = 6144;
const regionKey = (m: Mesh): string => `${m.userData['rx'] as number},${m.userData['rz'] as number}`;

/** The rows of `ps` in `pass`, in payload order then row order, with each row's local column. */
function rowsOf(ps: readonly ColumnMeshPayload[], pass: number): Array<{ p: ColumnMeshPayload; o: number; r: number }> {
  const out: Array<{ p: ColumnMeshPayload; o: number; r: number }> = [];
  for (const p of ps) {
    for (let o = 0, r = 0; o < p.rows.length; o += ROW_INTS, r++) if (p.rows[o + 1] === pass) out.push({ p, o, r });
  }
  return out;
}

/** The section sphere of row `r` in the region's 1/8-block units: the payload's × 8, shifted to the section. */
function sectionSphere(p: ColumnMeshPayload, o: number, r: number): Sphere {
  const lx = p.cx & 7;
  const lz = p.cz & 7;
  const sy = p.rows[o]!;
  const s = 4 * r;
  return new Sphere(
    new Vector3(8 * p.spheres[s]! + 128 * lx, 8 * p.spheres[s + 1]! + 128 * sy, 8 * p.spheres[s + 2]! + 128 * lz),
    8 * p.spheres[s + 3]!,
  );
}

describe('RegionMesh (SP4a spec §6.2, D2; SP4b spec §4.3)', () => {
  test('the arena holds the revealed rows: Uint16 region-local positions at the corners of every section of a region, data unchanged, indices rebased; each pass\'s arrays are its reservation', () => {
    const ps = cornerPayloads();
    const r = built(ps);
    const ms = meshes(r.root);
    expect(ms.map(passOf).sort()).toEqual([0, 1, 2]);
    for (const m of ms) {
      const position = m.geometry.getAttribute('position');
      const data = m.geometry.getAttribute('data');
      const index = m.geometry.getIndex()!;
      expect(position.array).toBeInstanceOf(Uint16Array);
      expect(position.itemSize).toBe(4);
      expect(position.normalized).toBe(false);
      expect(data.array).toBeInstanceOf(Uint32Array);
      expect(data.itemSize).toBe(1);
      expect(index.array).toBeInstanceOf(Uint32Array);
      const [vertices, indices] = RESERVATION[passOf(m)]!;
      expect(position.count).toBe(vertices);
      expect(data.count).toBe(vertices);
      expect(index.array.length).toBe(indices);
      // The drawn triangles, as (x, y, z, w, data) per corner, against the payload rows placed in the region.
      const want: string[] = [];
      for (const { p, o } of rowsOf(ps, passOf(m))) {
        const lx = p.cx & 7;
        const lz = p.cz & 7;
        const sy = p.rows[o]!;
        const [vs, is, ic] = [p.rows[o + 2]!, p.rows[o + 4]!, p.rows[o + 5]!];
        const corner = (k: number): string => {
          const s = 4 * (vs + k);
          return [p.position[s]! + 128 * lx, p.position[s + 1]! + 128 * sy, p.position[s + 2]! + 128 * lz, 0, p.data[vs + k]!].join(',');
        };
        for (let k = 0; k < ic; k += 3) want.push([0, 1, 2].map((j) => corner(p.index[is + k + j]!)).join(' '));
      }
      expect(drawnTriangles(m).sort()).toEqual(want.sort());
    }
    // The corners of the region: the (0, 0, 0) of local column (0, 0) at sy 0, and the far corner of (7, 7) at sy 23.
    const opaque = ms.find((m) => passOf(m) === MESH_PASS_OPAQUE)!;
    let max = [0, 0, 0];
    let hasOrigin = false;
    for (const t of drawnTriangles(opaque)) {
      for (const v of t.split(' ')) {
        const [x, y, z] = v.split(',').map(Number) as [number, number, number];
        max = [Math.max(max[0]!, x), Math.max(max[1]!, y), Math.max(max[2]!, z)];
        if (x === 0 && y === 0 && z === 0) hasOrigin = true;
      }
    }
    expect(max).toEqual([1024, 3072, 1024]);
    expect(hasOrigin).toBe(true);
    r.dispose();
  });

  test('the region sphere contains every section sphere', () => {
    const ps = cornerPayloads();
    const r = built(ps);
    for (const m of meshes(r.root)) {
      const sphere = m.geometry.boundingSphere;
      expect(sphere).not.toBeNull();
      expect(m.geometry.boundingBox).not.toBeNull();
      for (const { p, o, r: row } of rowsOf(ps, passOf(m))) {
        const s = sectionSphere(p, o, row);
        expect(sphere!.center.distanceTo(s.center) + s.radius).toBeLessThanOrEqual(sphere!.radius + 1e-3);
        expect(m.geometry.boundingBox!.containsPoint(s.center)).toBe(true);
      }
    }
    r.dispose();
  });

  test('one mesh per region and pass', () => {
    // Region (−1, 2) holds every pass; region (0, 0) only opaque and water.
    const ps = [
      ...cornerPayloads(),
      fakePayload(1, 1, [{ sy: 4, pass: 0, quads: 2 }, { sy: 5, pass: 2, quads: 1 }]),
      fakePayload(6, 2, [{ sy: 4, pass: 0, quads: 1 }]),
    ];
    const materials = system('mesh');
    const r = built(ps, materials);
    const ms = meshes(r.root);
    for (const m of ms) expect((m as unknown as { isBatchedMesh?: boolean }).isBatchedMesh).toBeFalsy();
    expect(ms.map((m) => `${regionKey(m)}:${passOf(m)}`).sort()).toEqual(['-1,2:0', '-1,2:1', '-1,2:2', '0,0:0', '0,0:2']);
    expect(r.counts(createSectionRendererCounts()).regions).toBe(2);
    // Culled again once three has uploaded the written ranges.
    for (const m of ms) uploaded(m);
    r.pump(fakeGate(32), 0, 0, 0);
    for (const m of ms) {
      expect(m.frustumCulled).toBe(true);
      expect(m.material).toBe(
        passOf(m) === MESH_PASS_OPAQUE ? materials.terrainOpaque : passOf(m) === MESH_PASS_CUTOUT ? materials.terrainCutout : materials.water,
      );
    }
    r.dispose();
  });

  test('a region whose columns have no rows is built with no mesh', () => {
    const r = built([fakePayload(0, 0, [])]);
    expect(r.counts(createSectionRendererCounts()).regions).toBe(1);
    expect(meshes(r.root)).toHaveLength(0);
    r.dispose();
  });

  test('the region matrix is relative to the origin, scale 1/8', () => {
    const ps = cornerPayloads();
    const r = built(ps);
    for (const origin of [[0, 0, 0], [512, -512, -1024], [-1536, 0, 2048]] as const) {
      r.setOrigin(origin[0], origin[1], origin[2]);
      r.root.updateMatrixWorld(true);
      for (const m of meshes(r.root)) {
        const t = new Vector3();
        const s = new Vector3();
        m.matrixWorld.decompose(t, new Quaternion(), s);
        expect(t.toArray()).toEqual([-128 - origin[0], -64 - origin[1], 256 - origin[2]]);
        expect(s.toArray()).toEqual([1 / 8, 1 / 8, 1 / 8]);
      }
    }
    r.dispose();
  });

  test('the materials are the REGION_MESH variant', () => {
    const materials = system('mesh');
    const r = built(cornerPayloads(), materials);
    const ms = meshes(r.root);
    expect(ms).toHaveLength(3);
    for (const m of ms) {
      const shader = (m.material as unknown as { vertexShader: string }).vertexShader;
      expect(shader).toContain('#define REGION_MESH');
      expect(shader).not.toContain('batching');
    }
    expect(() => createSectionRenderer('mesh', system('batch'))).toThrow(/variant/);
    r.dispose();
  });

  test('sortTranslucent orders translucent regions far to near', () => {
    /** Three regions in a row along x from region (rx0, rz0), each with water and opaque rows. */
    const regions = (rx0: number, rz0: number): ColumnMeshPayload[] =>
      [0, 1, 2].map((k) => fakePayload(8 * (rx0 + k) + 3, 8 * rz0 + 3, [{ sy: 4, pass: 0, quads: 1 }, { sy: 5, pass: 2, quads: 1 }]));
    /** The water meshes' rx, from the lowest renderOrder (drawn first) to the highest. */
    const waterOrder = (r: SectionRenderer): number[] =>
      meshes(r.root)
        .filter((m) => passOf(m) === MESH_PASS_TRANSLUCENT)
        .sort((a, b) => a.renderOrder - b.renderOrder)
        .map((m) => m.userData['rx'] as number);
    const opaqueOrders = (r: SectionRenderer): number[] =>
      meshes(r.root).filter((m) => passOf(m) !== MESH_PASS_TRANSLUCENT).map((m) => m.renderOrder);

    // Near the world origin, with the floating origin at 0.
    const near = built(regions(0, 0));
    near.sortTranslucent(-200, 100, 64);
    expect(waterOrder(near)).toEqual([2, 1, 0]);
    near.sortTranslucent(600, 100, 64);
    expect(waterOrder(near)).toEqual([0, 1, 2]);
    // The region centres are at x 64, 192 and 320: from x 200, region 0 is the farthest, then 2, then 1.
    near.sortTranslucent(200, 100, 64);
    expect(waterOrder(near)).toEqual([0, 2, 1]);
    expect(opaqueOrders(near).every((o) => o === 0)).toBe(true);
    near.dispose();

    // Near (499712, −499712) blocks: the camera is given in scene coordinates, relative to the floating origin.
    const far = built(regions(3904, -3904));
    far.setOrigin(499712, 0, -499712);
    far.sortTranslucent(-200, 100, 64);
    expect(waterOrder(far)).toEqual([3906, 3905, 3904]);
    far.sortTranslucent(600, 100, 64);
    expect(waterOrder(far)).toEqual([3904, 3905, 3906]);
    expect(opaqueOrders(far).every((o) => o === 0)).toBe(true);
    far.dispose();
  });

  test('a live Water toggle on the per-region translucent sort (SP7a spec §6.6, §7, D10, D28; ruling P44): with 3 regions of translucent arenas, 6 toggles over 30 frames: `waterTier` is written once per toggle; no material is created or disposed, every material\'s `version`, `defines`, `vertexShader` and `fragmentShader` unchanged; every arena\'s draw order, draw range and attribute versions unchanged', () => {
    const materials = system('mesh');
    // Three regions in a row along x, each with water and opaque rows.
    const r = built([0, 1, 2].map((k) => fakePayload(8 * k + 3, 3, [{ sy: 4, pass: 0, quads: 1 }, { sy: 5, pass: MESH_PASS_TRANSLUCENT, quads: 2 }])), materials);
    const frame = { t: 0.25, brightness: 0.3, eyeSky: 15, rd: 12, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 };
    materials.setFrameUniforms(frame);
    r.sortTranslucent(-200, 100, 64);

    const reachable = (): Set<Material> => {
      const out = new Set<Material>([materials.terrainOpaque, materials.terrainCutout, materials.water, materials.sky, materials.decodeDebug, materials.ghost, materials.xray]);
      for (const m of meshes(r.root)) out.add(m.material as Material);
      return out;
    };
    const programOf = (m: Material) => {
      const sm = m as Material & { defines?: unknown; vertexShader?: string; fragmentShader?: string };
      return { name: m.name, version: m.version, defines: JSON.stringify(sm.defines ?? null), vertexShader: sm.vertexShader, fragmentShader: sm.fragmentShader };
    };
    const before = reachable();
    const programs = [...before].map(programOf);
    let disposed = 0;
    for (const m of before) m.addEventListener('dispose', () => { disposed++; });
    const arenas = regionObjects(r.root);
    const water = arenas.filter((m) => passOf(m) === MESH_PASS_TRANSLUCENT);
    expect(water).toHaveLength(3);
    // Every arena (opaque and water): its draw order, visibility, draw range and attribute versions.
    const state = () => arenas.map((m) => ({
      region: regionKey(m), pass: passOf(m), order: m.renderOrder, visible: m.visible, range: { ...m.geometry.drawRange },
      versions: attributesOf(m).map((a) => a.version),
    }));
    const state0 = state();
    expect(new Set(water.map((m) => m.renderOrder)).size, 'three distinct water draw orders').toBe(3);

    const tier = materials.water.uniforms['waterTier']!;
    let value = tier.value as number;
    let writes = 0;
    Object.defineProperty(tier, 'value', { get: () => value, set: (v: number) => { writes++; value = v; }, configurable: true });
    expect(value, 'Fancy until the setting says otherwise').toBe(1);
    const toggles: number[] = [];
    for (let f = 0; f < 30; f++) {
      if (f % 5 === 0) {
        const next: 0 | 1 = value === 1 ? 0 : 1;
        materials.setWaterTier(next);
        toggles.push(next);
      }
      frame.seconds += 1 / 60;
      materials.setFrameUniforms(frame);
      r.sortTranslucent(-200, 100, 64);
    }
    expect(toggles).toEqual([0, 1, 0, 1, 0, 1]);
    expect(writes, 'one write per toggle, none per frame').toBe(6);
    expect(value).toBe(1);
    expect(disposed).toBe(0);
    const after = reachable();
    expect([...after]).toEqual([...before]);
    expect([...after].map(programOf)).toEqual(programs);
    expect(regionObjects(r.root)).toEqual(arenas);
    expect(state()).toEqual(state0);
    r.dispose();
  });

  test('the X-ray pass (SP6a spec §5.1, §5.2): a pass-3 arena per region with X-ray rows, over `materials.xray`, of 16,384 vertices and 24,576 indices, at `renderOrder` `XRAY_ORDER`; sortTranslucent orders the water regions and never touches it', () => {
    const materials = system('mesh');
    // Three regions along x, each with opaque, water and X-ray rows.
    const ps = [0, 1, 2].map((k) => fakePayload(8 * k + 3, 3, [
      { sy: 4, pass: 0, quads: 1 }, { sy: 4, pass: 3, quads: 2 }, { sy: 5, pass: 2, quads: 1 }, { sy: 6, pass: 3, quads: 1 },
    ]));
    const r = built(ps, materials);
    // Shown (off, the arenas are invisible: Task 52c), so `visibleIndices` counts their revealed indices.
    r.setXray(true);
    const xray = meshes(r.root).filter((m) => passOf(m) === MESH_PASS_XRAY);
    expect(xray.map((m) => m.userData['rx'] as number).sort()).toEqual([0, 1, 2]);
    for (const m of xray) {
      expect(m.material).toBe(materials.xray);
      expect(m.geometry.getAttribute('position').count).toBe(RESERVATION[MESH_PASS_XRAY]![0]);
      expect(m.geometry.getAttribute('position').count).toBe(16_384);
      expect(m.geometry.getIndex()!.count).toBe(24_576);
      expect(m.renderOrder).toBe(XRAY_ORDER);
      expect(visibleIndices(m)).toBe(18);
    }
    const water = () => meshes(r.root).filter((m) => passOf(m) === MESH_PASS_TRANSLUCENT);
    for (const [x, order] of [[-200, [2, 1, 0]], [600, [0, 1, 2]]] as const) {
      r.sortTranslucent(x, 100, 64);
      expect(water().sort((a, b) => a.renderOrder - b.renderOrder).map((m) => m.userData['rx'] as number)).toEqual(order);
      for (const m of xray) expect(m.renderOrder).toBe(XRAY_ORDER);
      expect(Math.max(...water().map((m) => m.renderOrder))).toBeLessThan(XRAY_ORDER);
    }
    expect(XRAY_ORDER).toBeLessThan(GHOST_ORDER);
    for (const m of meshes(r.root)) if (passOf(m) === MESH_PASS_OPAQUE) expect(m.renderOrder).toBe(0);
    r.dispose();
  });

  test('while the X-ray is off its arenas are invisible, so three\'s render call lists none of them (no draw call, no upload) while their rows keep being written and their pending upload ranges stay bounded; on, they are listed and drawn over their high-water range (Task 52, firefox-1; ruling of Task 52c)', () => {
    const r = createSectionRenderer('mesh', system('mesh'));
    r.stage(fakePayload(0, 0, [opaque(4), { sy: 4, pass: 3, quads: 2 }, { sy: 5, pass: 3, quads: 1 }]), 1);
    pumpAll(r);
    const x = arenaOf(r, MESH_PASS_XRAY)!;
    const o = arenaOf(r, MESH_PASS_OPAQUE)!;
    const camera = new PerspectiveCamera(90, 1, 0.1, 10_000);
    camera.position.set(64, 600, 64);
    camera.lookAt(64, 0, 64);
    camera.updateMatrixWorld();
    const listed = (): Mesh[] => {
      r.root.updateMatrixWorld(true);
      return threeDrawList(r.root, camera);
    };
    // Off (the page's start): the X-ray arena is in the scene but invisible, so three lists only the terrain's arena.
    expect(x.parent).toBe(r.root);
    expect([x.visible, o.visible]).toEqual([false, true]);
    expect(listed()).toEqual([o]);
    // Its draw range is its high-water mark as always (the hidden arena is not zeroed or collapsed).
    expect([x.geometry.drawRange.start, x.geometry.drawRange.count]).toEqual([0, 18]);
    // Rows keep being written into its arrays while it is off; three uploads them when it is next listed.
    const version = (x.geometry.getAttribute('position') as BufferAttribute).version;
    r.stage(fakePayload(1, 0, [{ sy: 6, pass: 3, quads: 4 }]), 1);
    pumpAll(r);
    expect((x.geometry.getAttribute('position') as BufferAttribute).version).toBeGreaterThan(version);
    expect(x.geometry.drawRange.count).toBe(42);
    expect(listed()).toEqual([o]);
    // On: listed (a draw call over (0, 42)); the terrain's arena still listed (over (0, 0) while the X-ray is on, SP6b D24).
    r.setXray(true);
    expect(x.visible).toBe(true);
    expect(listed()).toEqual([o, x]);
    expect(x.geometry.drawRange.count).toBe(42);
    // Off again: not listed.
    r.setXray(false);
    expect(listed()).toEqual([o]);
    // A grown arena (a new geometry, × 1.5) is the same mesh: still invisible while off, listed when on.
    const before = x.geometry;
    r.stage(fakePayload(2, 0, Array.from({ length: 5 }, (_, k) => ({ sy: k, pass: 3 as const, quads: 1024 }))), 1);
    pumpAll(r);
    expect(x.geometry).not.toBe(before);
    expect(x.visible).toBe(false);
    expect(listed()).toEqual([o]);
    r.setXray(true);
    expect(listed()).toEqual([o, x]);
    // A region's X-ray arena created while the X-ray is on is visible at once; created while it is off, invisible.
    r.stage(fakePayload(9, 0, [{ sy: 2, pass: 3, quads: 1 }]), 1);
    pumpAll(r);
    const x1 = arenaOf(r, MESH_PASS_XRAY, 1, 0)!;
    expect(x1.visible).toBe(true);
    r.setXray(false);
    expect([x.visible, x1.visible]).toEqual([false, false]);
    r.stage(fakePayload(17, 0, [{ sy: 2, pass: 3, quads: 1 }]), 1);
    pumpAll(r);
    const x2 = arenaOf(r, MESH_PASS_XRAY, 2, 0)!;
    expect(x2.visible).toBe(false);
    expect(listed().filter((m) => passOf(m) === MESH_PASS_XRAY)).toEqual([]);
    // The terrain arenas never change visibility.
    for (const m of regionObjects(r.root)) if (passOf(m) !== MESH_PASS_XRAY) expect(m.visible).toBe(true);
    r.dispose();
  });

  test('a hidden X-ray arena (never uploaded while off) keeps at most HIDDEN_RANGES_MAX pending ranges per attribute: past it the attribute is sent whole at its next upload, and a visible arena keeps every range (ruling of Task 52c)', () => {
    const r = createSectionRenderer('mesh', system('mesh'));
    r.stage(fakePayload(0, 0, [opaque(1), { sy: 0, pass: 3, quads: 1 }]), 1);
    pumpAll(r);
    const x = arenaOf(r, MESH_PASS_XRAY)!;
    const o = arenaOf(r, MESH_PASS_OPAQUE)!;
    expect(x.visible).toBe(false);
    // 3 × HIDDEN_RANGES_MAX columns of region (0, 0) replaced over and over: every replacement writes rows (position,
    // data) and a reveal and a hide (index) into both arenas; three uploads neither (no render call).
    for (let k = 0; k < 3 * HIDDEN_RANGES_MAX; k++) {
      r.stage(fakePayload(k & 7, (k >> 3) & 7, [opaque(1), { sy: 1 + (k % 20), pass: 3, quads: 1 }]), 2 + k);
      pumpAll(r);
    }
    // Each attribute passed the cap: its ranges were dropped and it waits for one whole upload, adding no range since.
    expect(attributesOf(x).map((a) => a.updateRanges.length)).toEqual([0, 0, 0]);
    // The visible opaque arena keeps every range (three uploads them at its next render call, as before).
    expect(Math.min(...attributesOf(o).map((a) => a.updateRanges.length))).toBeGreaterThan(HIDDEN_RANGES_MAX);
    // Shown again, three's upload of the X-ray arena (its onUpload callbacks) leaves no range pending; the next writes
    // add ranges again.
    r.setXray(true);
    for (const a of attributesOf(x)) a.onUploadCallback();
    r.stage(fakePayload(3, 3, [opaque(1), { sy: 22, pass: 3, quads: 1 }]), 10_000);
    pumpAll(r);
    expect(attributesOf(x).map((a) => a.updateRanges.length > 0)).toEqual([true, true, true]);
    r.dispose();
  });

  test('a column whose pass-3 rows exceed the pass-3 arena makes columnNeed ask for its growth (or a compaction) before its first row', () => {
    const r = createSectionRenderer('mesh', system('mesh'));
    r.stage(fakePayload(1, 1, [{ sy: 4, pass: 3, quads: 1 }]), 1);
    pumpAll(r);
    r.stage(fakePayload(0, 0, Array.from({ length: 5 }, (_, k) => ({ sy: k, pass: 3 as const, quads: 1024 }))), 1);
    const gate = fakeGate(32);
    r.pump(gate, 0, 0, 0);
    expect(gate.granted).toBe(1);
    expect(['grow', 'compact']).toContain(counts(r).lastStructural);
    pumpAll(r);
    expect(r.isRevealed(0, 0)).toBe(true);
    expect(arenaOf(r, MESH_PASS_XRAY)!.geometry.getAttribute('position').count).toBe(24_576);
    r.dispose();
  });

  test('counts(out).structuralMs is finite and ≥ 0', () => {
    const r = built(cornerPayloads());
    const c = r.counts(createSectionRendererCounts());
    expect(c.structuralMs).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(c.structuralMs)).toBe(true);
    r.dispose();
  });
});

describe('RegionMesh\'s arena (SP4b spec §4.3, D15)', () => {
  const make = (): SectionRenderer => createSectionRenderer('mesh', system('mesh'));
  /** Stages `p` (seq 1) and uploads it under an unbounded gate. */
  const add = (r: SectionRenderer, p: ColumnMeshPayload): ColumnMeshPayload => {
    r.stage(p, 1);
    pumpAll(r);
    return p;
  };

  test('the free list: first fit, coalescing on release (three ranges, free the middle and the first: one range from 0)', () => {
    const f = createFreeList(100);
    expect([takeFirstFit(f, 10), takeFirstFit(f, 20), takeFirstFit(f, 30)]).toEqual([0, 10, 30]);
    expect(f).toEqual({ starts: [60], sizes: [40], free: 40 });
    giveRange(f, 10, 20);
    expect(f).toEqual({ starts: [10, 60], sizes: [20, 40], free: 60 });
    giveRange(f, 0, 10);
    expect(f).toEqual({ starts: [0, 60], sizes: [30, 40], free: 70 });
    // First fit: 25 from the range at 0, 35 from the one at 60; 41 fits nowhere.
    expect(firstFit(f, 41)).toBe(-1);
    expect(takeFirstFit(f, 41)).toBe(-1);
    expect(takeFirstFit(f, 25)).toBe(0);
    expect(takeFirstFit(f, 35)).toBe(60);
    expect(f).toEqual({ starts: [25, 95], sizes: [5, 5], free: 10 });
    // Coalescing on both sides; a range given twice throws.
    giveRange(f, 30, 30);
    expect(f).toEqual({ starts: [25, 95], sizes: [35, 5], free: 40 });
    giveRange(f, 60, 35);
    expect(f).toEqual({ starts: [25], sizes: [75], free: 75 });
    expect(() => giveRange(f, 20, 10)).toThrow(/free/);

    // In an arena: columns A, B, C one after another; B freed, then A; a column of A's and B's size takes vertex 0.
    const r = make();
    add(r, fakePayload(0, 0, [opaque(1, 2)]));
    add(r, fakePayload(1, 0, [opaque(1, 3)]));
    const c = add(r, fakePayload(2, 0, [opaque(1, 1)]));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const pos = m.geometry.getAttribute('position').array as Uint16Array;
    const index = m.geometry.getIndex()!.array as Uint32Array;
    expect(Array.from(pos.subarray(4 * 20, 4 * 24))).toEqual(placed(c));
    expect(m.geometry.drawRange.count).toBe(36);
    r.remove(1, 0);
    pumpAll(r);
    r.remove(0, 0);
    pumpAll(r);
    // Only C's range is held: the high-water mark is its end.
    expect(m.geometry.drawRange.count).toBe(36);
    const d = add(r, fakePayload(3, 0, [opaque(1, 5)]));
    expect(Array.from(pos.subarray(0, 4 * 20))).toEqual(placed(d));
    expect(Array.from(index.subarray(0, 30))).toEqual(rebased(d, 0));
    expect(Array.from(index.subarray(30, 36))).toEqual(rebased(c, 20));
    expect(visibleIndices(r.root)).toBe(indexSum([c, d]));
    r.dispose();
  });

  test('a column is hidden by zero indices until the reveal frame, then its rebased indices are written', () => {
    const r = make();
    // An earlier column at vertex 0 and index 0, so the new one's range starts at vertex 4 and index 6.
    const earlier = add(r, fakePayload(1, 0, [opaque(0, 1)]));
    const p = fakePayload(0, 0, [opaque(2, 2), opaque(3, 1), opaque(4, 3)]);
    r.stage(p, 1);
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const pos = m.geometry.getAttribute('position').array as Uint16Array;
    const index = m.geometry.getIndex()!.array as Uint32Array;
    expect(r.pump(fakeGate(2), 0, 0, 0)).toBe(2);
    // The column's whole range is taken at its first row: 24 vertices from 4, 36 indices from 6, all zero.
    expect(m.geometry.drawRange.count).toBe(42);
    expect(Array.from(index.subarray(6, 42))).toEqual(new Array<number>(36).fill(0));
    expect(Array.from(pos.subarray(16, 16 + 4 * 12))).toEqual(placed(p).slice(0, 4 * 12));
    expect(visibleIndices(r.root)).toBe(indexSum([earlier]));
    expect(r.isRevealed(0, 0)).toBe(false);
    expect(r.pump(fakeGate(2), 0, 0, 0)).toBe(1);
    expect(r.isRevealed(0, 0)).toBe(true);
    expect(Array.from(pos.subarray(16, 16 + 4 * 24))).toEqual(placed(p));
    expect(Array.from(index.subarray(6, 42))).toEqual(rebased(p, 4));
    expect(visibleIndices(r.root)).toBe(indexSum([earlier, p]));
    // Removal zeroes the range at once.
    r.remove(0, 0);
    expect(Array.from(index.subarray(6, 42))).toEqual(new Array<number>(36).fill(0));
    expect(visibleIndices(r.root)).toBe(indexSum([earlier]));
    r.dispose();
  });

  test('update ranges are exactly the written ranges, with needsUpdate set (attribute version + 1)', () => {
    const r = make();
    add(r, fakePayload(1, 0, [opaque(0, 1)]));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const [position, data, index] = attributesOf(m);
    uploaded(m);
    const versions = (): number[] => [position.version, data.version, index.version];
    const ranges = (): unknown[] => [position.updateRanges, data.updateRanges, index.updateRanges];
    let before = versions();
    // A column of two rows (8 and 4 vertices) at vertex 4 and index 6: its first row under a one-row gate.
    r.stage(fakePayload(0, 0, [opaque(2, 2), opaque(3, 1)]), 1);
    expect(r.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    expect(ranges()).toEqual([[{ start: 16, count: 32 }], [{ start: 4, count: 8 }], []]);
    expect(versions()).toEqual([before[0]! + 1, before[1]! + 1, before[2]]);
    uploaded(m);
    before = versions();
    // Its second row and the reveal: the vertices of the row, then the column's 18 indices.
    expect(r.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    expect(r.isRevealed(0, 0)).toBe(true);
    expect(ranges()).toEqual([[{ start: 48, count: 16 }], [{ start: 12, count: 4 }], [{ start: 6, count: 18 }]]);
    expect(versions()).toEqual([before[0]! + 1, before[1]! + 1, before[2]! + 1]);
    uploaded(m);
    before = versions();
    // Removal: the zeroed index range only.
    r.remove(0, 0);
    expect(ranges()).toEqual([[], [], [{ start: 6, count: 18 }]]);
    expect(versions()).toEqual([before[0], before[1], before[2]! + 1]);
    uploaded(m);
    before = versions();
    // The release frees the ranges and writes nothing.
    expect(r.pump(fakeGate(32), 0, 0, 0)).toBe(2);
    expect(ranges()).toEqual([[], [], []]);
    expect(versions()).toEqual(before);
    expect(m.geometry.drawRange.count).toBe(6);
    r.dispose();
  });

  test('compaction at ≥ 40 % free space moves the live columns down in place (same arrays, no reallocation) and uploads the whole attribute', () => {
    const r = make();
    // A, B, C, D of 8, 10, 6 and 8 rows fill the opaque reservation (32 rows of 4,096 vertices = 131,072).
    add(r, fakePayload(0, 0, big(8)));
    const b = add(r, fakePayload(1, 0, big(10)));
    add(r, fakePayload(2, 0, big(6)));
    const d = add(r, fakePayload(3, 0, big(8)));
    r.remove(0, 0);
    r.remove(2, 0);
    pumpAll(r);
    // 14 of 32 rows free (43.75 %), in two ranges of 8 and 6 rows: E's 10 rows fit in neither.
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    uploaded(m);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(m.frustumCulled).toBe(true);
    const geometry = m.geometry;
    const arrays = attributesOf(m).map((a) => a.array);
    const before = attributesOf(m).map((a) => a.version);
    const ops = counts(r).structuralOps;
    const e = fakePayload(4, 0, big(10));
    r.stage(e, 1);
    expect(r.pump(fakeGate(32), 0, 0, 0)).toBe(10);
    expect(counts(r)).toMatchObject({ lastStructural: 'compact', lastStructuralBytes: 2_359_296, structuralOps: ops + 1 });
    expect(r.isRevealed(4, 0)).toBe(true);
    // In place: the same geometry and arrays.
    expect(m.geometry).toBe(geometry);
    attributesOf(m).forEach((a, k) => expect(a.array).toBe(arrays[k]));
    // B moved to 0, D to 10 rows, E after them; indices rebased.
    const [position, data, index] = attributesOf(m);
    const pos = position.array as Uint16Array;
    expect(Array.from(pos.subarray(0, 4 * 10 * ROW_V))).toEqual(placed(b));
    expect(Array.from(pos.subarray(4 * 10 * ROW_V, 4 * 18 * ROW_V))).toEqual(placed(d));
    expect(Array.from(pos.subarray(4 * 18 * ROW_V, 4 * 28 * ROW_V))).toEqual(placed(e));
    expect(Array.from(data.array.subarray(0, 10 * ROW_V))).toEqual(Array.from(b.data));
    expect(Array.from(index.array.subarray(0, 10 * ROW_I))).toEqual(rebased(b, 0));
    expect(Array.from(index.array.subarray(10 * ROW_I, 18 * ROW_I))).toEqual(rebased(d, 10 * ROW_V));
    expect(Array.from(index.array.subarray(18 * ROW_I, 28 * ROW_I))).toEqual(rebased(e, 18 * ROW_V));
    expect(m.geometry.drawRange.count).toBe(28 * ROW_I);
    expect(visibleIndices(r.root)).toBe(indexSum([b, d, e]));
    // The whole attribute is uploaded: no update range, the version grew; unculled until three has sent it.
    for (const [k, a] of attributesOf(m).entries()) {
      expect(a.updateRanges).toEqual([]);
      expect(a.version).toBeGreaterThan(before[k]!);
    }
    expect(m.frustumCulled).toBe(false);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(m.frustumCulled).toBe(false);
    uploaded(m);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(m.frustumCulled).toBe(true);
    r.dispose();
  });

  test('compaction moving a partially uploaded column rebases its written rows and places the rest at its new range (final review REN-3)', () => {
    const r = make();
    // A (8 rows) at 0, C (6) at 8; W (8) takes rows 14-22 and uploads 3 of them.
    add(r, fakePayload(0, 0, big(8)));
    add(r, fakePayload(1, 0, big(6)));
    const w = fakePayload(5, 0, big(8));
    r.stage(w, 1);
    expect(r.pump(fakeGate(3), 0, 0, 0)).toBe(3);
    expect(r.isRevealed(5, 0)).toBe(false);
    // A and C go (their ranges freed under the budget): 24 of 32 rows free, in ranges of 14 and 10.
    r.remove(0, 0);
    r.remove(1, 0);
    expect(r.pump(fakeGate(14), 0, 0, 0)).toBe(14);
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const geometry = m.geometry;
    // E's 16 rows fit in neither range: E, the nearer column, compacts the arena, moving W's span from row 14 to 0.
    const e = fakePayload(4, 0, big(16));
    r.stage(e, 1);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(counts(r).lastStructural).toBe('compact');
    expect(m.geometry).toBe(geometry);
    pumpAll(r);
    expect(r.isRevealed(5, 0)).toBe(true);
    expect(r.isRevealed(4, 0)).toBe(true);
    // W at rows 0-8: its 3 rows written before the move and its 5 after, positions placed and indices rebased to 0;
    // E after it.
    const [position, , index] = attributesOf(m);
    const pos = position.array as Uint16Array;
    expect(Array.from(pos.subarray(0, 4 * 8 * ROW_V))).toEqual(placed(w));
    expect(Array.from(index.array.subarray(0, 8 * ROW_I))).toEqual(rebased(w, 0));
    expect(Array.from(pos.subarray(4 * 8 * ROW_V, 4 * 24 * ROW_V))).toEqual(placed(e));
    expect(Array.from(index.array.subarray(8 * ROW_I, 24 * ROW_I))).toEqual(rebased(e, 8 * ROW_V));
    expect(visibleIndices(r.root)).toBe(indexSum([w, e]));
    r.dispose();
  });

  test('growth below 40 % builds a new geometry of 196,608 vertices and 294,912 indices, disposes the old (its dispose event fired), and gpuBytes() equals the new arena\'s 3,538,944 bytes', () => {
    const r = make();
    const a = add(r, fakePayload(0, 0, big(32)));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const old = m.geometry;
    let disposed = false;
    old.addEventListener('dispose', () => { disposed = true; });
    const ops = counts(r).structuralOps;
    const b = fakePayload(1, 0, big(1));
    r.stage(b, 1);
    expect(r.pump(fakeGate(32), 0, 0, 0)).toBe(1);
    expect(counts(r)).toMatchObject({ lastStructural: 'grow', lastStructuralBytes: 3_538_944, structuralOps: ops + 1 });
    expect(m.geometry).not.toBe(old);
    expect(disposed).toBe(true);
    expect(m.geometry.getAttribute('position').count).toBe(196_608);
    expect(m.geometry.getAttribute('data').count).toBe(196_608);
    expect(m.geometry.getIndex()!.array.length).toBe(294_912);
    expect(r.gpuBytes()).toBe(3_538_944);
    // No geometry left undisposed: the root holds the one arena, and the live columns were copied in.
    const left = regionObjects(r.root);
    expect(left).toHaveLength(1);
    expect(left[0]!.geometry).toBe(m.geometry);
    expect(Array.from(m.geometry.getAttribute('data').array.subarray(0, 32 * ROW_V))).toEqual(Array.from(a.data));
    expect(r.isRevealed(1, 0)).toBe(true);
    expect(visibleIndices(r.root)).toBe(indexSum([a, b]));

    // Fragmented below 40 %: 12 of 32 rows free (37.5 %) in two ranges, a column of 10 rows grows the arena.
    const s = make();
    add(s, fakePayload(0, 0, big(8)));
    add(s, fakePayload(1, 0, big(12)));
    add(s, fakePayload(2, 0, big(4)));
    add(s, fakePayload(3, 0, big(8)));
    s.remove(0, 0);
    s.remove(2, 0);
    pumpAll(s);
    s.stage(fakePayload(4, 0, big(10)), 1);
    s.pump(fakeGate(32), 0, 0, 0);
    expect(counts(s)).toMatchObject({ lastStructural: 'grow', lastStructuralBytes: 3_538_944 });
    expect(s.isRevealed(4, 0)).toBe(true);
    r.dispose();
    s.dispose();
  });

  test('counts().structuralOps and structuralMs grow on each', () => {
    const r = make();
    let last = counts(r);
    expect(last).toMatchObject({ structuralOps: 0, structuralMs: 0 });
    const step = (p: ColumnMeshPayload | null, kind: string | null): void => {
      if (p !== null) r.stage(p, 1);
      r.pump(UNBOUNDED, 0, 0, 0);
      const now = counts(r);
      expect(now.lastStructural).toBe(kind);
      if (kind === null) {
        expect(now.structuralOps).toBe(last.structuralOps);
        expect(now.structuralMs).toBe(last.structuralMs);
      } else {
        expect(now.structuralOps).toBe(last.structuralOps + 1);
        expect(now.structuralMs).toBeGreaterThan(last.structuralMs);
      }
      last = now;
    };
    step(fakePayload(0, 0, big(8)), 'create');
    step(fakePayload(1, 0, big(8)), null);
    step(fakePayload(2, 0, big(8)), null);
    step(fakePayload(3, 0, big(8)), null);
    r.remove(0, 0);
    r.remove(2, 0);
    step(null, null);
    // 16 of 32 rows free in two ranges of 8: 12 rows compact; then 12 more rows (4 free) grow.
    step(fakePayload(4, 0, big(12)), 'compact');
    step(fakePayload(5, 0, big(12)), 'grow');
    expect(r.isRevealed(5, 0)).toBe(true);
    r.dispose();
  });
});

describe('RegionMesh\'s draw range under the X-ray (SP6b spec §7.4, §8.4, D24)', () => {
  test('X on alone puts the terrain and water arenas at (0, 0) in the same call; every writer (an upload taking a new span, a release, a compaction, a growth) and a reveal during the X-ray leave them there and the X-ray arenas visible over their high water; after X off each arena is back at (0, high water); `rowVisible` ignores the X-ray state', () => {
    const make = (): SectionRenderer => createSectionRenderer('mesh', system('mesh'));
    // `r` turns the X-ray on; its twin `t`, driven identically with the X-ray off, holds each arena's high water.
    const r = make();
    const t = make();
    const both = (f: (s: SectionRenderer) => void): void => {
      f(r);
      f(t);
    };
    const range = (m: Mesh): [number, number] => [m.geometry.drawRange.start, m.geometry.drawRange.count];
    const twinCount = (pass: number): number => arenaOf(t, pass)!.geometry.drawRange.count;
    const probe = (s: SectionRenderer): RevealProbe => s.probe(createRevealProbe());
    const xrayCheck = (step: string): void => {
      for (const pass of [MESH_PASS_OPAQUE, MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT]) {
        const m = arenaOf(r, pass)!;
        expect(range(m), `${step}: pass ${pass}`).toEqual([0, 0]);
        // Never hidden by visibility: three keeps listing and uploading it.
        expect(m.visible, `${step}: pass ${pass}`).toBe(true);
      }
      const x = arenaOf(r, MESH_PASS_XRAY)!;
      expect(x.visible, `${step}: X-ray`).toBe(true);
      expect(range(x), `${step}: X-ray`).toEqual(range(arenaOf(t, MESH_PASS_XRAY)!));
      expect(range(x)[1], `${step}: X-ray`).toBeGreaterThan(0);
      // rowVisible reads reveals, not the X-ray: a revealed column of terrain and X-ray rows is never partial.
      expect(probe(r), `${step}: probe`).toEqual(probe(t));
      expect(probe(r).partial, `${step}: probe`).toBe(0);
    };
    const PASSES_ALL = [MESH_PASS_OPAQUE, MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY];
    const xray = (sy: number): FakeRow => ({ sy, pass: 3, quads: 1 + (sy % 3) });
    // A, B, C, D of 8, 10, 6 and 8 opaque rows fill the opaque reservation; A and D hold water, cutout and X-ray rows.
    both((s) => {
      s.stage(fakePayload(0, 0, [...big(8), water(0), { sy: 0, pass: 1, quads: 1 }, xray(0)]), 1);
      s.stage(fakePayload(1, 0, [...big(10), xray(1)]), 1);
      s.stage(fakePayload(2, 0, big(6)), 1);
      s.stage(fakePayload(3, 0, [...big(8), water(3, 2), { sy: 3, pass: 1, quads: 2 }, xray(3)]), 1);
      pumpAll(s);
    });
    for (const pass of PASSES_ALL) expect(range(arenaOf(r, pass)!)).toEqual(range(arenaOf(t, pass)!));
    expect(twinCount(MESH_PASS_OPAQUE)).toBe(32 * ROW_I);

    // X on alone: the same call.
    r.setXray(true);
    xrayCheck('X on');

    // An upload taking new spans (water, cutout and X-ray rows of a new column), one row per pump: the cutout's raises its
    // arena's high water; the reveal comes with the last row, and with it the water span's place in the draw order.
    const raised = [MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT].map(twinCount);
    both((s) => s.stage(fakePayload(5, 0, [water(2, 2), { sy: 2, pass: 1, quads: 1 }, xray(2)]), 1));
    for (let k = 0; k < 2; k++) {
      both((s) => expect(s.pump(fakeGate(1), 0, 0, 0)).toBe(1));
      expect(r.isRevealed(5, 0)).toBe(false);
      xrayCheck(`upload ${k}`);
    }
    expect([MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT].map(twinCount).map((n, k) => n - raised[k]!)).toEqual([6, 0]);
    both((s) => pumpAll(s));
    expect(r.isRevealed(5, 0)).toBe(true);
    expect([MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT].map(twinCount).map((n, k) => n - raised[k]!)).toEqual([6, 12]);
    xrayCheck('reveal');

    // A release of each pass's highest span (D's last row frees its ranges and lowers the high water).
    both((s) => {
      s.remove(3, 0);
      pumpAll(s);
    });
    expect(twinCount(MESH_PASS_OPAQUE)).toBe(24 * ROW_I);
    xrayCheck('release');

    // A's release frees 8 rows at 0 beside the 8 at 24: E's 12 rows fit in neither, so its first pump compacts the
    // arena; a gate with no rows makes the compaction the pump's only write.
    both((s) => {
      s.remove(0, 0);
      pumpAll(s);
      s.stage(fakePayload(4, 0, big(12)), 1);
      expect(s.pump(fakeGate(0), 0, 0, 0)).toBe(0);
      expect(counts(s).lastStructural).toBe('compact');
    });
    expect(twinCount(MESH_PASS_OPAQUE)).toBe(16 * ROW_I);
    xrayCheck('compaction');
    both((s) => pumpAll(s));
    expect(twinCount(MESH_PASS_OPAQUE)).toBe(28 * ROW_I);
    xrayCheck('compaction, then E');

    // 4 rows free (12.5 %): G's 5 rows grow the arena into a new geometry, again the pump's only write.
    const geometry = arenaOf(r, MESH_PASS_OPAQUE)!.geometry;
    both((s) => {
      s.stage(fakePayload(6, 0, big(5)), 1);
      expect(s.pump(fakeGate(0), 0, 0, 0)).toBe(0);
      expect(counts(s).lastStructural).toBe('grow');
    });
    expect(arenaOf(r, MESH_PASS_OPAQUE)!.geometry).not.toBe(geometry);
    xrayCheck('growth');
    both((s) => pumpAll(s));
    expect(r.isRevealed(6, 0)).toBe(true);
    xrayCheck('growth, then G');

    // X off: every arena back at (0, its high water), the X-ray arena invisible again; on again: (0, 0) at once.
    r.setXray(false);
    for (const pass of PASSES_ALL) expect(range(arenaOf(r, pass)!), `X off: pass ${pass}`).toEqual(range(arenaOf(t, pass)!));
    expect(twinCount(MESH_PASS_OPAQUE)).toBe(33 * ROW_I);
    expect(arenaOf(r, MESH_PASS_XRAY)!.visible).toBe(false);
    expect(visibleIndices(r.root)).toBe(visibleIndices(t.root));
    r.setXray(true);
    xrayCheck('X on again');
    r.dispose();
    t.dispose();
  });
});

describe('RegionMesh\'s region culling (SP6b spec §8.4, D23)', () => {
  const PASSES_ALL = [MESH_PASS_OPAQUE, MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY];
  const TERRAIN = [MESH_PASS_OPAQUE, MESH_PASS_CUTOUT, MESH_PASS_TRANSLUCENT];
  const range = (m: Mesh): [number, number] => [m.geometry.drawRange.start, m.geometry.drawRange.count];
  const probe = (s: SectionRenderer): RevealProbe => s.probe(createRevealProbe());
  /** A column of every pass at sy 10 (fakePayload's connectivity is 0: every section closed). */
  const column = (cx: number, cz: number, quads = 1): ColumnMeshPayload =>
    fakePayload(cx, cz, [opaque(10, quads), { sy: 10, pass: 1, quads }, water(10, quads), { sy: 10, pass: 3, quads }]);

  interface Culling {
    readonly r: SectionRenderer;
    readonly t: SectionRenderer;
    both(f: (s: SectionRenderer) => void): void;
    /** The renderer's frame: the culler's step (`pops` pops, unsliced), then `sortTranslucent`, its step before the draw. */
    frame(pops?: number): void;
    /** The twin's range of the arena of `pass` in region (rx, 0). */
    twin(pass: number, rx: number): [number, number];
  }

  /**
   * `r` culls; its twin `t`, driven identically with culling off (`setCulling(false)`: `drawAll` always), holds each
   * arena's unculled range. A (0, 0) in region (0, 0) and B (12, 0) in region (1, 0), every pass, the camera in A's
   * section (0, 10, 0) with RD 2: the walk floods the open (unrevealed) columns within 2 of A and never reaches region
   * (1, 0).
   */
  function culling(): Culling {
    const r = createSectionRenderer('mesh', system('mesh'));
    const t = createSectionRenderer('mesh', system('mesh'));
    t.setCulling(false);
    const both = (f: (s: SectionRenderer) => void): void => {
      f(r);
      f(t);
    };
    both((s) => {
      s.stage(column(0, 0), 1);
      s.stage(column(12, 0, 2), 1);
      pumpAll(s);
      s.culler.setRadius(2);
      s.culler.setCamera(8.5, 100.5, 8.5);
    });
    let now = 0;
    const frame = (pops = Number.POSITIVE_INFINITY): void => {
      now += 16;
      both((s) => {
        s.culler.frame(now, pops, null, 0);
        s.sortTranslucent(0, 0, 0);
      });
    };
    return { r, t, both, frame, twin: (pass, rx) => range(arenaOf(t, pass, rx)!) };
  }

  /** Each arena of `r` against its twin's range: region 1's terrain and water arenas at (0, 0) when `culled1`. */
  function expectRanges(c: Culling, culled1: boolean, step: string): void {
    for (const rx of [0, 1]) {
      for (const pass of PASSES_ALL) {
        const m = arenaOf(c.r, pass, rx)!;
        const want = rx === 1 && culled1 && pass !== MESH_PASS_XRAY ? [0, 0] : c.twin(pass, rx);
        expect(range(m), `${step}: region ${rx} pass ${pass}`).toEqual(want);
        expect(c.twin(pass, rx)[1], `${step}: region ${rx} pass ${pass}`).toBeGreaterThan(0);
        // Never hidden by visibility (but the X-ray arena while it is off): three keeps listing and uploading it.
        expect(m.visible, `${step}: region ${rx} pass ${pass}`).toBe(pass !== MESH_PASS_XRAY);
      }
    }
    // rowVisible reads reveals, not culling.
    expect(probe(c.r), `${step}: probe`).toEqual(probe(c.t));
    expect(probe(c.r).partial, `${step}: probe`).toBe(0);
  }

  test('an arena whose region holds no drawn section gets (0, 0) the frame the walk completes and keeps uploading; a reveal during culling does not undo it; the X-ray arenas are never culled; `rowVisible` ignores culling', () => {
    const c = culling();
    const { r, t, both, frame } = c;
    // Before any walk completes (`drawAll`), nothing is culled.
    expectRanges(c, false, 'before the walk');
    frame();
    expect(r.culler.drawAll).toBe(false);
    expect(r.culler.shown).toBeGreaterThan(0);
    expect(r.culler.drawn(0, 10, 0)).toBe(true);
    for (let sy = 0; sy < 24; sy++) expect(r.culler.drawn(12, sy, 0)).toBe(false);
    expectRanges(c, true, 'walked');

    // C (13, 0) in region (1, 0), one row per pump: each upload writes its rows into the culled arena (three uploads
    // them: the update ranges, the arena listed) and raises its high water, which the draw range does not follow.
    const opaqueArena = arenaOf(r, MESH_PASS_OPAQUE, 1)!;
    const before = (opaqueArena.geometry.getAttribute('position') as BufferAttribute).version;
    const twinBefore = c.twin(MESH_PASS_OPAQUE, 1)[1];
    both((s) => s.stage(fakePayload(13, 0, [opaque(4, 1), opaque(10, 3), water(10, 2)]), 1));
    for (let k = 0; k < 2; k++) {
      both((s) => expect(s.pump(fakeGate(1), 0, 0, 0)).toBe(1));
      expect(r.isRevealed(13, 0)).toBe(false);
      expectRanges(c, true, `upload ${k}`);
    }
    const position = opaqueArena.geometry.getAttribute('position') as BufferAttribute;
    expect(position.version).toBeGreaterThan(before);
    expect(position.updateRanges.length).toBeGreaterThan(0);
    // C's opaque span (4 quads: 24 indices) raised the high water.
    expect(c.twin(MESH_PASS_OPAQUE, 1)[1]).toBe(twinBefore + 24);
    expect(threeDrawList(r.root, new PerspectiveCamera())).toContain(opaqueArena);
    // The reveal (with the last row) writes no draw range.
    both((s) => pumpAll(s));
    expect(r.isRevealed(13, 0)).toBe(true);
    expectRanges(c, true, 'reveal');
    // C draws by the culler's rule (a revealed column draws until a walk that saw it completes), but neither `shown` nor
    // `drawAll` moved: the arena stays culled. The reveals' walk (once a frame passes with none) completes: C unreached.
    expect(r.culler.drawn(13, 10, 0)).toBe(true);
    const shown = r.culler.shown;
    frame();
    expectRanges(c, true, 'reveal, a frame');
    frame();
    expect(r.culler.shown).toBeGreaterThan(shown);
    expect(r.culler.drawAll).toBe(false);
    expect(r.culler.drawn(13, 10, 0)).toBe(false);
    expectRanges(c, true, 'reveal, walked');
    r.dispose();
    t.dispose();
  });

  test('`drawAll` set (the eye above y 319, the X-ray on, culling off): every culled arena back at (0, high water) the same frame, culled again the frame a walk that covers the eye completes', () => {
    const c = culling();
    const { r, t, both, frame } = c;
    frame();
    expectRanges(c, true, 'walked');
    // The eye at y 400: `drawAll`, no walk.
    both((s) => s.culler.setCamera(8.5, 400.5, 8.5));
    frame();
    expect(r.culler.drawAll).toBe(true);
    expectRanges(c, false, 'eye y 400');
    // Back at y 100: the walk completes in the frame.
    both((s) => s.culler.setCamera(8.5, 100.5, 8.5));
    frame();
    expect(r.culler.drawAll).toBe(false);
    expectRanges(c, true, 'eye y 100');
    // The X-ray on (D24: every terrain arena at (0, 0)) and off again before the next frame: the arenas are back at once,
    // region 1's included, since the culler set `drawAll` (no walk while the X-ray was on).
    r.setXray(true);
    for (const pass of TERRAIN) expect(range(arenaOf(r, pass, 0)!)).toEqual([0, 0]);
    frame();
    expect(r.culler.drawAll).toBe(true);
    for (const pass of TERRAIN) for (const rx of [0, 1]) expect(range(arenaOf(r, pass, rx)!)).toEqual([0, 0]);
    expect(arenaOf(r, MESH_PASS_XRAY, 1)!.visible).toBe(true);
    expect(range(arenaOf(r, MESH_PASS_XRAY, 1)!)).toEqual(c.twin(MESH_PASS_XRAY, 1));
    r.setXray(false);
    expectRanges(c, false, 'X off');
    frame();
    expectRanges(c, true, 'X off, walked');
    // Culling off (the bench's switch): `drawAll`, back the same frame.
    r.setCulling(false);
    frame();
    expectRanges(c, false, 'culling off');
    r.setCulling(true);
    frame();
    expectRanges(c, true, 'culling on');
    r.dispose();
    t.dispose();
  });

  test('a completed walk that stamps a section of a culled arena restores it the same frame', () => {
    const c = culling();
    const { r, t, frame } = c;
    frame();
    expectRanges(c, true, 'RD 2');
    // RD 16: the walk crosses the open columns to x 11 and enters B; until it completes, B stays culled.
    r.culler.setRadius(16);
    frame(1);
    expect(r.culler.walk.running).toBe(true);
    expectRanges(c, true, 'RD 16, walking');
    frame();
    expect(r.culler.walk.running).toBe(false);
    expect(r.culler.drawAll).toBe(false);
    expect(r.culler.drawn(12, 10, 0)).toBe(true);
    expectRanges(c, false, 'RD 16, walked');
    r.dispose();
    t.dispose();
  });

  test('a frame where neither `shown` nor `drawAll` changed re-applies nothing (no walk owed, or a walk in progress stamping sections); a frame where one changed re-applies each terrain and water arena once and no X-ray arena', () => {
    const c = culling();
    const { r, t, frame } = c;
    frame();
    expectRanges(c, true, 'walked');
    const writes = new Map<Mesh, number>();
    for (const m of regionObjects(r.root)) {
      const g = m.geometry;
      const own = g.setDrawRange.bind(g);
      writes.set(m, 0);
      g.setDrawRange = (start: number, count: number): void => {
        writes.set(m, writes.get(m)! + 1);
        own(start, count);
      };
    }
    const total = (): number => [...writes.values()].reduce((a, b) => a + b, 0);
    // Nothing owed: no walk, no write.
    for (let k = 0; k < 5; k++) frame();
    expect(total()).toBe(0);
    // A walk owed (RD 3), sliced at 1 pop a frame: it stamps sections (the walk in progress passes the draw rule), but
    // `shown` and `drawAll` stay, so no write.
    r.culler.setRadius(3);
    const shown = r.culler.shown;
    for (let k = 0; k < 5; k++) frame(1);
    expect(r.culler.walk.running).toBe(true);
    expect(r.culler.shown).toBe(shown);
    expect(total()).toBe(0);
    // It completes: `shown` moved, one write per terrain and water arena.
    frame();
    expect(r.culler.shown).toBeGreaterThan(shown);
    for (const [m, n] of writes) expect(n, m.name).toBe(passOf(m) === MESH_PASS_XRAY ? 0 : 1);
    expectRanges(c, true, 'RD 3, walked');
    r.dispose();
    t.dispose();
  });
});

describe('RegionMesh\'s swap (SP4c spec §5.3, D9)', () => {
  const make = (): SectionRenderer => createSectionRenderer('mesh', system('mesh'));
  const probe = (r: SectionRenderer): RevealProbe => r.probe(createRevealProbe());
  /** Stages `p` (seq 1) and uploads and reveals it under an unbounded gate. */
  const add = (r: SectionRenderer, p: ColumnMeshPayload): ColumnMeshPayload => {
    r.stage(p, 1);
    pumpAll(r);
    return p;
  };
  /** `n` opaque rows of 1,024 quads from section `sy0` on: `big(n)`'s sizes at other places. */
  const bigFrom = (n: number, sy0: number): FakeRow[] => big(n).map((row, k) => ({ ...row, sy: (sy0 + k) % 24 }));
  /** Records every `addUpdateRange` on the attribute, in call order. */
  const spyRanges = (a: BufferAttribute): Array<{ start: number; count: number }> => {
    const log: Array<{ start: number; count: number }> = [];
    const original = a.addUpdateRange.bind(a);
    a.addUpdateRange = (start: number, count: number): void => {
      log.push({ start, count });
      original(start, count);
    };
    return log;
  };
  const byStart = (x: { start: number }, y: { start: number }): number => x.start - y.start;
  const zeros = (n: number): number[] => new Array<number>(n).fill(0);
  const allZero = (a: Uint32Array): boolean => a.every((x) => x === 0);
  /** The first index where `got` differs from `want` (or their lengths differ), else −1: a cheap failure on big arrays. */
  const firstDiff = (got: ArrayLike<number>, want: readonly number[]): number => {
    for (let k = 0; k < want.length; k++) if (got[k] !== want[k]) return k;
    return got.length === want.length ? -1 : want.length;
  };

  test('a swap issues exactly two index update ranges in one call: the new range\'s rebased indices and prev\'s zeroed', () => {
    const r = make();
    // An earlier column at vertex 0 and index 0; the old payload at vertex 4 and index 6 (12 and 18), shown.
    const earlier = add(r, fakePayload(1, 0, [opaque(0, 1)]));
    add(r, fakePayload(0, 0, [opaque(2, 2), opaque(3, 1)]));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const [position, data, index] = attributesOf(m);
    const log = spyRanges(index);
    uploaded(m);
    // The replacement (16 vertices, 24 indices) takes the next free ranges: vertex 16, index 24.
    const next = fakePayload(0, 0, [opaque(2, 1), opaque(5, 3)]);
    const swaps: number[] = [];
    r.onColumnRevealed = () => swaps.push(log.length);
    r.stage(next, 2);
    expect(r.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    // Its first row: vertices only, no index range.
    expect(index.updateRanges).toEqual([]);
    expect(log).toEqual([]);
    uploaded(m);
    const version = index.version;
    // Its last row and the swap, in one pump: the hook fires after both index ranges are written.
    expect(r.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    expect(swaps).toEqual([2]);
    expect(position.updateRanges).toEqual([{ start: 4 * (16 + 4), count: 4 * 12 }]);
    expect(data.updateRanges).toEqual([{ start: 16 + 4, count: 12 }]);
    expect([...log].sort(byStart)).toEqual([{ start: 6, count: 18 }, { start: 24, count: 24 }]);
    expect([...index.updateRanges].sort(byStart)).toEqual([{ start: 6, count: 18 }, { start: 24, count: 24 }]);
    expect(index.version).toBeGreaterThan(version);
    // What the two ranges hold: prev's zeros and the new rebased indices.
    const ix = index.array as Uint32Array;
    expect(Array.from(ix.subarray(6, 24))).toEqual(zeros(18));
    expect(Array.from(ix.subarray(24, 48))).toEqual(rebased(next, 16));
    expect(visibleIndices(r.root)).toBe(indexSum([earlier, next]));
    // prev's release frees its ranges and writes no index.
    uploaded(m);
    pumpAll(r);
    expect(index.updateRanges).toEqual([]);
    expect(log).toHaveLength(2);
    expect(counts(r)).toMatchObject({ columnsRemoving: 0, indices: indexSum([earlier, next]) });

    // Two passes: each arena gets exactly its two ranges (prev's zeroed, the new written) in the swap's pump. Water's new
    // span takes the place the old one had in the draw order, so its two ranges overlap.
    const s = make();
    add(s, fakePayload(0, 0, [opaque(1, 1), water(1, 1)]));
    const arenas = [arenaOf(s, MESH_PASS_OPAQUE)!, arenaOf(s, MESH_PASS_TRANSLUCENT)!];
    const logs = arenas.map((a) => spyRanges(attributesOf(a)[2]));
    for (const a of arenas) uploaded(a);
    const two = fakePayload(0, 0, [opaque(4, 2), water(4, 2)]);
    s.stage(two, 2);
    expect(s.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    expect(logs).toEqual([[], []]);
    expect(s.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    // Opaque: the old span at vertex 0 and index 0 (4 and 6), the new at vertex 4 and index 6 (8 and 12). Water: the same
    // vertices, the new indices over the old ones' place, and nothing drawn beside them.
    expect([...logs[0]!].sort(byStart)).toEqual([{ start: 0, count: 6 }, { start: 6, count: 12 }]);
    const [was, is] = logs[1] as [{ start: number; count: number }, { start: number; count: number }];
    expect(logs[1]).toHaveLength(2);
    expect([was.count, is.count]).toEqual([6, 12]);
    expect(is.start).toBeLessThanOrEqual(was.start);
    expect(is.start + is.count).toBeGreaterThanOrEqual(was.start + was.count);
    expect({ ...arenas[1]!.geometry.drawRange }).toEqual(is);
    expect(Array.from((attributesOf(arenas[1]!)[2].array as Uint32Array).subarray(is.start, is.start + 12))).toEqual(rebased(fakePayload(0, 0, [water(4, 2)]), 4));
    expect(visibleIndices(s.root)).toBe(indexSum([two]));
    r.dispose();
    s.dispose();
  });

  test('until the swap the replacement\'s index range is all zero', () => {
    const r = make();
    const earlier = add(r, fakePayload(1, 0, [opaque(0, 1)]));
    const old = add(r, fakePayload(0, 0, [opaque(2, 2), opaque(3, 1)]));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const [position, , index] = attributesOf(m);
    const pos = position.array as Uint16Array;
    const ix = index.array as Uint32Array;
    // Five rows of 1, 2, 1, 3 and 1 quads: 32 vertices from vertex 16, 48 indices from index 24.
    const next = fakePayload(0, 0, [opaque(4, 1), opaque(5, 2), opaque(6, 1), opaque(7, 3), opaque(8, 1)]);
    r.stage(next, 2);
    const want = placed(next);
    let written = 0;
    for (let pump = 0; pump < 4; pump++) {
      expect(r.pump(fakeGate(1), 0, 0, 0)).toBe(1);
      written += 4 * next.rows[pump * ROW_INTS + 3]!;
      // The rows land in the new vertex range; its index range stays zero, prev's stays rebased.
      expect(Array.from(pos.subarray(4 * 16, 4 * 16 + written)), `pump ${pump}`).toEqual(want.slice(0, written));
      expect(Array.from(ix.subarray(24, 72)), `pump ${pump}`).toEqual(zeros(48));
      expect(Array.from(ix.subarray(6, 24)), `pump ${pump}`).toEqual(rebased(old, 4));
      expect(m.geometry.drawRange.count).toBe(72);
      expect(visibleIndices(r.root), `pump ${pump}`).toBe(indexSum([earlier, old]));
      expect(probe(r), `pump ${pump}`).toEqual({ columns: 3, partial: 0, mixed: 0 });
    }
    expect(r.pump(fakeGate(1), 0, 0, 0)).toBe(1);
    expect(Array.from(ix.subarray(24, 72))).toEqual(rebased(next, 16));
    expect(Array.from(ix.subarray(6, 24))).toEqual(zeros(18));
    expect(visibleIndices(r.root)).toBe(indexSum([earlier, next]));
    r.dispose();
  });

  test('a compaction (≥ 40 % free) during a swap moves prev and keeps it visible', () => {
    const r = make();
    // A, B, C and D of 8, 10, 6 and 8 rows fill the opaque reservation; A and C go: 14 of 32 rows free (43.75 %), in
    // ranges of 8 and 6.
    add(r, fakePayload(0, 0, big(8)));
    const b = add(r, fakePayload(1, 0, big(10)));
    add(r, fakePayload(2, 0, big(6)));
    const d = add(r, fakePayload(3, 0, big(8)));
    r.remove(0, 0);
    r.remove(2, 0);
    pumpAll(r);
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const geometry = m.geometry;
    // B's replacement (10 rows) fits in neither range: the swap's first pump compacts, then uploads 3 rows.
    const next = fakePayload(1, 0, bigFrom(10, 12));
    r.stage(next, 2);
    expect(r.pump(fakeGate(3), 1, 0, 0)).toBe(3);
    expect(counts(r).lastStructural).toBe('compact');
    expect(m.geometry).toBe(geometry);
    // prev (B) moved to row 0 with its indices rebased, D to row 10; the replacement's span at rows 18-28, zero.
    const [position, , index] = attributesOf(m);
    const pos = position.array as Uint16Array;
    const ix = index.array as Uint32Array;
    expect(firstDiff(pos.subarray(0, 4 * 10 * ROW_V), placed(b))).toBe(-1);
    expect(firstDiff(ix.subarray(0, 10 * ROW_I), rebased(b, 0))).toBe(-1);
    expect(firstDiff(ix.subarray(10 * ROW_I, 18 * ROW_I), rebased(d, 10 * ROW_V))).toBe(-1);
    expect(allZero(ix.subarray(18 * ROW_I, 28 * ROW_I))).toBe(true);
    expect(firstDiff(pos.subarray(4 * 18 * ROW_V, 4 * 21 * ROW_V), placed(next).slice(0, 4 * 3 * ROW_V))).toBe(-1);
    expect(r.isRevealed(1, 0)).toBe(true);
    expect(visibleIndices(r.root)).toBe(indexSum([b, d]));
    expect(probe(r)).toEqual({ columns: 3, partial: 0, mixed: 0 });
    // The rest uploads; the swap shows the replacement in its span, and prev's rows are released.
    pumpAll(r, 1, 0);
    expect(firstDiff(ix.subarray(18 * ROW_I, 28 * ROW_I), rebased(next, 18 * ROW_V))).toBe(-1);
    expect(allZero(ix.subarray(0, 10 * ROW_I))).toBe(true);
    expect(visibleIndices(r.root)).toBe(indexSum([next, d]));
    expect(probe(r)).toEqual({ columns: 2, partial: 0, mixed: 0 });
    expect(counts(r)).toMatchObject({ columnsRemoving: 0, rows: 18 });
    r.dispose();
  });

  test('a growth (×1.5) during a swap keeps prev visible', () => {
    const r = make();
    // The old payload (20 rows) and D (12) fill the opaque reservation: the 16-row replacement grows the arena.
    const old = add(r, fakePayload(0, 0, big(20)));
    const d = add(r, fakePayload(1, 0, big(12)));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const before = m.geometry;
    let disposed = false;
    before.addEventListener('dispose', () => { disposed = true; });
    const next = fakePayload(0, 0, bigFrom(16, 3));
    r.stage(next, 2);
    expect(r.pump(fakeGate(2), 0, 0, 0)).toBe(2);
    expect(counts(r)).toMatchObject({ lastStructural: 'grow', lastStructuralBytes: 3_538_944 });
    expect(m.geometry).not.toBe(before);
    expect(disposed).toBe(true);
    // prev copied into the new geometry at the same place, still drawn; the replacement's span at rows 32-48, zero.
    // Its positions and data too (final review REN-2: the index arrays alone cannot see a lost position copy).
    const ix = m.geometry.getIndex()!.array as Uint32Array;
    const pos = m.geometry.getAttribute('position').array as Uint16Array;
    const data = m.geometry.getAttribute('data').array as Uint32Array;
    expect(firstDiff(pos.subarray(0, 4 * 20 * ROW_V), placed(old))).toBe(-1);
    expect(firstDiff(pos.subarray(4 * 20 * ROW_V, 4 * 32 * ROW_V), placed(d))).toBe(-1);
    expect(firstDiff(data.subarray(0, 20 * ROW_V), Array.from(old.data))).toBe(-1);
    expect(firstDiff(data.subarray(20 * ROW_V, 32 * ROW_V), Array.from(d.data))).toBe(-1);
    expect(firstDiff(ix.subarray(0, 20 * ROW_I), rebased(old, 0))).toBe(-1);
    expect(firstDiff(ix.subarray(20 * ROW_I, 32 * ROW_I), rebased(d, 20 * ROW_V))).toBe(-1);
    expect(allZero(ix.subarray(32 * ROW_I, 48 * ROW_I))).toBe(true);
    expect(m.geometry.drawRange.count).toBe(48 * ROW_I);
    expect(r.isRevealed(0, 0)).toBe(true);
    expect(visibleIndices(r.root)).toBe(indexSum([old, d]));
    expect(probe(r)).toEqual({ columns: 3, partial: 0, mixed: 0 });
    pumpAll(r);
    expect(m.geometry.getIndex()!.array).toBe(ix);
    expect(firstDiff(ix.subarray(32 * ROW_I, 48 * ROW_I), rebased(next, 32 * ROW_V))).toBe(-1);
    expect(allZero(ix.subarray(0, 20 * ROW_I))).toBe(true);
    expect(visibleIndices(r.root)).toBe(indexSum([next, d]));
    // Growth is never undone: the arena keeps its grown size after prev's release.
    expect(r.gpuBytes()).toBe(3_538_944);
    expect(counts(r)).toMatchObject({ columnsRemoving: 0, rows: 28 });
    r.dispose();
  });

  test('the culling sphere covers prev until the swap and only the new spans after the releases', () => {
    // The old payload high in the column (sections 20-23), the replacement low (sections 0-2): disjoint bounds.
    const oldRows = [opaque(20, 2), opaque(21, 1), opaque(22, 3), opaque(23, 1)];
    const nextRows = [opaque(0, 1), opaque(1, 2), opaque(2, 1)];
    type Bounds = { center: number[]; radius: number; min: number[]; max: number[] };
    const boundsOf = (m: Mesh): Bounds => ({
      center: m.geometry.boundingSphere!.center.toArray(), radius: m.geometry.boundingSphere!.radius,
      min: m.geometry.boundingBox!.min.toArray(), max: m.geometry.boundingBox!.max.toArray(),
    });
    // The bounds of a renderer that shows only these rows at the column.
    const alone = (rows: FakeRow[]): Bounds => {
      const s = make();
      add(s, fakePayload(3, 4, rows));
      const out = boundsOf(arenaOf(s, MESH_PASS_OPAQUE)!);
      s.dispose();
      return out;
    };
    const r = make();
    const old = add(r, fakePayload(3, 4, oldRows));
    const m = arenaOf(r, MESH_PASS_OPAQUE)!;
    const sphere = m.geometry.boundingSphere!;
    const box = m.geometry.boundingBox!;
    const covers = (p: ColumnMeshPayload): boolean => rowsOf([p], MESH_PASS_OPAQUE).every(({ o, r: row }) => {
      const s = sectionSphere(p, o, row);
      return sphere.center.distanceTo(s.center) + s.radius <= sphere.radius + 1e-3 && box.containsPoint(s.center);
    });
    const boxHolds = (p: ColumnMeshPayload): boolean =>
      rowsOf([p], MESH_PASS_OPAQUE).some(({ o, r: row }) => box.containsPoint(sectionSphere(p, o, row).center));
    const oldOnly = alone(oldRows);
    expect(boundsOf(m)).toEqual(oldOnly);
    const next = fakePayload(3, 4, nextRows);
    r.stage(next, 2);
    for (let pump = 0; pump < 2; pump++) {
      expect(r.pump(fakeGate(1), 3, 4, 0)).toBe(1);
      // The replacement's written rows are not shown, so they stay out of the bounds.
      expect(boundsOf(m), `pump ${pump}`).toEqual(oldOnly);
      expect(covers(old)).toBe(true);
      expect(boxHolds(next)).toBe(false);
    }
    expect(r.pump(fakeGate(1), 3, 4, 0)).toBe(1);
    expect(r.isRevealed(3, 4)).toBe(true);
    pumpAll(r, 3, 4);
    expect(counts(r)).toMatchObject({ columnsRemoving: 0, rows: 3 });
    expect(m.geometry.boundingSphere).toBe(sphere);
    expect(boundsOf(m)).toEqual(alone(nextRows));
    expect(covers(next)).toBe(true);
    expect(boxHolds(old)).toBe(false);
    r.dispose();
  });
});

describe('RegionMesh\'s reveal writes (SP7b spec §4.4, D20; the plan\'s Spec correction 8)', () => {
  const make = (): SectionRenderer => createSectionRenderer('mesh', system('mesh'));
  const indexOf = (m: Mesh): Uint32Array => m.geometry.getIndex()!.array as Uint32Array;
  /**
   * The `quads` quads at arena index `i0` hold payload row quads from payload index `at` (`orig`, the payload's indices
   * before the manager zeroed them) rebased by the row's first vertex `v`: each quad in `hidden` six copies of `v`.
   */
  const expectRow = (m: Mesh, i0: number, v: number, orig: Uint32Array, at: number, quads: number, hidden: ReadonlySet<number>, what = ''): void => {
    const want: number[] = [];
    for (let q = 0; q < quads; q++) {
      if (hidden.has(q)) want.push(...Array<number>(6).fill(v));
      else for (let k = 0; k < 6; k++) want.push(v + orig[at + 6 * q + k]!);
    }
    expect(Array.from(indexOf(m).subarray(i0, i0 + 6 * quads)), what).toEqual(want);
  };
  /** The index place of column (0, 0)'s span of `quads` quads: the camera's column, so the last of the draw order. */
  const lastSpan = (m: Mesh, quads: number): number => m.geometry.drawRange.start + m.geometry.drawRange.count - 6 * quads;
  /** max(index) < the arena's vertex count. */
  const expectInRange = (m: Mesh, what = ''): void => {
    const index = indexOf(m);
    let max = 0;
    for (let k = 0; k < index.length; k++) if (index[k]! > max) max = index[k]!;
    expect(max, what).toBeLessThan(m.geometry.getAttribute('position').count);
  };
  const fall = (hops: number, row = 0): Listed[] => revealFall(SELF, hops, row);

  test('the reveal frame writes a second row\'s listed quads as six copies of that row\'s first vertex (never 0); writeRevealQuads rebases each quad by its row\'s first vertex, not the span\'s, with one update range per contiguous run and needsUpdate set; a slice with a quad past the row throws before writing; remove zeroes the span at once, and the manager drops the column', () => {
    const r = make();
    const m = wireReveal(r);
    // A column first: the next column's span starts at vertex 8, its indices after the first's.
    r.stage(fakePayload(1, 0, [water(3, 2)]), 1);
    pumpAll(r);
    // Row 0: 3 quads, none listed (12 vertices, 18 indices); row 1: 6 quads from vertex 20 (36 indices), its quads 1, 2 and
    // 4 listed.
    const listed: Listed[] = [
      { row: 1, quad: 1, show: revealKey(SELF, 0), hide: REVEAL_NEVER },
      { row: 1, quad: 2, show: revealKey(SELF, 0), hide: revealKey(SELF, 1) },
      { row: 1, quad: 4, show: revealKey(SELF, 1), hide: REVEAL_NEVER },
    ];
    const p = revealPayload(0, 0, [water(4, 3), water(5, 6)], listed);
    const orig = p.index.slice();
    r.stage(p, 1);
    pumpAll(r);
    const a = arenaOf(r, MESH_PASS_TRANSLUCENT)!;
    const i0 = lastSpan(a, 9);
    const i1 = i0 + 18;
    expectRow(a, i0, 8, orig, 0, 3, new Set());
    expectRow(a, i1, 20, orig, 18, 6, new Set([1, 2, 4]));
    expectInRange(a);
    const index = a.geometry.getIndex()!;
    uploaded(a);
    const version = index.version;
    const quads = Uint32Array.of(1, 2, 4);
    const originals = Uint32Array.from([1, 2, 4].flatMap((q) => [...orig.subarray(18 + 6 * q, 24 + 6 * q)]));
    expect(r.writeRevealQuads(0, 0, 1, quads, 0, 3, originals)).toBe(true);
    // Rebased by vertex 20, the row's first (the span's is 8): quad 1's first index is 20 + 4.
    expectRow(a, i1, 20, orig, 18, 6, new Set());
    expect(indexOf(a)[i1 + 6]).toBe(24);
    expect(index.updateRanges).toEqual([{ start: i1 + 6, count: 12 }, { start: i1 + 24, count: 6 }]);
    expect(index.version).toBeGreaterThan(version);
    expectInRange(a);
    // Hidden again: six copies of vertex 20, never 0; row 0 untouched.
    expect(r.writeRevealQuads(0, 0, 1, quads, 1, 2, null)).toBe(true);
    expectRow(a, i1, 20, orig, 18, 6, new Set([2, 4]));
    expectRow(a, i0, 8, orig, 0, 3, new Set());
    const before = Array.from(indexOf(a));
    expect(() => r.writeRevealQuads(0, 0, 1, Uint32Array.of(1, 6), 0, 2, originals)).toThrow(RangeError);
    expect(Array.from(indexOf(a))).toEqual(before);
    r.remove(0, 0);
    expect(Array.from(indexOf(a).subarray(i0, i0 + 54))).toEqual(new Array<number>(54).fill(0));
    expect(r.writeRevealQuads(0, 0, 1, quads, 0, 3, originals)).toBe(false);
    m.setLive(true);
    m.step(0.25, 8, 8);
    expect(m.writesThisFrame).toBe(0);
    expect(Array.from(indexOf(a).subarray(i0, i0 + 54))).toEqual(new Array<number>(54).fill(0));
    r.dispose();
  });

  test('a compaction moving the span down mid-reveal with hidden and cap-hidden quads keeps them in range and the next write lands at the moved row; a growth likewise; max(index) < the vertex count after every structural operation and every write', () => {
    const r = make();
    const m = wireReveal(r);
    // F's 4,096 water vertices sit before K's fall in the arena, so F's release and a compaction move K's span down.
    r.stage(fakePayload(1, 1, [water(6, 1024)]), 1);
    pumpAll(r);
    const k = revealPayload(0, 0, [water(5, 59)], fall(30));
    const orig = k.index.slice();
    r.stage(k, 1);
    revealNeighbours(r, 0, 0, ['0,0', '1,1']);
    pumpAll(r);
    const a = arenaOf(r, MESH_PASS_TRANSLUCENT)!;
    expectRow(a, lastSpan(a, 59), 4096, orig, 0, 59, revealFallHidden(30, -1));
    m.setLive(true);
    for (let h = 0; h <= 10; h++) {
      m.step(0.25, 8, 8);
      expect(m.writesThisFrame, `hop ${h}`).toBe(h === 0 ? 2 : 3);
      expectRow(a, lastSpan(a, 59), 4096, orig, 0, 59, revealFallHidden(30, h), `hop ${h}`);
      expectInRange(a, `hop ${h}`);
    }
    // F leaves; a column of 12,288 vertices fits in no free range but in the free 40 %: the pump compacts mid-reveal.
    r.remove(1, 1);
    pumpAll(r);
    r.stage(fakePayload(3, 3, [water(1, 1024), water(2, 1024), water(3, 1024)]), 1);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(counts(r).lastStructural).toBe('compact');
    expectRow(a, lastSpan(a, 59), 0, orig, 0, 59, revealFallHidden(30, 10), 'compacted');
    expectInRange(a, 'compacted');
    m.step(0.25, 8, 8);
    expect(m.writesThisFrame).toBe(3);
    expectRow(a, lastSpan(a, 59), 0, orig, 0, 59, revealFallHidden(30, 11), 'hop 11');
    expectInRange(a, 'hop 11');
    // A growth (under 40 % free) copies the arrays into a new geometry: the state persists and the next write lands.
    pumpAll(r);
    r.stage(fakePayload(4, 4, [water(1, 1024)]), 1);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(counts(r).lastStructural).toBe('grow');
    expect(a.geometry.getAttribute('position').count).toBeGreaterThan(16_384);
    expectRow(a, lastSpan(a, 59), 0, orig, 0, 59, revealFallHidden(30, 11), 'grown');
    expectInRange(a, 'grown');
    m.step(0.25, 8, 8);
    expectRow(a, lastSpan(a, 59), 0, orig, 0, 59, revealFallHidden(30, 12), 'hop 12');
    expectInRange(a, 'hop 12');
    const i0 = lastSpan(a, 59);
    r.remove(0, 0);
    expect(Array.from(indexOf(a).subarray(i0, i0 + 354))).toEqual(new Array<number>(354).fill(0));
    m.step(0.25, 8, 8);
    expect(m.writesThisFrame).toBe(0);
    r.dispose();
  });

  test('a swap at clock hop 40 (Review Focus 2) on RegionMesh: in the swap\'s own pump the new span holds the quads due at 40 written and the others as its row\'s first vertex; max(index) < the vertex count after the swap and after a compaction moving the new span down in the same frame, before the next step, whose writes land in it', () => {
    const r = make();
    const m = wireReveal(r);
    const old = revealPayload(0, 0, [water(5, 119)], fall(60));
    const oldOrig = old.index.slice();
    r.stage(old, 1);
    revealNeighbours(r, 0, 0, ['0,0']);
    pumpAll(r);
    m.setLive(true);
    for (let h = 0; h <= 40; h++) m.step(0.25, 8, 8);
    const a = arenaOf(r, MESH_PASS_TRANSLUCENT)!;
    expectRow(a, lastSpan(a, 119), 0, oldOrig, 0, 119, revealFallHidden(60, 40));
    // The replacement lists the same fall in its second row: its water vertices beside the old ones, from 476, its indices in
    // the old ones' place in the draw order.
    const next = revealPayload(0, 0, [opaque(2, 3), water(5, 119)], fall(60, 1));
    const orig = next.index.slice();
    r.stage(next, 2);
    expect(r.pump(fakeGate(32), 0, 0, 0)).toBe(2);
    expect(r.isRevealed(0, 0)).toBe(true);
    expectRow(a, lastSpan(a, 119), 476, orig, 18, 119, revealFallHidden(60, 40), 'the swap');
    // The old span is gone: nothing but the new one's 714 indices is drawn or left in the buffer.
    expect(a.geometry.drawRange.count).toBe(714);
    expect(indexOf(a).filter((x, k) => x !== 0 && (k < lastSpan(a, 119) || k >= lastSpan(a, 119) + 714))).toHaveLength(0);
    expectInRange(a, 'the swap');
    expectInRange(arenaOf(r, MESH_PASS_OPAQUE)!, 'the swap (opaque)');
    // The same frame: prev's rows released, then a column of 15,600 vertices that fits in no free range compacts.
    pumpAll(r);
    r.stage(fakePayload(2, 2, [water(7, 3900)]), 1);
    r.pump(fakeGate(32), 0, 0, 0);
    expect(counts(r).lastStructural).toBe('compact');
    expectRow(a, lastSpan(a, 119), 0, orig, 18, 119, revealFallHidden(60, 40), 'compacted');
    expectInRange(a, 'compacted');
    m.step(0.25, 8, 8);
    expect(m.writesThisFrame).toBe(3);
    expectRow(a, lastSpan(a, 119), 0, orig, 18, 119, revealFallHidden(60, 41), 'hop 41');
    expectInRange(a, 'hop 41');
    r.dispose();
  });
});

describe('RegionMesh\'s water draw order: columns back to front from the camera\'s column', () => {
  const make = (): SectionRenderer => createSectionRenderer('mesh', system('mesh'));
  const waterArenas = (r: SectionRenderer): Mesh[] =>
    regionObjects(r.root).filter((m) => passOf(m) === MESH_PASS_TRANSLUCENT).sort((a, b) => a.renderOrder - b.renderOrder);
  const colKeyOf = (cx: number, cz: number): string => `${cx},${cz}`;
  /** The camera's scene position over the middle of column (cx, cz). */
  const look = (r: SectionRenderer, cx: number, cz: number): void => r.sortTranslucent(16 * cx + 8, 100, 16 * cz + 8);
  /** Brute force: the farthest ring first (|cx − ccx| + |cz − ccz|), then cz, then cx. */
  const backToFront = (ccx: number, ccz: number) => (a: ColumnMeshPayload, b: ColumnMeshPayload): number => {
    const ring = (p: ColumnMeshPayload): number => Math.abs(p.cx - ccx) + Math.abs(p.cz - ccz);
    return ring(b) - ring(a) || a.cz - b.cz || a.cx - b.cx;
  };
  let serial = 0;
  /** A payload whose vertices carry a word of its own (its serial and the row), so an old mesh never passes for a new one. */
  const own = (cx: number, cz: number, rows: FakeRow[]): ColumnMeshPayload => {
    const p = fakePayload(cx, cz, rows);
    const id = ++serial;
    for (let o = 0, r = 0; o < p.rows.length; o += ROW_INTS, r++) p.data.fill(32 * id + r, p.rows[o + 2]!, p.rows[o + 2]! + p.rows[o + 3]!);
    return p;
  };
  /** The arena's non-degenerate triangles in draw order, six numbers each: the first corner's x, y, z, the three words. */
  const drawn = (m: Mesh): number[] => {
    const [position, data, index] = attributesOf(m);
    const { start, count } = m.geometry.drawRange;
    const out: number[] = [];
    for (let k = start; k + 2 < start + count; k += 3) {
      const [a, b, c] = [index.array[k]!, index.array[k + 1]!, index.array[k + 2]!];
      if (a === b && b === c) continue;
      out.push(position.array[4 * a]!, position.array[4 * a + 1]!, position.array[4 * a + 2]!, data.array[a]!, data.array[b]!, data.array[c]!);
    }
    return out;
  };
  /** The same numbers for the water of `ps`, in this order, each column's rows and quads as its payload has them. */
  const wanted = (ps: readonly ColumnMeshPayload[]): number[] => {
    const out: number[] = [];
    for (const { p, o } of rowsOf(ps, MESH_PASS_TRANSLUCENT)) {
      const [sy, vs, is, ic] = [p.rows[o]!, p.rows[o + 2]!, p.rows[o + 4]!, p.rows[o + 5]!];
      for (let k = is; k < is + ic; k += 3) {
        const [a, b, c] = [vs + p.index[k]!, vs + p.index[k + 1]!, vs + p.index[k + 2]!];
        out.push(
          p.position[4 * a]! + 128 * (p.cx & 7), p.position[4 * a + 1]! + 128 * sy, p.position[4 * a + 2]! + 128 * (p.cz & 7),
          p.data[a]!, p.data[b]!, p.data[c]!,
        );
      }
    }
    return out;
  };
  /** Every water arena draws exactly the shown columns' water, back to front from column (ccx, ccz). */
  const expectOrder = (r: SectionRenderer, shown: Iterable<ColumnMeshPayload>, ccx: number, ccz: number, what: string): void => {
    const all = [...shown].sort(backToFront(ccx, ccz));
    let n = 0;
    for (const m of waterArenas(r)) {
      const got = drawn(m);
      const want = wanted(all.filter((p) => regionOf(p.cx, p.cz).join() === regionKey(m)));
      n += want.length;
      let bad = got.length === want.length ? -1 : Math.min(got.length, want.length);
      for (let k = 0; k < Math.min(got.length, want.length); k++) if (got[k] !== want[k]) { bad = k; break; }
      expect(bad, `${what}: ${m.name} differs at ${bad} (${got.length} numbers, ${want.length} wanted)`).toBe(-1);
    }
    expect(n, `${what}: water without an arena`).toBe(wanted(all).length);
  };
  const versions = (r: SectionRenderer): Record<string, number> =>
    Object.fromEntries(waterArenas(r).map((m) => [regionKey(m), m.geometry.getIndex()!.version]));
  /** One quad of water on every column of the regions rx0 … rx1, rz0 … rz1. */
  const sea = (r: SectionRenderer, rx0: number, rx1: number, rz0: number, rz1: number): ColumnMeshPayload[] => {
    const ps: ColumnMeshPayload[] = [];
    for (let cz = 8 * rz0; cz < 8 * rz1 + 8; cz++) for (let cx = 8 * rx0; cx < 8 * rx1 + 8; cx++) ps.push(own(cx, cz, [water(4, 1)]));
    for (const p of ps) r.stage(p, 1);
    pumpAll(r);
    r.revealAll();
    return ps;
  };

  test('remeshes in any sequence and of any size leave the order as it was: a column that is not remeshed keeps its place among the others', () => {
    const r = make();
    const at: ReadonlyArray<readonly [number, number]> = [[0, 0], [3, 1], [7, 7], [1, 6], [5, 2], [2, 2]];
    const shown = new Map<string, ColumnMeshPayload>();
    const put = (cx: number, cz: number, quads: number): void => {
      const p = own(cx, cz, [water(3, quads), opaque(4, 1), water(9, 1 + (quads % 4))]);
      r.stage(p, 1);
      pumpAll(r);
      shown.set(colKeyOf(cx, cz), p);
    };
    look(r, 2, 3);
    for (const [cx, cz] of at) put(cx, cz, 5);
    expectOrder(r, shown.values(), 2, 3, 'loaded');
    let k = 0;
    for (const seq of [[0, 1, 2, 3, 4, 5], [5, 4, 3, 2, 1, 0], [3, 3, 3, 0, 5, 1], [2, 0, 4, 0, 2, 4]]) {
      for (const i of seq) {
        put(at[i]![0], at[i]![1], [1, 40, 7, 200, 3, 90, 12][k++ % 7]!);
        // At once, and after the frame's step.
        expectOrder(r, shown.values(), 2, 3, `remesh ${k}`);
        look(r, 2, 3);
        expectOrder(r, shown.values(), 2, 3, `remesh ${k}, a frame`);
      }
    }
    r.dispose();
  });

  test('back to front from every side of a region and from every column inside it, floating origin included', () => {
    const r = make();
    const ps = sea(r, -1, -1, 2, 2);
    for (let cz = 13; cz <= 26; cz++) {
      for (let cx = -11; cx <= 2; cx++) {
        look(r, cx, cz);
        expectOrder(r, ps, cx, cz, `from (${cx}, ${cz})`);
      }
    }
    // The camera comes in scene coordinates: the same column after a move of the floating origin, and each side of a border.
    r.setOrigin(-512, 0, 512);
    r.sortTranslucent(-16 * 3 + 0.01 + 512, 100, 16 * 20 + 15.99 - 512);
    expectOrder(r, ps, -3, 20, 'the origin moved');
    r.sortTranslucent(-16 * 3 - 0.01 + 512, 100, 16 * 20 + 16.01 - 512);
    expectOrder(r, ps, -4, 21, 'over both borders');
    r.dispose();
  });

  test('along any ray from the camera, across regions too, every column is drawn after all the columns behind it (the region order and the column order together)', () => {
    const r = make();
    sea(r, -1, 1, -1, 1);
    let s = 7;
    const rnd = (): number => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    let crossed = 0;
    for (let c = 0; c < 60; c++) {
      const x = -128 + 384 * rnd();
      const z = -128 + 384 * rnd();
      r.sortTranslucent(x, 100, z);
      const rank = new Map<string, number>();
      for (const m of waterArenas(r)) {
        const t = drawn(m);
        for (let k = 0; k < t.length; k += 6) {
          rank.set(colKeyOf(8 * (m.userData['rx'] as number) + Math.floor(t[k]! / 128), 8 * (m.userData['rz'] as number) + Math.floor(t[k + 2]! / 128)), rank.size);
        }
      }
      expect(rank.size).toBe(576);
      for (let j = 0; j < 40; j++) {
        const yaw = 2 * Math.PI * rnd();
        let last = colKeyOf(Math.floor(x / 16), Math.floor(z / 16));
        for (let d = 0; d < 560; d += 0.25) {
          const key = colKeyOf(Math.floor((x + d * Math.cos(yaw)) / 16), Math.floor((z + d * Math.sin(yaw)) / 16));
          if (key === last) continue;
          if (!rank.has(key)) break;
          if (!(rank.get(key)! < rank.get(last)!)) expect.fail(`from (${x}, ${z}) at ${yaw}: ${key} is drawn after ${last}, which is in front of it`);
          crossed++;
          last = key;
        }
      }
    }
    expect(crossed).toBeGreaterThan(20_000);
    r.dispose();
  });

  test('crossing a column border rewrites only the regions with columns on both sides of it, and only between their first and last changed columns; a region border and a move inside a column rewrite nothing', () => {
    const r = make();
    const ps = sea(r, -1, 1, -1, 1);
    look(r, 2, 3);
    for (const m of waterArenas(r)) uploaded(m);
    const changed = (move: () => void): string[] => {
      const before = versions(r);
      move();
      const after = versions(r);
      return Object.keys(after).filter((k) => after[k] !== before[k]).sort();
    };
    expect(changed(() => look(r, 3, 3))).toEqual(['0,-1', '0,0', '0,1']);
    expectOrder(r, ps, 3, 3, 'x 2 to 3');
    expect(changed(() => look(r, 3, 4))).toEqual(['-1,0', '0,0', '1,0']);
    expectOrder(r, ps, 3, 4, 'z 3 to 4');
    // From (0, 0) to (1, 0) the farthest column, (7, 7), stays first: the one range written starts after its 6 indices.
    look(r, 0, 0);
    const middle = arenaOf(r, MESH_PASS_TRANSLUCENT)!;
    uploaded(middle);
    look(r, 1, 0);
    const ranges = middle.geometry.getIndex()!.updateRanges;
    expect(ranges).toHaveLength(1);
    expect(ranges[0]!.start).toBeGreaterThanOrEqual(middle.geometry.drawRange.start + 6);
    expectOrder(r, ps, 1, 0, 'x 0 to 1');
    look(r, 7, 4);
    // From x 7 to 8: region 0's columns stay on one side, and so do region 1's.
    expect(changed(() => look(r, 8, 4))).toEqual([]);
    expectOrder(r, ps, 8, 4, 'x 7 to 8');
    expect(changed(() => {
      for (let k = 0; k < 16; k++) r.sortTranslucent(128 + k, 60 + 10 * k, 64 + 15.9 - k);
    })).toEqual([]);
    // Two columns, both in front of the camera from either place: the view of the region changes, its order does not.
    const two = make();
    for (const [cx, cz] of [[5, 0], [6, 0]] as const) two.stage(own(cx, cz, [water(4, 2)]), 1);
    pumpAll(two);
    look(two, 1, 0);
    const before = versions(two);
    look(two, 3, 0);
    expect(versions(two)).toEqual(before);
    r.dispose();
    two.dispose();
  });

  test('nothing is written while nothing changes: 60 frames, a remesh of terrain only and a water column still uploading leave the water index and its draw range as they are', () => {
    const r = make();
    sea(r, 0, 1, 0, 0);
    look(r, 4, 4);
    for (const m of waterArenas(r)) uploaded(m);
    const before = versions(r);
    for (let f = 0; f < 60; f++) {
      r.pump(fakeGate(32), 4, 4, 6 * f);
      look(r, 4, 4);
    }
    const drawnRanges = waterArenas(r).map((m) => ({ ...m.geometry.drawRange }));
    r.stage(own(20, 20, [opaque(2, 3)]), 1);
    pumpAll(r);
    // A larger replacement of a shown column, all but its last row uploaded: not shown yet, so it has no place yet.
    r.stage(own(3, 3, [water(2, 1200), water(3, 1200), water(4, 1)]), 2);
    expect(r.pump(fakeGate(2), 3, 3, 0)).toBe(2);
    look(r, 4, 4);
    expect(versions(r)).toEqual(before);
    expect(waterArenas(r).map((m) => ({ ...m.geometry.drawRange }))).toEqual(drawnRanges);
    for (const m of waterArenas(r)) expect(m.geometry.getIndex()!.updateRanges).toEqual([]);
    r.dispose();
  });

  test('a reveal writes its own quads and moves nothing; a border crossed mid-reveal carries the hidden quads along, and the next write lands at the moved row', () => {
    const r = make();
    const m = wireReveal(r);
    r.stage(own(1, 0, [water(3, 2)]), 1);
    r.stage(own(3, 0, [water(3, 5)]), 1);
    const p = revealPayload(0, 0, [water(5, 59)], revealFall(SELF, 30));
    r.stage(p, 1);
    revealNeighbours(r, 0, 0, ['0,0', '1,0']);
    pumpAll(r);
    look(r, 2, 0);
    const a = waterArenas(r)[0]!;
    const index = a.geometry.getIndex()!;
    m.setLive(true);
    for (let h = 0; h <= 5; h++) {
      uploaded(a);
      m.step(0.25, 8, 8);
      const ranges = index.updateRanges.map((x) => ({ ...x }));
      look(r, 2, 0);
      expect(index.updateRanges, `hop ${h}`).toEqual(ranges);
      expect(ranges.reduce((n, x) => n + x.count, 0), `hop ${h}`).toBe(6 * m.writesThisFrame);
    }
    // A fall of 30 hops at hop h shows h + 1 sides and one cap: two triangles each.
    const fallTriangles = (h: number): number => 2 * (h + 2);
    const columnsOf = (): number[] => {
      const t = drawn(a);
      const out: number[] = [];
      for (let k = 0; k < t.length; k += 6) if (out[out.length - 1] !== Math.floor(t[k]! / 128)) out.push(Math.floor(t[k]! / 128));
      return out;
    };
    expect(columnsOf()).toEqual([0, 1, 3]);
    expect(drawn(a).length / 6).toBe(4 + 10 + fallTriangles(5));
    look(r, 0, 0);
    expect(columnsOf()).toEqual([3, 1, 0]);
    expect(drawn(a).length / 6).toBe(4 + 10 + fallTriangles(5));
    m.step(0.25, 8, 8);
    expect(columnsOf()).toEqual([3, 1, 0]);
    expect(drawn(a).length / 6).toBe(4 + 10 + fallTriangles(6));
    r.dispose();
  });

  test('an arena that draws nothing (its region culled, the X-ray on) is not reordered, and is in order the frame it is drawn again', () => {
    const r = make();
    const ps = sea(r, 0, 1, 0, 0);
    r.culler.setRadius(1);
    r.culler.setCamera(8.5, 100.5, 8.5);
    let now = 0;
    const frame = (cx: number, cz: number): void => {
      r.culler.frame(now += 16, Number.POSITIVE_INFINITY, null, 0);
      look(r, cx, cz);
    };
    frame(10, 2);
    expect(arenaOf(r, MESH_PASS_TRANSLUCENT, 1)!.geometry.drawRange.count).toBe(0);
    const before = versions(r);
    frame(13, 5);
    expect(versions(r)['1,0']).toBe(before['1,0']);
    expect(versions(r)['0,0']).not.toBe(before['0,0']);
    r.setCulling(false);
    frame(13, 5);
    expectOrder(r, ps, 13, 5, 'culling off');
    r.setXray(true);
    const on = versions(r);
    frame(3, 1);
    expect(versions(r)).toEqual(on);
    r.setXray(false);
    frame(3, 1);
    expectOrder(r, ps, 3, 1, 'X-ray off');
    r.dispose();
  });

  test('random uploads, swaps, removals, unstagings, camera and origin moves against the brute-force order, with growths and compactions; the buffer three holds after its uploads equals the array on every frame', () => {
    const SEEDS = 2;
    const kinds = new Set<string>();
    for (let seed = 1; seed <= SEEDS; seed++) {
      let s = seed * 7919;
      const rnd = (n: number): number => Math.floor(((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) * n);
      const r = make();
      const staged = new Map<string, ColumnMeshPayload>();
      const shown = new Map<string, ColumnMeshPayload>();
      r.onColumnRevealed = (cx, cz) => shown.set(colKeyOf(cx, cz), staged.get(colKeyOf(cx, cz))!);
      const gpu = new Map<BufferAttribute, { array: Uint32Array; version: number }>();
      let [ccx, ccz, ox] = [0, 0, 0];
      for (let step = 0; step < 150; step++) {
        const [cx, cz] = [rnd(12) - 6, rnd(10)];
        const key = colKeyOf(cx, cz);
        const what = rnd(10);
        if (what < 6) {
          const quads = rnd(8) === 0 ? 700 + rnd(1400) : rnd(6) === 0 ? 0 : 1 + rnd(60);
          const p = own(cx, cz, [water(2, quads), opaque(3, 1), ...(rnd(2) === 0 ? [water(8, 1 + rnd(20))] : [])]);
          staged.set(key, p);
          r.stage(p, step + 1);
        } else if (what === 6) {
          r.remove(cx, cz);
          staged.delete(key);
          shown.delete(key);
        } else if (what === 7 && r.unstage(cx, cz)) {
          const back = shown.get(key);
          if (back === undefined) staged.delete(key);
          else staged.set(key, back);
        } else if (what === 8) {
          [ccx, ccz] = [ccx + rnd(5) - 2, ccz + rnd(5) - 2];
        } else if (rnd(4) === 0) {
          ox = 512 * (rnd(3) - 1);
          r.setOrigin(ox, 0, 0);
        }
        r.pump(rnd(3) === 0 ? fakeGate(1 + rnd(3)) : fakeGate(32), ccx, ccz, 0);
        const kind = counts(r).lastStructural;
        if (kind !== null) kinds.add(kind);
        r.sortTranslucent(16 * ccx + rnd(16) - ox, 100, 16 * ccz + rnd(16));
        expectOrder(r, shown.values(), ccx, ccz, `seed ${seed} step ${step}`);
        for (const m of waterArenas(r)) {
          const index = m.geometry.getIndex()!;
          const array = index.array as Uint32Array;
          const held = gpu.get(index);
          if (held === undefined) gpu.set(index, { array: array.slice(), version: index.version });
          else if (held.version !== index.version) {
            if (index.updateRanges.length === 0) held.array.set(array);
            for (const { start, count } of index.updateRanges) held.array.set(array.subarray(start, start + count), start);
            held.version = index.version;
          }
          uploaded(m);
          expect(Buffer.compare(Buffer.from(gpu.get(index)!.array.buffer), Buffer.from(array.buffer)), `seed ${seed} step ${step}: ${m.name} on the GPU`).toBe(0);
        }
      }
      // Everything goes: the arenas draw nothing, and what was freed can be taken again.
      for (const k of [...staged.keys(), ...shown.keys()]) r.remove(...(k.split(',').map(Number) as [number, number]));
      pumpAll(r);
      expect(waterArenas(r)).toEqual([]);
      expect(r.gpuBytes()).toBe(0);
      r.dispose();
    }
    expect([...kinds].sort()).toEqual(['compact', 'create', 'grow']);
  });
});

describe('selectSectionRenderer and createSectionRenderer: the mesh kind (SP4a spec §6.2)', () => {
  test('createSectionRenderer(selectSectionRenderer({multiDraw:false}, null), createMaterialSystem({variant:\'mesh\', ao, smoothLight}, albedo)) returns a renderer whose kind is \'mesh\' and no longer throws \'RegionMesh arrives in Task 22\'; with a \'batch\' material system it throws', () => {
    const kind = selectSectionRenderer({ multiDraw: false }, null);
    expect(kind).toBe('mesh');
    let r: SectionRenderer | null = null;
    expect(() => {
      r = createSectionRenderer(kind, createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, ALBEDO));
    }).not.toThrow();
    expect(r!.kind).toBe('mesh');
    expect(() => createSectionRenderer(kind, createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, ALBEDO))).toThrow();
    r!.dispose();
  });

  test('regionOf places the corner columns in region (−1, 2)', () => {
    for (const { cx, cz } of CORNER_COLUMNS) expect(regionOf(cx, cz)).toEqual([-1, 2]);
  });
});
