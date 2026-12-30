import {
  BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, ShaderMaterial, Vector3, type BatchedMesh,
  type InstancedMesh, type LineSegments, type Material, type Object3D, type RenderItem, type WebGLRenderer,
} from 'three';
import { readFileSync } from 'node:fs';
import v8 from 'node:v8';
import { runInNewContext } from 'node:vm';
import { WebGLRenderList } from 'three/src/renderers/webgl/WebGLRenderLists.js';
import { describe, expect, test, vi } from 'vitest';
import { MESH_PASS_TRANSLUCENT, MESH_PASS_XRAY } from '../../src/mesh/column';
import { createCaveCuller, torusSlot } from '../../src/render/culling/caveCulling';
import type { Ghost } from '../../src/render/ghost';
import { createMaterialSystem } from '../../src/render/materials/index';
import {
  CULL_SLICE_MS, NEAR_FLY, NEAR_WALK, XRAY_CLEAR, applyNear, applyRenderDistance, compileScene, compileWorldScene, createCullStep, createGpuTimer,
  createWorldScene, createXrayControl, createXrayDrawCounter, gpuEstimateOf, opaquePassSort, stepReveal, toolDrawCallsOf, withRegionsUnculled,
  withSectionsShown, type GpuEstimate,
} from '../../src/render/renderer';
import {
  AFTER_WATER_ORDER, GHOST_CYAN, GHOST_ORDER, SELECTION_YELLOW, VOLUME_DIM_ORDER, XRAY_ORDER, createSelection,
} from '../../src/render/selection';
import { SKY_RENDER_ORDER } from '../../src/render/sky';
import { createSectionRenderer, type SectionRendererKind } from '../../src/render/sectionRenderer';
import { createSky } from '../../src/render/sky';
import { createFlatColorArray } from '../../src/render/textureArray';
import { createTileArray, uploadTiles } from '../../src/render/tileArray';
import { createClimateMap } from '../../src/render/climateMap';
import { createTintTexture } from '../../src/render/tintTexture';
import { ANISOTROPY } from '../../src/textures/look';
import { flatTiles } from '../../src/textures/paint';
import { WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, LADDER, STONE } from '../../src/world/blocks/index';
import { fakePayload } from './fixtures/payloads';
import { pumpAll } from './sectionRendererContract';

/** `EXT_disjoint_timer_query_webgl2`'s enums and WebGL2's query parameters (the fake reads them by value). */
const TIME_ELAPSED_EXT = 0x88bf;
const GPU_DISJOINT_EXT = 0x8fbb;
const QUERY_RESULT = 0x8866;
const QUERY_RESULT_AVAILABLE = 0x8867;

interface FakeQuery {
  readonly id: number;
}

/** A WebGL2 context with only the timer query's surface: queries finish when the test says so. */
function fakeGl(withExtension: boolean) {
  const s = {
    disjoint: false,
    available: new Set<FakeQuery>(),
    results: new Map<FakeQuery, number>(),
    created: [] as FakeQuery[],
    deleted: [] as FakeQuery[],
    /** Called on each availability read: a disjoint event may land between two of the timer's reads. */
    onAvailableRead: null as ((q: FakeQuery) => void) | null,
  };
  const gl = {
    QUERY_RESULT,
    QUERY_RESULT_AVAILABLE,
    getExtension: (name: string) =>
      withExtension && name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT, GPU_DISJOINT_EXT } : null,
    createQuery: (): FakeQuery => {
      const q = { id: s.created.length };
      s.created.push(q);
      return q;
    },
    beginQuery: () => {},
    endQuery: () => {},
    getParameter: (p: number) => (p === GPU_DISJOINT_EXT ? s.disjoint : null),
    getQueryParameter: (q: FakeQuery, p: number) => {
      if (p !== QUERY_RESULT_AVAILABLE) return s.results.get(q);
      s.onAvailableRead?.(q);
      return s.available.has(q);
    },
    deleteQuery: (q: FakeQuery) => {
      s.deleted.push(q);
    },
  };
  return { gl: gl as unknown as WebGL2RenderingContext, s };
}

/** A Group of two meshes and a sub-group of two more. */
function scene(): { root: Group; meshes: Mesh[]; sub: Group } {
  const root = new Group();
  const sub = new Group();
  const meshes = [0, 1, 2, 3].map(() => new Mesh(new BoxGeometry()));
  root.add(meshes[0]!, meshes[1]!, sub);
  sub.add(meshes[2]!, meshes[3]!);
  return { root, meshes, sub };
}

describe('createGpuTimer (SP4b spec §4.5)', () => {
  test('without the extension, null', () => {
    expect(createGpuTimer(fakeGl(false).gl)).toBeNull();
  });

  test('a finished query reports its ms; the newest of several finished ones wins', () => {
    const { gl, s } = fakeGl(true);
    const t = createGpuTimer(gl)!;
    for (let i = 0; i < 3; i++) {
      t.begin();
      t.end();
    }
    expect(t.poll()).toBeNull();
    s.results.set(s.created[0]!, 2_000_000);
    s.results.set(s.created[1]!, 3_500_000);
    s.available.add(s.created[0]!).add(s.created[1]!);
    expect(t.poll()).toBe(3.5);
    expect(s.deleted).toEqual([s.created[0], s.created[1]]);
    t.dispose();
  });

  test('a disjoint deletes every pending query, available or not, and poll returns null', () => {
    const { gl, s } = fakeGl(true);
    const t = createGpuTimer(gl)!;
    for (let i = 0; i < 4; i++) {
      t.begin();
      t.end();
    }
    // The first and third finished; the second and fourth did not.
    s.results.set(s.created[0]!, 1_000_000);
    s.results.set(s.created[2]!, 1_000_000);
    s.available.add(s.created[0]!).add(s.created[2]!);
    s.disjoint = true;
    expect(t.poll()).toBeNull();
    expect(new Set(s.deleted)).toEqual(new Set(s.created));
    expect(s.deleted).toHaveLength(4);
    // Nothing is left pending: the next queries are timed again, and the cap of pending queries is free.
    s.disjoint = false;
    for (let i = 0; i < 8; i++) {
      t.begin();
      t.end();
    }
    expect(s.created).toHaveLength(12);
    s.results.set(s.created[4]!, 4_000_000);
    s.available.add(s.created[4]!);
    expect(t.poll()).toBe(4);
    t.dispose();
    expect(s.deleted).toHaveLength(12);
  });

  test('availability is read before the disjoint flag: a disjoint landing after the availability reads hands nothing over (final review REN-2)', () => {
    const { gl, s } = fakeGl(true);
    const t = createGpuTimer(gl)!;
    for (let i = 0; i < 3; i++) {
      t.begin();
      t.end();
    }
    s.results.set(s.created[0]!, 2_000_000);
    s.results.set(s.created[1]!, 3_000_000);
    s.available.add(s.created[0]!).add(s.created[1]!);
    // The event lands while the timer reads the queries' availability, before it reads the flag.
    s.onAvailableRead = () => { s.disjoint = true; };
    const seen: Array<[number, number]> = [];
    t.drain((draw, ms) => { seen.push([draw, ms]); });
    expect(seen).toEqual([]);
    expect(s.deleted).toHaveLength(3);
    // Without an event the next query reports its time.
    s.onAvailableRead = null;
    s.disjoint = false;
    t.begin();
    t.end();
    s.available.add(s.created[3]!);
    s.results.set(s.created[3]!, 1_000_000);
    expect(t.poll()).toBe(1);
    expect(s.deleted).toHaveLength(4);
    t.dispose();
  });

  test('drain hands every finished query, oldest first, with the draw it timed; draws counts begin\'s calls, a skipped one included (Task 26b)', () => {
    const { gl, s } = fakeGl(true);
    const t = createGpuTimer(gl)!;
    expect(t.draws()).toBe(0);
    for (let i = 0; i < 3; i++) {
      t.begin();
      t.end();
    }
    expect(t.draws()).toBe(3);
    const seen: Array<[number, number]> = [];
    const sink = (draw: number, ms: number): void => { seen.push([draw, ms]); };
    t.drain(sink);
    expect(seen).toEqual([]);
    // Draws 0 and 1 finished, 2 did not: both are handed over, not only the newest.
    s.results.set(s.created[0]!, 2_000_000);
    s.results.set(s.created[1]!, 3_500_000);
    s.available.add(s.created[0]!).add(s.created[1]!);
    t.drain(sink);
    expect(seen).toEqual([[0, 2], [1, 3.5]]);
    // Eight pending queries make begin skip a draw; the draw still counts, so the next query is tagged after it.
    for (let i = 0; i < 7; i++) {
      t.begin();
      t.end();
    }
    expect(s.created).toHaveLength(10);
    t.begin();
    t.end();
    expect([t.draws(), s.created.length]).toEqual([11, 10]);
    s.results.set(s.created[2]!, 1_000_000);
    s.available.add(s.created[2]!);
    t.drain(sink);
    expect(seen.at(-1)).toEqual([2, 1]);
    t.begin();
    t.end();
    s.results.set(s.created[10]!, 5_000_000);
    for (const q of s.created) if (!s.results.has(q)) s.results.set(q, 0);
    for (const q of s.created) s.available.add(q);
    seen.length = 0;
    t.drain(sink);
    expect(seen.map((x) => x[0])).toEqual([3, 4, 5, 6, 7, 8, 9, 11]);
    expect(seen.at(-1)).toEqual([11, 5]);
    // A disjoint hands nothing over and drops every pending query.
    t.begin();
    t.end();
    s.results.set(s.created[11]!, 1_000_000);
    s.available.add(s.created[11]!);
    s.disjoint = true;
    seen.length = 0;
    t.drain(sink);
    expect(seen).toEqual([]);
    s.disjoint = false;
    expect(t.poll()).toBeNull();
    t.dispose();
  });
});

