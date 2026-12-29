/**
 * `src/core/params/migrate.ts` as a build with an older `SCHEMA_VERSION` has it, for `vi.doMock`: its number and only the
 * migrations up to it, so that a freshly imported reader refuses a newer record as that build does (SP7e spec §12.1).
 */
type MigrateModule = typeof import('../../src/core/params/migrate');

export function readerAt(version: number, today: MigrateModule): MigrateModule {
  const steps = today.MIGRATIONS.slice(0, version - 1);
  return { ...today, SCHEMA_VERSION: version, MIGRATIONS: steps, migrate: (doc, from, migrations = steps) => today.migrate(doc, from, migrations) } as MigrateModule;
}
