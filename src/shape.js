// The SHAPE extension of a connection, for the two things that want it: the
// panes a <glarea>'s children are painted on (gloverlay.js) and a
// `<popup dragPreview>`, which is on screen under the pointer and must not be
// what the pointer is over (nodes/window/droptarget.js).

const shapeQueries = new WeakMap();

/**
 * The SHAPE extension of an app's connection, asked once: resolves to it, or
 * to null where there is none — node-x11's in-process server, for one, and
 * every backend that is not X11. Asked by whatever needs it first rather
 * than at startup, so an app that needs neither never asks.
 */
export function askShape(app) {
  let pending = shapeQueries.get(app);
  if (!pending) {
    pending = new Promise((resolve) => {
      try {
        app.X.require('shape', (err, ext) =>
          resolve(err ? null : (ext ?? null)),
        );
      } catch {
        // a connection that cannot ask has none to give
        resolve(null);
      }
    });
    shapeQueries.set(app, pending);
  }
  return pending;
}