describe('withSectionsShown (SP4a spec §6.4, SP4b spec §4.5)', () => {
  test('hidden objects are visible inside fn (compile, warmUp) and hidden again after fn and after a throw', () => {
    const { root, meshes, sub } = scene();
    meshes[1]!.visible = false;
    meshes[3]!.visible = false;
    sub.visible = false;
    const seen: boolean[] = [];
    const out = withSectionsShown(root, () => {
      root.traverse((o) => seen.push(o.visible));
      return 7;
    });
    expect(out).toBe(7);
    expect(seen.every((v) => v)).toBe(true);
    expect([meshes[0]!.visible, meshes[1]!.visible, sub.visible, meshes[2]!.visible, meshes[3]!.visible])
      .toEqual([true, false, false, true, false]);

    expect(() => withSectionsShown(root, () => {
      expect(meshes[1]!.visible && sub.visible && meshes[3]!.visible).toBe(true);
      throw new Error('compile failed');
    })).toThrow('compile failed');
    expect([meshes[0]!.visible, meshes[1]!.visible, sub.visible, meshes[2]!.visible, meshes[3]!.visible])
      .toEqual([true, false, false, true, false]);
  });
});

describe('compileScene: every pass\'s program at load, built or not (SP4b spec §8.4, rulings R11)', () => {
  /**
   * A renderer whose `compileAsync` walks the scene as three's `compile` does and records, for each visible mesh, its
   * object kind and material name (a hidden object would be skipped, so the walk proves the stand-ins are shown).
   */
  const walker = (fail = false) => {
    const seen: string[] = [];
    return {
      seen,
      compileAsync(scene: Object3D): Promise<unknown> {
        scene.traverseVisible((o) => {
          if ((o as Mesh).isMesh !== true) return;
          seen.push(`${(o as BatchedMesh).isBatchedMesh === true ? 'BatchedMesh' : 'Mesh'} ${((o as Mesh).material as Material).name}`);
        });
        if (fail) throw new Error('compile failed');
        return Promise.resolve(scene);
      },
    };
  };
  const world = (kind: SectionRendererKind) => {
    const materials = createMaterialSystem({ variant: kind, ao: true, smoothLight: true }, createFlatColorArray());
    const sections = createSectionRenderer(kind, materials);
    // The first entry holds the reveals: the root is hidden while compile runs (SP4b spec §3.11).
    sections.holdReveals(true);
    const scene = new Scene();
    scene.add(sections.root, createSky(materials));
    return { sections, scene, camera: new PerspectiveCamera(70, 16 / 9, 0.1, 336) };
  };
  const object = (kind: SectionRendererKind): string => (kind === 'batch' ? 'BatchedMesh' : 'Mesh');

  for (const kind of ['batch', 'mesh'] as const) {
    test(`${kind}: on an empty world the walk sees the opaque, cutout, water and X-ray materials on the ${object(kind)}, and the sky; the stand-ins are gone after it`, async () => {
      const { sections, scene, camera } = world(kind);
      const r = walker();
      await compileScene(r, scene, camera, sections);
      expect([...r.seen].sort()).toEqual([`${object(kind)} terrainCutout`, `${object(kind)} terrainOpaque`, `${object(kind)} waterFast`, `${object(kind)} xray`, 'Mesh sky'].sort());
      expect(sections.root.children).toEqual([]);
      expect(sections.root.visible, 'the reveals stay held').toBe(false);
      expect(sections.gpuBytes()).toBe(0);
      sections.dispose();
    });

    test(`${kind}: with an opaque region built, each pass material is seen on the ${object(kind)} exactly once (stand-ins for the cutout, water and X-ray passes only)`, async () => {
      const { sections, scene, camera } = world(kind);
      sections.stage(fakePayload(0, 0, [{ sy: 4, pass: 0, quads: 2 }]), 1);
      pumpAll(sections);
      const built = [...sections.root.children];
      const r = walker();
      await compileScene(r, scene, camera, sections);
      expect([...r.seen].sort()).toEqual([`${object(kind)} terrainCutout`, `${object(kind)} terrainOpaque`, `${object(kind)} waterFast`, `${object(kind)} xray`, 'Mesh sky'].sort());
      expect(sections.root.children).toEqual(built);
      expect(built.every((o) => o.visible)).toBe(true);
      sections.dispose();
    });

    test(`${kind}: a compile that throws still removes the stand-ins and hides the root again`, async () => {
      const { sections, scene, camera } = world(kind);
      await expect(compileScene(walker(true), scene, camera, sections)).rejects.toThrow('compile failed');
      expect(sections.root.children).toEqual([]);
      expect(sections.root.visible).toBe(false);
      sections.dispose();
    });
  }
});

describe('the volume boxes in the scene (SP5c spec §6.1, §6.4)', () => {
  const world = (kind: SectionRendererKind) => {
    const materials = createMaterialSystem({ variant: kind, ao: true, smoothLight: true }, createFlatColorArray());
    const sections = createSectionRenderer(kind, materials);
    const w = createWorldScene(sections, createSky(materials), materials);
    return { sections, w, materials, camera: new PerspectiveCamera(70, 16 / 9, 0.1, 336) };
  };
  const linesUnder = (o: Object3D): LineSegments[] => {
    const out: LineSegments[] = [];
    o.traverse((c) => { if ((c as LineSegments).isLineSegments === true) out.push(c as LineSegments); });
    return out;
  };

  test('the two boxes are in the scene, hidden until `set`; `compile` counts them visible', async () => {
    const { sections, w, camera } = world('batch');
    const boxes = [w.selectionBox, w.ghostBox];
    for (const b of boxes) {
      expect(w.scene.children).toContain(b.object);
      expect(b.object.visible).toBe(false);
    }
    expect(w.scene.children).toContain(w.outline.object);
    const visibleLines = (): LineSegments[] => {
      const out: LineSegments[] = [];
      w.scene.traverseVisible((o) => { if ((o as LineSegments).isLineSegments === true) out.push(o as LineSegments); });
      return out;
    };
    expect(visibleLines()).toEqual([]);
    // three's compile walks only visible objects: the walk sees the outline and both lines of both boxes.
    const seen: Object3D[] = [];
    const r = {
      compileAsync(scene: Object3D): Promise<unknown> {
        scene.traverseVisible((o) => { if ((o as LineSegments).isLineSegments === true) seen.push(o); });
        return Promise.resolve(scene);
      },
    };
    await compileWorldScene(r, w, camera, sections);
    const all = [w.outline.object, ...linesUnder(w.selectionBox.object), ...linesUnder(w.ghostBox.object)];
    expect(all).toHaveLength(5);
    expect(new Set(seen)).toEqual(new Set(all));
    expect(seen).toHaveLength(5);
    // Hidden again after the compile.
    expect(visibleLines()).toEqual([]);
    expect([w.outline.object.visible, w.selectionBox.object.visible, w.ghostBox.object.visible]).toEqual([false, false, false]);
    w.selectionBox.set(0, 64, 0, 4, 66, 3, SELECTION_YELLOW);
    expect(new Set(visibleLines())).toEqual(new Set(linesUnder(w.selectionBox.object)));
    w.ghostBox.set(0, 64, 0, 4, 66, 3, GHOST_CYAN);
    expect(visibleLines()).toHaveLength(4);
    w.selectionBox.hide();
    w.ghostBox.hide();
    expect(visibleLines()).toEqual([]);
    w.dispose();
    sections.dispose();
  });

  test('with a RegionMesh holding 64 translucent regions after its sort, the dimmed box sorts after every one of them in three\'s transparent list', () => {
    const { sections, w, camera } = world('mesh');
    // 8 × 8 regions of 8 × 8 columns, each with one water quad.
    for (let rx = 0; rx < 8; rx++) {
      for (let rz = 0; rz < 8; rz++) sections.stage(fakePayload(8 * rx + 3, 8 * rz + 3, [{ sy: 4, pass: 2, quads: 1 }]), 1);
    }
    pumpAll(sections);
    sections.revealAll();
    camera.position.set(512, 120, 512);
    camera.lookAt(0, 60, 0);
    camera.updateMatrixWorld(true);
    sections.sortTranslucent(camera.position.x, camera.position.y, camera.position.z);
    const water: Mesh[] = [];
    sections.root.traverse((o) => {
      if ((o as Mesh).isMesh === true && o.userData['pass'] === MESH_PASS_TRANSLUCENT) water.push(o as Mesh);
    });
    expect(water).toHaveLength(64);
    expect(Math.max(...water.map((m) => m.renderOrder))).toBe(63);
    // The boxes far behind every region: by depth alone they would be drawn first.
    w.selectionBox.set(-900, 0, -900, -890, 10, -890, SELECTION_YELLOW);
    w.ghostBox.set(-900, 0, -900, -890, 10, -890, GHOST_CYAN);
    w.scene.updateMatrixWorld(true);

    // three's projectObject: visible objects, the group order from the nearest Group, z the projected centre's depth.
    const list = new WebGLRenderList(undefined as never);
    list.init();
    const proj = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const v = new Vector3();
    const project = (o: Object3D, groupOrder: number): void => {
      if (!o.visible) return;
      if ((o as Group).isGroup === true) groupOrder = o.renderOrder;
      else if ((o as Mesh).isMesh === true || (o as LineSegments).isLineSegments === true) {
        const z = v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(proj).z;
        const m = o as Mesh;
        (list.push as (...a: unknown[]) => void)(o, m.geometry, m.material as Material, groupOrder, z, null, camera);
      }
      for (const c of o.children) project(c, groupOrder);
    };
    project(w.scene, 0);
    list.sort(opaquePassSort({ terrainCutout: new ShaderMaterial() }), undefined as never, false);
    const transparent = list.transparent.map((i) => i.object);
    const dims = [w.selectionBox, w.ghostBox].map((b) => linesUnder(b.object)[1]!);
    for (const d of dims) expect(d.renderOrder).toBe(VOLUME_DIM_ORDER);
    for (const m of water) expect(transparent).toContain(m);
    // Both dimmed lines come after every water region.
    const lastWater = Math.max(...water.map((m) => transparent.indexOf(m)));
    for (const d of dims) expect(transparent.indexOf(d)).toBeGreaterThan(lastWater);
    expect(transparent.slice(-2)).toEqual(expect.arrayContaining(dims));
    w.dispose();
    sections.dispose();
  });
});

