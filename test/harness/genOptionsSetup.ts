/**
 * Turns the SP8b1 option on in this thread under `SP8B1=1` (`genOptions.ts`): every project of `vitest.config.ts` runs it
 * before each test file. Worker threads do not, so each harness worker that makes a context imports it first.
 */
import type { GenOptions } from '../../src/gen/context';
import { SP8B1_AMBIENT } from './genOptions';

if (SP8B1_AMBIENT !== null) (globalThis as { wiGenOptions?: GenOptions }).wiGenOptions = SP8B1_AMBIENT;
