// Types for shardLib.mjs (the test tsconfig has no allowJs; SP4b spec §1.1).
/**
 * A shard: its files; its files with the env its run sets (SP6b spec §13: a file in several shards whose envs
 * partition it); or the catch-all (null).
 */
export type Shard = string[] | { files: string[]; env: Record<string, string> } | null;
export type Shards = Record<string, Shard>;
/** The merge of a table's column slices (SP6b spec §13 Stage 2 item 1): its files and the env its run sets. */
export type Merge = { files: string[]; env: Record<string, string> };

export interface ShardTool {
  matrix(): string[];
  check(): void;
  run(name: string, report: string): never;
  merge(report: string): never;
}

export function shardArgs(shards: Shards, name: string): string[];

export function shardEnv(shards: Shards, name: string): Record<string, string>;

export function parseSelected(raw: string | undefined): 'all' | readonly string[];

export function selectedShards(shards: Shards, selected: 'all' | readonly string[], onDisk: readonly string[]): string[];

export function selectedArgs(shards: Shards, name: string, selected: 'all' | readonly string[]): string[];

export function coverageProblems(o: {
  project: string;
  shards: Shards;
  all: string[];
  onDisk: string[];
  listed: Record<string, string[]>;
}): string[];

export const SLICE_VAR: 'METRICS_SLICE';

export function sliceProblems(shards: Shards, merge: Merge | undefined): string[];

export function vitestArgs(project: string, files: string[], report: string): string[];

export function shardTool(o: { project: string; dir: string; suffix: string; shards: Shards; merge?: Merge }): ShardTool;

export function cli(url: string, tool: ShardTool, script: string): void;