describe('the ghost in the scene (SP5c spec §6.2, §6.4)', () => {
  const world = (kind: SectionRendererKind) => {
    const materials = createMaterialSystem({ variant: kind, ao: true, smoothLight: true }, createFlatColorArray());
    const sections = createSectionRenderer(kind, materials);
    const w = createWorldScene(sections, createSky(materials), materials);
    return { sections, w, materials, camera: new PerspectiveCamera(70, 16 / 9, 0.1, 336) };
  };
  /** A built 1 × 1 × 1 ghost of `value`, stone by default. */
  const ready = (g: Ghost, value = STONE << 8): void => {
    g.setClipboard(1, 1, 1, new Uint32Array([value]));
    for (let i = 0; i < 100 && g.build === 'building'; i++) g.step(() => 0);
    expect(g.build).toBe('ready');
  };
  /** The meshes under `root` whose material is named `name`: the ghost's blocks by default. */
  const ghostMeshes = (root: Object3D, visibleOnly: boolean, name = 'ghost'): Mesh[] => {
    const out: Mesh[] = [];
    const visit = (o: Object3D): void => {
      if ((o as Mesh).isMesh === true && ((o as Mesh).material as Material).name === name) out.push(o as Mesh);
    };
    if (visibleOnly) root.traverseVisible(visit);
    else root.traverse(visit);
    return out;
  };

  for (const kind of ['batch', 'mesh'] as const) {
    test(`${kind}: the ghost is in the scene at \`renderOrder\` \`GHOST_ORDER\`, hidden until placed; \`compile\` counts its placeholder visible`, async () => {
      const { sections, w, materials, camera } = world(kind);
      expect(w.scene.children).toContain(w.ghost.object);
      expect(w.ghost.object.renderOrder).toBe(GHOST_ORDER);
      expect(w.ghost.object.material).toBe(materials.ghost);
      expect(w.ghost.object.visible).toBe(false);
      expect(ghostMeshes(w.scene, true)).toEqual([]);
      // three's compile walks only visible objects: the walk sees one ghost mesh, a one-cell placeholder, not the ghost.
      const seen: Mesh[] = [];
      const r = {
        compileAsync(scene: Object3D): Promise<unknown> {
          seen.push(...ghostMeshes(scene, true));
          return Promise.resolve(scene);
        },
      };
      await compileWorldScene(r, w, camera, sections);
      expect(seen).toHaveLength(1);
      const placeholder = seen[0]!;
      expect(placeholder).not.toBe(w.ghost.object);
      expect(placeholder.material).toBe(materials.ghost);
      expect(placeholder.renderOrder).toBe(GHOST_ORDER);
      expect(placeholder.geometry.getAttribute('position').count, 'one cell: 6 quads').toBe(24);
      // Gone after the compile; the ghost still hidden.
      expect(ghostMeshes(w.scene, false)).toEqual([w.ghost.object]);
      expect(w.ghost.object.visible).toBe(false);
      ready(w.ghost);
      expect(w.ghost.object.visible, 'built, not placed').toBe(false);
      w.ghost.place(0, 64, 0, 1);
      expect(ghostMeshes(w.scene, true)).toEqual([w.ghost.object]);
      w.ghost.hide();
      expect(ghostMeshes(w.scene, true)).toEqual([]);
      w.dispose();
      sections.dispose();
    });

    test(`${kind}: the ghost's fluids are in the scene at \`GHOST_ORDER\`, hidden until a ghost with water is placed; \`compile\` counts their placeholder visible and takes it out, also after a throw (SP7e spec §13)`, async () => {
      const { sections, w, camera } = world(kind);
      expect(w.scene.children).toContain(w.ghost.fluids);
      expect(w.ghost.fluids.renderOrder).toBe(GHOST_ORDER);
      expect(ghostMeshes(w.scene, true, 'ghostFluids')).toEqual([]);
      // The walk sees one mesh of the fluids' material, a one-cell placeholder with its quads, not the ghost's own.
      const seen: Mesh[] = [];
      const r = {
        compileAsync(scene: Object3D): Promise<unknown> {
          seen.push(...ghostMeshes(scene, true, 'ghostFluids'));
          return Promise.resolve(scene);
        },
      };
      await compileWorldScene(r, w, camera, sections);
      expect(seen).toHaveLength(1);
      const placeholder = seen[0]!;
      expect(placeholder).not.toBe(w.ghost.fluids);
      expect(placeholder.renderOrder).toBe(GHOST_ORDER);
      expect(placeholder.geometry.getAttribute('position').count, 'one cell: 6 quads').toBe(24);
      expect(ghostMeshes(w.scene, false, 'ghostFluids')).toEqual([w.ghost.fluids]);
      const fails = { compileAsync(): Promise<unknown> { throw new Error('compile failed'); } };
      await expect(compileWorldScene(fails, w, camera, sections)).rejects.toThrow('compile failed');
      expect(ghostMeshes(w.scene, false, 'ghostFluids')).toEqual([w.ghost.fluids]);
      expect(w.ghost.fluids.visible).toBe(false);
      ready(w.ghost, (AIR << 8) | WATER_SOURCE);
      expect(w.ghost.fluids.visible, 'built, not placed').toBe(false);
      w.ghost.place(0, 64, 0, 1);
      expect(ghostMeshes(w.scene, true, 'ghostFluids')).toEqual([w.ghost.fluids]);
      w.ghost.hide();
      expect(ghostMeshes(w.scene, true, 'ghostFluids')).toEqual([]);
      // `dispose` frees the placeholder's geometry and its material, which is its own.
      const freed: string[] = [];
      placeholder.geometry.addEventListener('dispose', () => { freed.push('geometry'); });
      (placeholder.material as Material).addEventListener('dispose', () => { freed.push('material'); });
      w.dispose();
      expect(freed.sort()).toEqual(['geometry', 'material']);
      sections.dispose();
    });
  }

  test('a compile that throws still removes the placeholder', async () => {
    const { sections, w, camera } = world('batch');
    const r = { compileAsync(): Promise<unknown> { throw new Error('compile failed'); } };
    await expect(compileWorldScene(r, w, camera, sections)).rejects.toThrow('compile failed');
    expect(ghostMeshes(w.scene, false)).toEqual([w.ghost.object]);
    w.dispose();
    sections.dispose();
  });

  test('with a RegionMesh holding 64 translucent regions after its sort, the ghost and its fluids sort after every one of them and before the dimmed box', () => {
    const { sections, w, camera } = world('mesh');
    for (let rx = 0; rx < 8; rx++) {
      for (let rz = 0; rz < 8; rz++) sections.stage(fakePayload(8 * rx + 3, 8 * rz + 3, [{ sy: 4, pass: 2, quads: 1 }]), 1);
    }
    pumpAll(sections);
    sections.revealAll();
    camera.position.set(512, 120, 512);
    camera.lookAt(0, 60, 0);
    camera.updateMatrixWorld(true);
    sections.sortTranslucent(camera.position.x, camera.position.y, camera.position.z);
    const water: Mesh[] = [];
    sections.root.traverse((o) => {
      if ((o as Mesh).isMesh === true && o.userData['pass'] === MESH_PASS_TRANSLUCENT) water.push(o as Mesh);
    });
    expect(water).toHaveLength(64);
    // The ghost and its box far behind every region: by depth alone they would be drawn first.
    ready(w.ghost, (LADDER << 8) | WATER_SOURCE);
    w.ghost.place(-900, 0, -900, 0);
    w.ghostBox.set(-900, 0, -900, -899, 1, -899, GHOST_CYAN);
    w.scene.updateMatrixWorld(true);

    const list = new WebGLRenderList(undefined as never);
    list.init();
    const proj = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const v = new Vector3();
    const project = (o: Object3D, groupOrder: number): void => {
      if (!o.visible) return;
      if ((o as Group).isGroup === true) groupOrder = o.renderOrder;
      else if ((o as Mesh).isMesh === true || (o as LineSegments).isLineSegments === true) {
        const z = v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(proj).z;
        const m = o as Mesh;
        (list.push as (...a: unknown[]) => void)(o, m.geometry, m.material as Material, groupOrder, z, null, camera);
      }
      for (const c of o.children) project(c, groupOrder);
    };
    project(w.scene, 0);
    list.sort(opaquePassSort({ terrainCutout: new ShaderMaterial() }), undefined as never, false);
    const transparent = list.transparent.map((i) => i.object);
    const at = transparent.indexOf(w.ghost.object);
    expect(at, 'the ghost is drawn in the transparent list').toBeGreaterThanOrEqual(0);
    for (const m of water) expect(transparent.indexOf(m)).toBeLessThan(at);
    const fluidsAt = transparent.indexOf(w.ghost.fluids);
    expect(fluidsAt).toBeGreaterThan(Math.max(...water.map((m) => transparent.indexOf(m))));
    const dim: Object3D[] = [];
    w.ghostBox.object.traverse((o) => { if ((o as LineSegments).isLineSegments === true && o.renderOrder === VOLUME_DIM_ORDER) dim.push(o); });
    expect(dim).toHaveLength(1);
    expect(transparent.indexOf(dim[0]!)).toBeGreaterThan(at);
    expect(transparent.indexOf(dim[0]!)).toBeGreaterThan(fluidsAt);
    w.dispose();
    sections.dispose();
  });
});

