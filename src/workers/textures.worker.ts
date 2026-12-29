/** The painting worker's shell (SP8a spec §4.4): wires the pure handler to the worker's port. The page ends it after its one answer. */
import { handleTextures } from './textureHandler';

self.onmessage = (event: MessageEvent<unknown>) => {
  const r = handleTextures(event.data, () => performance.now());
  postMessage(r.msg, { transfer: r.transfer });
};

export {};
