/** The sounds' worker's shell (SP8c1 spec §4.4): wires the pure handler to the worker's port. It lives on, asleep between two requests. */
import { handleSounds } from './soundHandler';

self.onmessage = (event: MessageEvent<unknown>) => {
  const r = handleSounds(event.data, () => performance.now());
  postMessage(r.msg, { transfer: r.transfer });
};

export {};