describe('the replaced cells in the scene (SP5c spec §6.3, §6.4)', () => {
  const world = (kind: SectionRendererKind) => {
    const materials = createMaterialSystem({ variant: kind, ao: true, smoothLight: true }, createFlatColorArray());
    const sections = createSectionRenderer(kind, materials);
    const w = createWorldScene(sections, createSky(materials), materials);
    return { sections, w, materials, camera: new PerspectiveCamera(70, 16 / 9, 0.1, 336) };
  };
  const instanced = (root: Object3D, visibleOnly: boolean): InstancedMesh[] => {
    const out: InstancedMesh[] = [];
    const visit = (o: Object3D): void => { if ((o as InstancedMesh).isInstancedMesh === true) out.push(o as InstancedMesh); };
    if (visibleOnly) root.traverseVisible(visit);
    else root.traverse(visit);
    return out;
  };

  test('the overlay is in the scene at `renderOrder` `VOLUME_DIM_ORDER`, hidden until set; `compile` counts it visible and hides it again, also after a throw', async () => {
    const { sections, w, camera } = world('batch');
    expect(w.scene.children).toContain(w.replaced.object);
    expect(w.replaced.object.renderOrder).toBe(VOLUME_DIM_ORDER);
    expect(instanced(w.scene, false)).toEqual([w.replaced.object]);
    expect(instanced(w.scene, true)).toEqual([]);
    // three's compile walks only visible objects: the walk sees the overlay (its instancing program is new to the page).
    const seen: InstancedMesh[] = [];
    const r = {
      compileAsync(scene: Object3D): Promise<unknown> {
        seen.push(...instanced(scene, true));
        return Promise.resolve(scene);
      },
    };
    await compileWorldScene(r, w, camera, sections);
    expect(seen).toEqual([w.replaced.object]);
    expect(w.replaced.object.visible).toBe(false);
    const fails = { compileAsync(): Promise<unknown> { throw new Error('compile failed'); } };
    await expect(compileWorldScene(fails, w, camera, sections)).rejects.toThrow('compile failed');
    expect(w.replaced.object.visible).toBe(false);
    w.replaced.set(0, 64, 0, new Int32Array([0, 0, 0, 1, 0, 0]), 2);
    expect(instanced(w.scene, true)).toEqual([w.replaced.object]);
    w.replaced.hide();
    expect(instanced(w.scene, true)).toEqual([]);
    w.dispose();
    sections.dispose();
  });

  test('with a RegionMesh holding 64 translucent regions after its sort, the overlay sorts after every one of them and after the ghost', () => {
    const { sections, w, camera } = world('mesh');
    for (let rx = 0; rx < 8; rx++) {
      for (let rz = 0; rz < 8; rz++) sections.stage(fakePayload(8 * rx + 3, 8 * rz + 3, [{ sy: 4, pass: 2, quads: 1 }]), 1);
    }
    pumpAll(sections);
    sections.revealAll();
    camera.position.set(512, 120, 512);
    camera.lookAt(0, 60, 0);
    camera.updateMatrixWorld(true);
    sections.sortTranslucent(camera.position.x, camera.position.y, camera.position.z);
    const water: Mesh[] = [];
    sections.root.traverse((o) => {
      if ((o as Mesh).isMesh === true && o.userData['pass'] === MESH_PASS_TRANSLUCENT) water.push(o as Mesh);
    });
    expect(water).toHaveLength(64);
    expect(Math.max(...water.map((m) => m.renderOrder))).toBe(63);
    // The ghost and the overlay far behind every region: by depth alone they would be drawn first. The ghost nearer the
    // camera than the overlay, so the overlay would be drawn before it by depth too.
    w.ghost.setClipboard(1, 1, 1, new Uint32Array([STONE << 8]));
    for (let i = 0; i < 100 && w.ghost.build === 'building'; i++) w.ghost.step(() => 0);
    w.ghost.place(-800, 0, -800, 0);
    w.replaced.set(-900, 0, -900, new Int32Array([0, 0, 0]), 1);
    w.scene.updateMatrixWorld(true);

    const list = new WebGLRenderList(undefined as never);
    list.init();
    const proj = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const v = new Vector3();
    const project = (o: Object3D, groupOrder: number): void => {
      if (!o.visible) return;
      if ((o as Group).isGroup === true) groupOrder = o.renderOrder;
      else if ((o as Mesh).isMesh === true || (o as LineSegments).isLineSegments === true) {
        const z = v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(proj).z;
        const m = o as Mesh;
        (list.push as (...a: unknown[]) => void)(o, m.geometry, m.material as Material, groupOrder, z, null, camera);
      }
      for (const c of o.children) project(c, groupOrder);
    };
    project(w.scene, 0);
    list.sort(opaquePassSort({ terrainCutout: new ShaderMaterial() }), undefined as never, false);
    const transparent = list.transparent.map((i) => i.object);
    const at = transparent.indexOf(w.replaced.object);
    expect(at, 'the overlay is drawn in the transparent list').toBeGreaterThanOrEqual(0);
    for (const m of water) expect(transparent.indexOf(m)).toBeLessThan(at);
    const ghostAt = transparent.indexOf(w.ghost.object);
    expect(ghostAt).toBeGreaterThanOrEqual(0);
    expect(ghostAt).toBeLessThan(at);
    expect(transparent.at(-1)).toBe(w.replaced.object);
    w.dispose();
    sections.dispose();
  });
});

describe('the tool\'s draw calls (SP5c spec §6.4, §10.4: L12\'s `toolDrawCallsMax`)', () => {
  test('`toolDrawCalls()` is 0 with the tool hidden and 7 with both boxes, the ghost, its fluids and the overlay shown', () => {
    const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, createFlatColorArray());
    const sections = createSectionRenderer('batch', materials);
    const w = createWorldScene(sections, createSky(materials), materials);
    // Nothing of the tool's shows: the outline is not the tool's (§6.4), so it never counts.
    w.outline.set(0, 64, 0, 1, 65, 1);
    expect(toolDrawCallsOf(w)).toBe(0);
    // The selection's box: its depth-tested and its dimmed lines.
    w.selectionBox.set(0, 64, 0, 4, 66, 4, SELECTION_YELLOW);
    expect(toolDrawCallsOf(w)).toBe(2);
    w.ghostBox.set(8, 64, 8, 9, 65, 9, GHOST_CYAN);
    expect(toolDrawCallsOf(w)).toBe(4);
    // A ghost built but not placed draws nothing; placed, one.
    w.ghost.setClipboard(1, 1, 1, new Uint32Array([STONE << 8]));
    for (let i = 0; i < 100 && w.ghost.build === 'building'; i++) w.ghost.step(() => 0);
    expect(toolDrawCallsOf(w)).toBe(4);
    w.ghost.place(8, 64, 8, 0);
    expect(toolDrawCallsOf(w)).toBe(5);
    w.replaced.set(8, 64, 8, new Int32Array([0, 0, 0]), 1);
    expect(toolDrawCallsOf(w)).toBe(6);
    // A waterlogged ladder: its fluids are one more. Of water only, hidden: neither.
    w.ghost.setClipboard(1, 1, 1, new Uint32Array([(LADDER << 8) | WATER_SOURCE]));
    for (let i = 0; i < 100 && w.ghost.build === 'building'; i++) w.ghost.step(() => 0);
    w.ghost.place(8, 64, 8, 0);
    expect(toolDrawCallsOf(w)).toBe(7);
    w.ghost.setClipboard(1, 1, 1, new Uint32Array([(AIR << 8) | WATER_SOURCE]));
    for (let i = 0; i < 100 && w.ghost.build === 'building'; i++) w.ghost.step(() => 0);
    w.ghost.place(8, 64, 8, 0);
    w.ghost.hide();
    expect(toolDrawCallsOf(w)).toBe(5);
    // Hidden again, one by one.
    w.replaced.hide();
    w.ghost.hide();
    w.ghostBox.hide();
    w.selectionBox.hide();
    expect(toolDrawCallsOf(w)).toBe(0);
    w.dispose();
    sections.dispose();
  });
});

