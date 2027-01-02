/**
 * Sub-project ids of master spec §10 (SP2 split into SP2a and SP2b on 2026-09-28; SP3 into SP3a, SP3b and SP3c on
 * 2026-10-02; SP3b into SP3b and a new SP3c on 2026-10-07, the old SP3c becoming SP3d; SP3d into SP3d (editable
 * density and surface rules, inspector and slice viewer) and a new SP3e (the draft presets) on 2026-10-09; SP4 was split
 * on 2026-10-20 into SP4a (the world in 3D, loaded once) and SP4b (streaming and life, later split); SP4b was split on
 * 2026-10-23 into SP4b (streaming) and SP4c (the map in the world and live editing); SP5 was split on 2026-10-27 into
 * SP5a (build and walk), SP5b (saved worlds) and SP5c (the selection tool)). SP6 was split on 2026-11-02 into SP6a (the
 * shape of the caves) and SP6b (cave biomes). SP7 was split on 2026-11-17 into SP7a (water in the generated world) and
 * SP7b (fluids that move when you edit). SP7b was split on 2026-11-28 into SP7b (the water is seen falling), SP7c (the
 * water moves when you touch it) and SP7d (the generated water fronts). SP7c was split on 2026-12-04 into SP7c (the water
 * moves when you touch it) and SP7e (lava and the tools meet the water). SP7d was split on 2026-12-15 into SP7d (simpler
 * water, lighter measurement) and SP7f (the generated water fronts). SP8a was split on 2026-12-28 into SP8a (textures) and
 * SP8d (block shapes). SP8b was split on 2026-12-30 into SP8b1 (ores, ice and surface lava lakes), SP8b2 (trees and
 * plants) and SP8b3 (decorated caves). SP8c was split on 2027-01-01 into SP8c1 (effects and ambience), SP8c2 (placed
 * sounds: waterfalls, lava, currents) and SP8c3 (music and sound packs).
 */
export type SubProjectId =
  | 'SP0' | 'SP1' | 'SP2a' | 'SP2b' | 'SP3a' | 'SP3b' | 'SP3c' | 'SP3d' | 'SP3e' | 'SP4a' | 'SP4b'
  | 'SP4c' | 'SP5a' | 'SP5b' | 'SP5c' | 'SP6a' | 'SP6b' | 'SP7a' | 'SP7b' | 'SP7c' | 'SP7d' | 'SP7e' | 'SP7f' | 'SP8a'
  | 'SP8b1' | 'SP8b2' | 'SP8b3' | 'SP8c1' | 'SP8c2' | 'SP8c3' | 'SP8d' | 'SP9' | 'SP10' | 'SP11' | 'SP12';

/** Every sub-project in master §10 order. */
export const SUB_PROJECTS: readonly SubProjectId[] = [
  'SP0', 'SP1', 'SP2a', 'SP2b', 'SP3a', 'SP3b', 'SP3c', 'SP3d', 'SP3e', 'SP4a', 'SP4b', 'SP4c',
  'SP5a', 'SP5b', 'SP5c', 'SP6a', 'SP6b', 'SP7a', 'SP7b', 'SP7c', 'SP7d', 'SP7e', 'SP7f', 'SP8a',
  'SP8b1', 'SP8b2', 'SP8b3', 'SP8c1', 'SP8c2', 'SP8c3', 'SP8d', 'SP9', 'SP10', 'SP11', 'SP12',
];

/**
 * The sub-project this build belongs to; hides profiles whose readyFrom comes later (SP2a spec §4.4).
 * It is the last SP of the longest prefix of SUB_PROJECTS whose members have all started (SP3a spec §9),
 * so an SP running alongside an earlier unstarted one (SP4a before SP3c, SP3d or SP3e) does not advance it.
 * SP6a (the shape of the caves) started on 2026-11-02 (SP6a spec §12). SP6b (cave biomes) started on 2026-11-12 (SP6b
 * spec §14.1). SP7a (water in the generated world) started on 2026-11-17 (SP7a spec §15.1). SP7b (the water is seen
 * falling) started on 2026-11-28 (SP7b spec §15.1). SP7c (the water moves when you touch it) started on 2026-12-05 (SP7c
 * spec §15.1). SP7d (simpler water, lighter measurement) started on 2026-12-15 (SP7d spec §13). SP7f (whole water fronts)
 * joined in its block 2 push (SP7f spec §14); SP7e (lava, and the tools meet the water) started on 2026-12-25 (SP7e spec
 * §15). SP8a (textures) started on 2026-12-29 (SP8a spec §13). SP8b1 (ores, ice and lava lakes) started on 2026-12-30 and
 * is the current SP (SP8b1 spec §9). SP8c1 (effects and ambience) started on 2027-01-02, its rows gating from there (SP8c1
 * spec §8.3), and does not advance it, as SP8b2 and SP8b3 have not started.
 */
export const CURRENT_SP: SubProjectId = 'SP8b1';

/**
 * Every metric id of master spec §6.4 (E1-E7 expanded; C7-C9 are SP6a's, its spec §10.1, §13 item 18; A5 SP7a's, its spec
 * §13.1; F4 SP7b's, its spec §13.1, D23; A6 SP8b1's, its spec §6).
 */
export type MetricId =
  | 'N1' | 'N2' | 'N3' | 'N4' | 'N5' | 'N6'
  | 'T1' | 'T1lowland' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'T8'
  | 'B1' | 'B2' | 'B3' | 'B4' | 'B5'
  | 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'C7' | 'C8' | 'C9'
  | 'A1' | 'A2' | 'A3' | 'A4' | 'A5' | 'A6'
  | 'S1' | 'S2' | 'S3'
  | 'O1' | 'O2'
  | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6'
  | 'X1' | 'X2'
  | 'DT1' | 'DT2'
  | 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7'
  | 'L1' | 'L2' | 'L3'
  | 'F1' | 'F2' | 'F3' | 'F4'
  | 'E1' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6' | 'E7'
  | 'U1' | 'U2' | 'U3' | 'U4'
  | 'Z1' | 'Z2' | 'Z3' | 'Z4'
  | 'P1'
  | 'G1' | 'G2'
  | 'M1'
  | 'AU1' | 'AU2' | 'AU3' | 'AU4';

/** Invalidation scope of a parameter (master §5.1). */
export type RegenScope = 'live' | 'remesh' | 'decorate' | 'terrain' | 'climate';

/** Generation and derived stages (master §2.5, SP1 spec §5). */
export type StageId = 'climate' | 'shape' | 'surfaceEst' | 'biome2d' | 'terrain' | 'decorate' | 'light' | 'mesh' | 'lod' | 'map';
