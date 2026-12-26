import { createEngine } from './engine.js';

let engine; const early = []; // messages that arrive while the model is still being built
self.onmessage = async ({ data: m }) => {
  if (m.t !== 'init') { if (engine) engine.handle(m); else early.push(m); return; }
  try {
    const e = await createEngine(m.canvas, m.screen, (out) => self.postMessage(out));
    engine = e; early.splice(0).forEach(e.handle);
    await e.begin();
    if (import.meta.env.DEV) self.__samurai = e.debug;
  } catch (err) { self.postMessage({ t: 'failed', message: String(err?.stack ?? err) }); }
};