describe('the X-ray pass\'s draws in the last frame (SP6a spec §10.6: L14\'s `xrayDrawCallsMax`, `xrayVertexBytes`)', () => {
  /** The section renderer's region objects of `pass` (one per region and pass). */
  const objectsOf = (root: Object3D, pass: number): Mesh[] => {
    const out: Mesh[] = [];
    root.traverse((o) => { if ((o as Mesh).isMesh === true && o.userData['pass'] === pass) out.push(o as Mesh); });
    return out;
  };
  /** three's `renderObject` (WebGLRenderer.js) calls the material's `onBeforeRender` once per object it draws. */
  const draw = (o: Mesh): void => {
    (o.material as Material).onBeforeRender(undefined as never, undefined as never, undefined as never, o.geometry, o, null as never);
  };
  const vertexBytes = (o: Mesh): number =>
    o.geometry.getAttribute('position').array.byteLength + o.geometry.getAttribute('data').array.byteLength;

  for (const kind of ['batch', 'mesh'] as const) {
    test(`${kind}: \`xrayDrawCalls()\` counts the pass-3 objects drawn since the frame's reset and \`xrayVertexBytes()\` their vertex arrays' bytes`, () => {
      const materials = createMaterialSystem({ variant: kind, ao: true, smoothLight: true }, createFlatColorArray());
      const sections = createSectionRenderer(kind, materials);
      // Three regions with X-ray rows (one with opaque rows too), one region with opaque rows only.
      sections.stage(fakePayload(1, 1, [{ sy: 4, pass: 0, quads: 3 }, { sy: 4, pass: 3, quads: 2 }]), 1);
      sections.stage(fakePayload(9, 1, [{ sy: 5, pass: 3, quads: 5 }]), 1);
      sections.stage(fakePayload(1, 9, [{ sy: 6, pass: 3, quads: 1 }]), 1);
      sections.stage(fakePayload(9, 9, [{ sy: 3, pass: 0, quads: 4 }]), 1);
      pumpAll(sections);
      sections.revealAll();
      const counter = createXrayDrawCounter(materials.xray);
      const xray = objectsOf(sections.root, MESH_PASS_XRAY);
      const opaque = objectsOf(sections.root, 0);
      expect([xray.length, opaque.length]).toEqual([3, 2]);
      // Nothing drawn yet.
      expect([counter.calls(), counter.vertexBytes()]).toEqual([0, 0]);
      // A frame drawing everything: the three X-ray objects count, the opaque ones never.
      counter.reset();
      for (const o of [...opaque, ...xray]) draw(o);
      const all = xray.reduce((n, o) => n + vertexBytes(o), 0);
      expect(all).toBeGreaterThan(0);
      expect([counter.calls(), counter.vertexBytes()]).toEqual([3, all]);
      // The next frame culls two of them: the counts are that frame's, not a running total.
      counter.reset();
      draw(xray[1]!);
      draw(opaque[0]!);
      expect([counter.calls(), counter.vertexBytes()]).toEqual([1, vertexBytes(xray[1]!)]);
      // A frame with the X-ray pass not drawn at all.
      counter.reset();
      for (const o of opaque) draw(o);
      expect([counter.calls(), counter.vertexBytes()]).toEqual([0, 0]);
      sections.dispose();
      materials.dispose();
    });
  }
});

describe('withRegionsUnculled (SP4b spec §3.9, §4.5)', () => {
  test('frustum culling is off inside fn on every region object and restored after, also after a throw', () => {
    const { root, meshes } = scene();
    // A region still unculled for its pending upload keeps that after the warm-up.
    meshes[2]!.frustumCulled = false;
    const before = meshes.map((m) => m.frustumCulled);
    const inside: boolean[] = [];
    withRegionsUnculled(root, () => {
      for (const m of meshes) inside.push(m.frustumCulled);
    });
    expect(inside).toEqual([false, false, false, false]);
    expect(meshes.map((m) => m.frustumCulled)).toEqual(before);

    expect(() => withRegionsUnculled(root, () => {
      expect(meshes.every((m) => !m.frustumCulled)).toBe(true);
      throw new Error('render failed');
    })).toThrow('render failed');
    expect(meshes.map((m) => m.frustumCulled)).toEqual(before);
  });
});

describe('applyRenderDistance (SP4b spec §5)', () => {
  test('camera.far is 288 at RD 10 and the projection matrix updated', () => {
    const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 336);
    applyRenderDistance(camera, 10);
    expect(camera.far).toBe(288);
    const expected = new PerspectiveCamera(70, 16 / 9, 0.1, 288);
    expect(camera.projectionMatrix.elements).toEqual(expected.projectionMatrix.elements);
  });
});

describe('the floating origin in the terrain shader (SP8a spec §4.3)', () => {
  test('`draw` gives the materials the origin right after the frame\'s uniforms and before the scene is drawn (no GL context in Node: the source)', () => {
    const src = readFileSync(new URL('../../src/render/renderer.ts', import.meta.url), 'utf8');
    const at = src.indexOf('  const draw = (state: FrameState): void => {');
    expect(at).toBeGreaterThanOrEqual(0);
    const draw = src.slice(at, src.indexOf('\n  };', at));
    const set = draw.indexOf('    materials.setFrameUniforms(state);\n    materials.setOrigin(origin.x, origin.y, origin.z);\n');
    expect(set).toBeGreaterThanOrEqual(0);
    expect(draw.indexOf('renderer.render(scene, camera)')).toBeGreaterThan(set);
  });
});

describe('the tint texture\'s upload (SP8a spec §4.5)', () => {
  test('every draw sends the columns written since the last one before the scene is drawn, and nothing else draws (no GL context in Node: the source)', () => {
    const src = readFileSync(new URL('../../src/render/renderer.ts', import.meta.url), 'utf8');
    const at = src.indexOf('  const draw = (state: FrameState): void => {');
    const draw = src.slice(at, src.indexOf('\n  };', at));
    const sent = draw.indexOf('tint.upload(renderer);');
    expect(sent).toBeGreaterThan(0);
    expect(draw.indexOf('renderer.render(scene, camera)')).toBeGreaterThan(sent);
    // `frame` and `warmUp` both go through `draw`: later, a reveal would flash the wrong colour.
    expect(src.split('renderer.render(')).toHaveLength(2);
    expect(src.split('draw(state)')).toHaveLength(3);
  });
});

describe('cave culling in the renderer\'s frame step (SP6b spec §8.2)', () => {
  const RENDERER_SRC = new URL('../../src/render/renderer.ts', import.meta.url);

  test('applyRenderDistance(camera, rd, culler) reaches culler.setRadius(rd): a real culler walks a column 3 away at RD 3, not at RD 2; createWorldRenderer applies the load\'s RD at creation and every setRenderDistance (no GL context in Node: the source)', () => {
    const camera = new PerspectiveCamera(70, 16 / 9, 0.1, 336);
    const radii: number[] = [];
    applyRenderDistance(camera, 10, { setRadius: (rd) => radii.push(rd) });
    expect([radii, camera.far]).toEqual([[10], 288]);
    // Section (3, 4, 0) lies 3 columns from the camera's (0, 4, 0), every column open (none revealed).
    const reached = (rd: number): boolean => {
      const c = createCaveCuller();
      applyRenderDistance(camera, rd, c);
      c.setCamera(8, 8, 8);
      c.frame(0, Number.POSITIVE_INFINITY, null, 0);
      expect([c.walk.walkId, c.walk.running]).toEqual([1, false]);
      return c.walk.stamp[torusSlot(3, 0) * 24 + 4] === 1;
    };
    expect([reached(2), reached(3)]).toEqual([false, true]);
    const src = readFileSync(RENDERER_SRC, 'utf8');
    expect(src).toContain('  applyRenderDistance(camera, o.rd, sections.culler);');
    expect(src).toContain('    setRenderDistance(rd) {\n      applyRenderDistance(camera, rd, sections.culler);\n    },');
  });

  test('the frame step\'s clock polls without throwing: the cull step gives the culler the camera\'s world position (origin + camera.position), again only when it moved, and slices its walk on `performance.now`, called bound; `performance.now` passed unbound throws when the slice polls', () => {
    expect(CULL_SLICE_MS).toBe(0.5);
    const c = createCaveCuller();
    c.setRadius(4);
    const camera = new PerspectiveCamera();
    camera.position.set(8.5, 40.25, -7.5);
    const origin = { x: 512, y: 0, z: -1024 };
    const setCamera = vi.spyOn(c, 'setCamera');
    const frame = vi.spyOn(c, 'frame');
    const step = createCullStep(c, origin, camera);
    const now = vi.spyOn(performance, 'now');
    try {
      expect(() => step()).not.toThrow();
      // The frame's time, the slice's start and at least one poll after 256 pops (the walk reaches about 1,200 sections).
      expect(now.mock.calls.length).toBeGreaterThanOrEqual(3);
    } finally {
      now.mockRestore();
    }
    expect(setCamera.mock.calls).toEqual([[520.5, 40.25, -1031.5]]);
    expect(frame.mock.calls[0]!.slice(1)).toEqual([Number.POSITIVE_INFINITY, expect.any(Function), 0.5]);
    expect(c.walk.walkId).toBe(1);
    // At rest the culler's frame still runs, with no new camera; a move (the camera, or a rebase of the origin) gives it.
    step();
    expect([setCamera.mock.calls.length, frame.mock.calls.length]).toEqual([1, 2]);
    camera.position.y = 41;
    step();
    origin.x = 0;
    step();
    expect(setCamera.mock.calls.slice(1)).toEqual([[520.5, 41, -1031.5], [8.5, 41, -1031.5]]);
    expect(() => createCullStep(createCaveCuller(), origin, camera, performance.now)()).toThrow(TypeError);
    // The page's frame runs it before the draw on the module's one clock; warmUp holds the culler (everything drawn) and
    // keeps the hold while the reveals are held (no GL context in Node: the source).
    const src = readFileSync(RENDERER_SRC, 'utf8');
    expect(src).toContain('\nconst NOW = (): number => performance.now();\n');
    expect(src).toContain('  const cull = createCullStep(sections.culler, origin, camera);\n');
    expect(src).toContain('    frame(state) {\n      const t0 = NOW();\n      cull();\n      cullWalkMs[0] = NOW() - t0;\n      stepReveal(reveal, state.stepS, origin, camera);\n      draw(state);\n    },');
    expect(src).toContain('      sections.culler.setHold(true);\n      try {\n        withSectionsShown(sections.root, () => withRegionsUnculled(sections.root, () => draw(state)));\n      } finally {\n        sections.culler.setHold(!sections.root.visible);\n      }');
  });
});

describe('the reveal manager\'s step in the renderer\'s frame (SP7b spec §4.5, D22)', () => {
  const RENDERER_SRC = new URL('../../src/render/renderer.ts', import.meta.url);

  test('stepReveal calls the manager\'s step once with the frame\'s stepS at the camera\'s world position (the floating origin plus camera.position) floored to its block, so no fresh double crosses the call; with no manager it does nothing', () => {
    const calls: number[][] = [];
    const m = { step: (stepS: number, x: number, z: number) => { calls.push([stepS, x, z]); } };
    const camera = new PerspectiveCamera();
    camera.position.set(8.5, 40.25, -7.5);
    const origin = { x: 512, y: 0, z: -1024 };
    stepReveal(m, 0.0167, origin, camera);
    expect(calls).toEqual([[0.0167, 520, -1032]]);
    stepReveal(null, 0.25, origin, camera);
    expect(calls).toHaveLength(1);
  });

  test('`frame` steps the manager `setReveal` set once per frame, after the cave culler\'s step and before `sortTranslucent` (the draw\'s first call), with the state\'s stepS; `warmUp` does not step it (no GL context in Node: the source)', () => {
    const src = readFileSync(RENDERER_SRC, 'utf8');
    const frame = src.slice(src.indexOf('    frame(state) {'), src.indexOf('    warmUp(state) {'));
    expect(frame.match(/stepReveal\(/g)).toHaveLength(1);
    expect(frame.indexOf('cull();')).toBeLessThan(frame.indexOf('stepReveal(reveal, state.stepS, origin, camera);'));
    expect(frame.indexOf('stepReveal(reveal, state.stepS, origin, camera);')).toBeLessThan(frame.indexOf('draw(state);'));
    expect(src).toContain('  const draw = (state: FrameState): void => {\n    // The camera in scene coordinates, relative to the floating origin (ruling P17).\n    sections.sortTranslucent(');
    const warm = src.slice(src.indexOf('    warmUp(state) {'), src.indexOf('    setRenderDistance(rd) {'));
    expect(warm).not.toContain('stepReveal');
    expect(src).toContain('    setReveal(m) {\n      reveal = m;\n    },');
    expect(src).toContain('  let reveal: Pick<RevealManager, \'step\'> | null = null;');
  });
});

describe('the culled sections and the culling\'s main-thread time of the last frame (SP6b spec §8.5, §12.6: L13\'s `cullMainMeanMs`, `cullMainMaxMs` and culled sections; rulings P41, P55, P58)', () => {
  const RENDERER_SRC = new URL('../../src/render/renderer.ts', import.meta.url);
  /** The section renderer's region objects of passes 0-2. */
  const terrainOf = (root: Object3D): Mesh[] => {
    const out: Mesh[] = [];
    root.traverse((o) => { if ((o as Mesh).isMesh === true && typeof o.userData['pass'] === 'number' && o.userData['pass'] < 3) out.push(o as Mesh); });
    return out;
  };
  const camera = new PerspectiveCamera(90, 1, 0.1, 10_000);
  camera.position.set(128, 600, 64);
  camera.lookAt(128, 0, 64);
  camera.updateMatrixWorld();
  /** The culler showing walk 5, which stamped exactly `drawn` (sections `torusSlot(cx, cz)·24 + sy`). */
  const showOnly = (s: ReturnType<typeof createSectionRenderer>, drawn: readonly number[]): void => {
    s.culler.walk.stamp.fill(0);
    for (const k of drawn) s.culler.walk.stamp[k] = 5;
    s.culler.shown = 5;
    s.culler.drawAll = false;
  };

  for (const kind of ['batch', 'mesh'] as const) {
    test(`${kind}: \`culledSections()\` counts the sections (one per section and pass) culling dropped from passes 0-2 in the last frame: ${kind === 'batch' ? 'the filter\'s dropped entries' : 'the rows of the arenas set to (0, 0)'}; 0 with everything drawn`, () => {
      const materials = createMaterialSystem({ variant: kind, ao: true, smoothLight: true }, createFlatColorArray());
      const sections = createSectionRenderer(kind, materials);
      // Region (0, 0): column (0, 0) with opaque rows at sy 4 and 6 and a water row at 4. Region (1, 0): column (9, 0)
      // with opaque rows at sy 4 and 10, a water row at 10 and an X-ray row (never culled).
      sections.stage(fakePayload(0, 0, [{ sy: 4, pass: 0, quads: 2 }, { sy: 6, pass: 0, quads: 1 }, { sy: 4, pass: 2, quads: 1 }]), 1);
      sections.stage(fakePayload(9, 0, [{ sy: 4, pass: 0, quads: 1 }, { sy: 10, pass: 0, quads: 3 }, { sy: 10, pass: 2, quads: 1 }, { sy: 10, pass: 3, quads: 1 }]), 1);
      pumpAll(sections);
      sections.root.updateMatrixWorld(true);
      // The renderer's frame: the step before three's render, then three's `renderObject` on each region object it draws.
      const frame = (): void => {
        sections.sortTranslucent(camera.position.x, camera.position.y, camera.position.z);
        for (const o of terrainOf(sections.root)) o.onBeforeRender(null as never, null as never, camera, o.geometry, o.material as Material, null as never);
      };
      expect(sections.culledSections()).toBe(0);
      // Before any walk (`drawAll`): nothing culled.
      frame();
      expect(sections.culledSections()).toBe(0);
      // Only section (0, 4, 0) drawn: column (0, 0)'s sy 6 opaque row is culled on RegionBatch (its arena still draws on
      // RegionMesh), and every terrain row of region (1, 0), 3 of them.
      showOnly(sections, [torusSlot(0, 0) * 24 + 4]);
      frame();
      expect(sections.culledSections()).toBe(kind === 'batch' ? 4 : 3);
      frame();
      expect(sections.culledSections()).toBe(kind === 'batch' ? 4 : 3);
      // Everything drawn again (`drawAll`, as culling off, the X-ray or the eye out of range set it): 0 in the next frame.
      sections.culler.drawAll = true;
      frame();
      expect(sections.culledSections()).toBe(0);
      sections.dispose();
      materials.dispose();
    });
  }

  test('the WorldRenderer reads them per frame (no GL context in Node: the source): `culledSections()` is the section renderer\'s, `cullMainMs()` the frame\'s walk slice timed on the module\'s clock plus the section renderer\'s filter ms; the section renderer times its filter on that clock; `warmUp` walks nothing', () => {
    const src = readFileSync(RENDERER_SRC, 'utf8');
    expect(src).toContain('    sections = createSectionRenderer(o.kind, materials, NOW);\n');
    expect(src).toContain('    frame(state) {\n      const t0 = NOW();\n      cull();\n      cullWalkMs[0] = NOW() - t0;\n      stepReveal(reveal, state.stepS, origin, camera);\n      draw(state);\n    },');
    expect(src).toContain('    culledSections() {\n      return sections.culledSections();\n    },');
    expect(src).toContain('    cullMainMs() {\n      return cullWalkMs[0]! + sections.cullFilterMs();\n    },');
    expect(src).toContain('      cullWalkMs[0] = 0;\n      sections.culler.setHold(true);');
  });
});

describe('the live Water toggle at the materials (SP7a spec §7, §6.6, D10, D28; ruling P44)', () => {
  test('RegionBatch: with 3 regions of translucent arenas, 6 toggles over 30 frames: `waterTier` is written once per toggle; no material is created or disposed, and every material\'s `version`, `defines`, `vertexShader` and `fragmentShader` are unchanged across the toggles; every arena\'s draw order and draw range are unchanged', () => {
    const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, createFlatColorArray());
    const sections = createSectionRenderer('batch', materials);
    // Three regions in a row along x, each with water and opaque rows.
    for (let k = 0; k < 3; k++) sections.stage(fakePayload(8 * k + 3, 3, [{ sy: 4, pass: 0, quads: 1 }, { sy: 5, pass: MESH_PASS_TRANSLUCENT, quads: 2 }]), 1);
    pumpAll(sections);
    sections.revealAll();
    const frame = { t: 0.25, brightness: 0.3, eyeSky: 15, rd: 12, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 };
    const eye = new Vector3(-200, 100, 64);
    materials.setFrameUniforms(frame);
    sections.sortTranslucent(eye.x, eye.y, eye.z);

    // Every material the system and the scene hold, with what a relink would change.
    const reachable = (): Set<Material> => {
      const out = new Set<Material>([materials.terrainOpaque, materials.terrainCutout, materials.water, materials.sky, materials.decodeDebug, materials.ghost, materials.xray]);
      sections.root.traverse((o) => { if ((o as Mesh).isMesh === true) out.add((o as Mesh).material as Material); });
      return out;
    };
    const programOf = (m: Material) => {
      const sm = m as ShaderMaterial;
      return { name: m.name, version: m.version, defines: JSON.stringify(sm.defines ?? null), vertexShader: sm.vertexShader, fragmentShader: sm.fragmentShader };
    };
    const before = reachable();
    const programs = [...before].map(programOf);
    let disposed = 0;
    for (const m of before) m.addEventListener('dispose', () => { disposed++; });
    const translucent = (): Object3D[] => {
      const out: Object3D[] = [];
      sections.root.traverse((o) => { if ((o as Mesh).isMesh === true && o.userData['pass'] === MESH_PASS_TRANSLUCENT) out.push(o); });
      return out;
    };
    const arenas = translucent();
    expect(arenas).toHaveLength(3);
    // RegionBatch's draw order: three's transparent list, each water batch sorting its own instances (`sortObjects`).
    const drawn = () => arenas.map((o) => ({
      order: o.renderOrder, sortObjects: (o as BatchedMesh).sortObjects, visible: o.visible, range: { ...(o as Mesh).geometry.drawRange },
    }));
    const drawn0 = drawn();
    expect(drawn0.every((d) => d.sortObjects && d.visible)).toBe(true);

    // Count the writes to the water's `waterTier` uniform (the system's one shared uniform object).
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
      sections.sortTranslucent(eye.x, eye.y, eye.z);
    }
    expect(toggles).toEqual([0, 1, 0, 1, 0, 1]);
    expect(writes, 'one write per toggle, none per frame').toBe(6);
    expect(value).toBe(1);
    expect(disposed).toBe(0);
    const after = reachable();
    expect([...after]).toEqual([...before]);
    expect([...after].map(programOf)).toEqual(programs);
    expect(translucent()).toEqual(arenas);
    expect(drawn()).toEqual(drawn0);
    sections.dispose();
    materials.dispose();
  });
});

describe('the opaque list\'s order (spec §6.1; SP5a spec §3.5)', () => {
  test('`opaquePassSort` orders the outline after the cutout pass', () => {
    const terrainOpaque = new MeshBasicMaterial();
    const terrainCutout = new ShaderMaterial();
    const sky = new MeshBasicMaterial();
    const outline = createSelection().object;
    const item = (id: number, material: Material, renderOrder: number, z: number): RenderItem =>
      ({ id, groupOrder: 0, material, renderOrder, z }) as unknown as RenderItem;
    // The outline nearest the camera, the cutout farthest: the pass order wins over depth.
    const items = [
      item(1, outline.material as Material, outline.renderOrder, 1),
      item(2, terrainCutout, 0, 90),
      item(3, sky, SKY_RENDER_ORDER, 50),
      item(4, terrainOpaque, 0, 40),
    ];
    items.sort(opaquePassSort({ terrainCutout }));
    expect(items.map((i) => i.id)).toEqual([4, 3, 2, 1]);
  });
});

describe('applyNear (SP5a spec §3.5)', () => {
  test('`applyNear(camera, 0.05)` sets `near` 0.05 and updates `projectionMatrix`', () => {
    expect([NEAR_WALK, NEAR_FLY]).toEqual([0.05, 0.1]);
    const camera = new PerspectiveCamera(70, 16 / 9, NEAR_FLY, 336);
    applyNear(camera, 0.05);
    expect(camera.near).toBe(0.05);
    const expected = new PerspectiveCamera(70, 16 / 9, 0.05, 336);
    expect(camera.projectionMatrix.elements).toEqual(expected.projectionMatrix.elements);
    applyNear(camera, NEAR_FLY);
    expect(camera.projectionMatrix.elements).toEqual(new PerspectiveCamera(70, 16 / 9, 0.1, 336).projectionMatrix.elements);
  });
});

describe('gpuEstimateOf (SP4b spec §8.4)', () => {
  const parts = {
    sections: { gpuBytes: () => 1_835_008 },
    sky: {
      attributes: { position: { array: new Float32Array(9) }, uv: { array: new Uint16Array(6) } },
      index: { array: new Uint16Array(3) },
    },
    textures: () => 1234,
    lightmap: { image: { data: new Uint8Array(1024) } },
    canvas: { width: 1600, height: 900 },
  };

  test('each field from its object\'s sizes, written into out and returned', () => {
    const out: GpuEstimate = { sectionsBytes: -1, skyBytes: -1, textureBytes: -1, lightmapBytes: -1, drawingBufferBytes: -1 };
    expect(gpuEstimateOf(parts, out)).toBe(out);
    expect(out).toEqual({
      sectionsBytes: 1_835_008,
      skyBytes: 36 + 12 + 6,
      textureBytes: 1234,
      lightmapBytes: 1024,
      drawingBufferBytes: 1600 * 900 * 8,
    });
  });

  test('the textures are the tile array, the tint square and the two colour maps (SP8a spec §4.5; the wiring by the source, no GL context in Node)', () => {
    const tiles = createTileArray(flatTiles());
    const tint = createTintTexture();
    const climate = createClimateMap();
    const out = gpuEstimateOf({ ...parts, textures: () => tiles.bytes + tint.bytes + climate.bytes }, {} as GpuEstimate);
    expect(out.textureBytes).toBe(tiles.bytes + 4_194_304 + 524_288);
    const src = readFileSync(new URL('../../src/render/renderer.ts', import.meta.url), 'utf8');
    expect(src).toContain('textures: () => tiles.bytes + tint.bytes + climate.bytes,');
    expect(src).toContain('{ tintMap: tint.texture, climateMap: climate.texture }');
    // Freed when the renderer is, and when its making fails.
    for (const name of ['tint', 'climate']) expect(src.split(`${name}.dispose();`), name).toHaveLength(3);
  });
});

describe('the tile array on the GPU (SP8a spec §4.4)', () => {
  const TEXTURE_2D_ARRAY = 0x8c1a;
  const EXT = { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe };

  /** What `uploadTiles` uses of a `WebGLRenderer`: `calls` in order; the card's `max`, or no extension when null. */
  const fakeRenderer = (max: number | null) => {
    const calls: unknown[][] = [];
    const webglTexture = { gl: 'texture' };
    let value = 1;
    const gl = {
      TEXTURE_2D_ARRAY,
      texParameterf: (target: number, name: number, v: number) => {
        calls.push(['texParameterf', target, name, v]);
        value = v;
      },
      getTexParameter: (target: number, name: number) => (target === TEXTURE_2D_ARRAY && name === EXT.TEXTURE_MAX_ANISOTROPY_EXT ? value : null),
    };
    const renderer = {
      initTexture: (t: unknown) => { calls.push(['initTexture', t]); },
      properties: { get: () => ({ __webglTexture: webglTexture }) },
      state: { bindTexture: (target: number, t: unknown) => { calls.push(['bindTexture', target, t]); } },
      extensions: { get: (name: string) => (name === 'EXT_texture_filter_anisotropic' && max !== null ? EXT : null) },
      capabilities: { getMaxAnisotropy: () => max ?? 0 },
      getContext: () => gl,
    };
    return { renderer: renderer as unknown as WebGLRenderer, calls, webglTexture };
  };

  test('uploadTiles sets the anisotropy by hand, because three skips it under a nearest filter', () => {
    const tiles = createTileArray(flatTiles());
    for (const [max, want] of [[16, ANISOTROPY], [2, 2]] as const) {
      const { renderer, calls, webglTexture } = fakeRenderer(max);
      expect(uploadTiles(renderer, tiles, false), `maximum ${max}`).toBe(want);
      expect(calls).toEqual([
        ['initTexture', tiles.texture],
        ['bindTexture', TEXTURE_2D_ARRAY, webglTexture],
        ['texParameterf', TEXTURE_2D_ARRAY, EXT.TEXTURE_MAX_ANISOTROPY_EXT, want],
      ]);
    }
    const none = fakeRenderer(null);
    expect(uploadTiles(none.renderer, tiles, false)).toBe(1);
    expect(none.calls.map(([name]) => name)).not.toContain('texParameterf');
    expect(none.calls[0]).toEqual(['initTexture', tiles.texture]);
  });

  test('a software renderer keeps anisotropy 1, whatever its maximum: with more it blends the texels up close', () => {
    const { renderer, calls } = fakeRenderer(16);
    expect(uploadTiles(renderer, createTileArray(flatTiles()), true)).toBe(1);
    expect(calls.filter(([name]) => name === 'texParameterf')).toEqual([['texParameterf', TEXTURE_2D_ARRAY, EXT.TEXTURE_MAX_ANISOTROPY_EXT, 1]]);
  });

  test('setAlbedo swaps the array of every material that draws tiles', () => {
    const materials = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, createFlatColorArray());
    const next = createTileArray(flatTiles()).texture;
    materials.setAlbedo(next);
    for (const m of [materials.terrainOpaque, materials.terrainCutout, materials.ghost]) expect(m.uniforms['albedo']!.value, m.name).toBe(next);
    materials.dispose();
  });

  test('WorldRenderer.tileAnisotropy starts null and setTiles keeps what uploadTiles returns; the old array goes last (no GL context in Node: the source)', () => {
    const src = readFileSync(new URL('../../src/render/renderer.ts', import.meta.url), 'utf8');
    expect(src).toContain('  setTiles(t: PaintedTiles): void;');
    expect(src).toContain('  readonly tileAnisotropy: number | null;');
    expect(src).toContain('  let tileAnisotropy: number | null = null;');
    expect(src).toContain('    get tileAnisotropy() {\n      return tileAnisotropy;\n    },');
    const from = src.indexOf('    setTiles(t) {\n');
    const body = src.slice(from, src.indexOf('\n    },\n', from));
    const steps = ['createTileArray(t)', 'tileAnisotropy = uploadTiles(renderer, next, o.softwareRenderer);', 'next.dispose();', 'throw e;', 'materials.setAlbedo(next.texture);', 'tiles.dispose();', 'tiles = next;'];
    const at = steps.map((step) => body.indexOf(step));
    expect(at.every((i) => i >= 0), at.join()).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe('the X-ray toggle and band (SP6a spec §5.3)', () => {
  /** The clear colour's surface of a `WebGLRenderer`, recording each write. */
  const fakeClear = (hex: number, alpha: number) => {
    const s = { color: new Color().setHex(hex), alpha, writes: 0 };
    return {
      s,
      getClearColor: (target: Color) => target.copy(s.color),
      getClearAlpha: () => s.alpha,
      setClearColor: (c: Color, a = 1) => {
        s.color.copy(c);
        s.alpha = a;
        s.writes++;
      },
    };
  };
  const setup = () => {
    const materials = createMaterialSystem({ variant: 'mesh', ao: true, smoothLight: true }, createFlatColorArray());
    materials.setFrameUniforms({ t: 0.25, brightness: 0.3, eyeSky: 15, rd: 12, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 });
    const sky = createSky(materials);
    const clear = fakeClear(0x123456, 0.5);
    const shown: boolean[] = [];
    const x = createXrayControl(materials, sky, clear as never, { setXray: (on) => { shown.push(on); } });
    const u = materials.xray.uniforms;
    const values = () => [u['xrayOn']!.value, u['xrayYMin']!.value, u['xrayYMax']!.value, u['xrayRadius']!.value];
    return { materials, sky, clear, x, values, shown };
  };

  test('setXray tells the section renderer on every call (its X-ray batches draw nothing while off, SP6a Task 48 lever 4c); the band and the radius do not', () => {
    const { materials, x, shown } = setup();
    expect(shown).toEqual([]);
    x.setXray(true);
    x.setXray(true);
    x.setXrayBand(-40, -9);
    materials.setFrameUniforms({ t: 0.25, brightness: 0.3, eyeSky: 15, rd: 8, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 });
    x.syncRadius();
    x.setXray(false);
    expect(shown).toEqual([true, true, false]);
  });

  test('setXray(true) hides the sky dome and sets the clear colour #0b0e14; setXray(false) restores both', () => {
    const { sky, clear, x, values } = setup();
    expect(XRAY_CLEAR).toBe(0x0b0e14);
    expect(sky.visible).toBe(true);
    x.setXray(true);
    expect(sky.visible).toBe(false);
    expect(clear.s.color.getHex()).toBe(0x0b0e14);
    // The radius is the fog end, (12 − 1)·16 = 176; the band every depth.
    expect(values()).toEqual([1, -64, 319, 176]);
    // A second X while on keeps the colour it restores.
    x.setXray(true);
    x.setXray(false);
    expect(sky.visible).toBe(true);
    expect(clear.s.color.getHex()).toBe(0x123456);
    expect(clear.s.alpha).toBe(0.5);
    expect(values()).toEqual([0, -64, 319, 176]);
  });

  test('setXrayBand writes the two band uniforms only: xrayOn, the radius, the sky dome and the clear colour unchanged', () => {
    const { sky, clear, x, values } = setup();
    x.setXray(true);
    const writes = clear.s.writes;
    x.setXrayBand(-40, -9);
    expect(values()).toEqual([1, -40, -9, 176]);
    expect(sky.visible).toBe(false);
    expect(clear.s.writes).toBe(writes);
    x.setXray(false);
    x.setXrayBand(100, 131);
    expect(values()).toEqual([0, 100, 131, 176]);
    expect(sky.visible).toBe(true);
    // The band stays across a toggle.
    x.setXray(true);
    expect(values()).toEqual([1, 100, 131, 176]);
  });

  test('the radius follows the fog end (no radius forced): `syncRadius` after a render distance change', () => {
    const { materials, x, values } = setup();
    x.setXray(true);
    materials.setFrameUniforms({ t: 0.25, brightness: 0.3, eyeSky: 15, rd: 16.5, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 });
    x.syncRadius();
    expect(values()).toEqual([1, -64, 319, 248]);
  });

  test('setColorMode (SP6b spec §7.2, §7.3) reaches xrayColorMode and writes nothing else: the toggle, the band, the radius, the sky dome and the clear colour unchanged, and no remesh (no `stage` call)', () => {
    const materials = createMaterialSystem({ variant: 'batch', ao: true, smoothLight: true }, createFlatColorArray());
    materials.setFrameUniforms({ t: 0.25, brightness: 0.3, eyeSky: 15, rd: 12, fogBand: 64, nightVision: 0, seconds: 0, eyeFluid: 0, stepS: 0 });
    const sky = createSky(materials);
    const clear = fakeClear(0x123456, 0.5);
    const calls = { setXray: 0, stage: 0 };
    const sections = { setXray: () => { calls.setXray++; }, stage: () => { calls.stage++; } };
    const x = createXrayControl(materials, sky, clear as never, sections);
    const u = materials.xray.uniforms;
    const values = () => [u['xrayOn']!.value, u['xrayYMin']!.value, u['xrayYMax']!.value, u['xrayRadius']!.value];
    x.setXray(true);
    x.setXrayBand(-40, -9);
    const writes = clear.s.writes;
    expect(u['xrayColorMode']!.value).toBe(0);
    x.setColorMode(1);
    expect(u['xrayColorMode']!.value).toBe(1);
    expect(values()).toEqual([1, -40, -9, 176]);
    expect(sky.visible).toBe(false);
    expect(clear.s.writes).toBe(writes);
    expect(calls).toEqual({ setXray: 1, stage: 0 });
    // The mode stays across a toggle: X writes the toggle's uniforms, never the mode.
    x.setXray(false);
    x.setXray(true);
    expect(u['xrayColorMode']!.value).toBe(1);
    x.setColorMode(0);
    expect(u['xrayColorMode']!.value).toBe(0);
    expect(calls.stage).toBe(0);
  });

  test('10,000 setColorMode calls grow the heap by less than 256 KB and stage nothing (a switch writes one uniform, SP6b spec §7.2)', () => {
    const { x, materials } = setup();
    let k = 0;
    const call = (): void => {
      x.setColorMode((k & 1) === 0 ? 1 : 0);
      k++;
    };
    for (let i = 0; i < 100_000; i++) call();
    v8.setFlagsFromString('--expose-gc');
    const gc = runInNewContext('gc') as () => void;
    const JIT_SPACE = /^(code|trusted|shared_trusted)_/;
    const heapUsed = (): number => {
      let b = 0;
      for (const s of v8.getHeapSpaceStatistics()) if (!JIT_SPACE.test(s.space_name)) b += s.space_used_size;
      return b;
    };
    const readings: number[] = [];
    for (let t = 0; t < 3; t++) {
      gc();
      gc();
      const before = heapUsed();
      const profiler = new v8.GCProfiler();
      profiler.start();
      for (let i = 0; i < 10_000; i++) call();
      const after = heapUsed();
      const gcs = profiler.stop()?.statistics.length ?? 0;
      if (gcs > 0) continue;
      readings.push(after - before);
      if (after - before < 256 * 1024) break;
    }
    expect(readings.length, 'every attempt saw a GC').toBeGreaterThan(0);
    expect(readings[readings.length - 1]!, `heap growth over 10,000 calls (attempts: ${readings.join(', ')})`).toBeLessThan(256 * 1024);
    expect(materials.xray.uniforms['xrayColorMode']!.value).toBe(k & 1);
  });

  test('WorldRenderer.setXrayColorMode is the X-ray control\'s setColorMode, nothing more (no GL context in Node: the source)', () => {
    const src = readFileSync(new URL('../../src/render/renderer.ts', import.meta.url), 'utf8');
    expect(src).toContain('  setXrayColorMode(mode: 0 | 1): void;');
    expect(src).toContain('    setXrayColorMode(mode) {\n      xray.setColorMode(mode);\n    },');
  });

  test('WorldRenderer.setWaterTier is the materials\' setWaterTier, nothing more: no remesh or relink (SP7a spec §7, D28; no GL context in Node: the source)', () => {
    const src = readFileSync(new URL('../../src/render/renderer.ts', import.meta.url), 'utf8');
    expect(src).toContain('  setWaterTier(tier: 0 | 1): void;');
    expect(src).toContain('    setWaterTier(tier) {\n      materials.setWaterTier(tier);\n    },');
  });

  test('XRAY_ORDER sorts after every water region and before the ghost, with nothing between them', () => {
    expect(XRAY_ORDER).toBe(AFTER_WATER_ORDER - 1);
    expect(XRAY_ORDER).toBeGreaterThan(1 << 19);
    expect(GHOST_ORDER - XRAY_ORDER).toBe(1);
  });
});
