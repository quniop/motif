// Hold the lease through runtime shutdown and temporary file cleanup.
// One request can wait without resubmitting or buffering a second job in memory.
export function createRenderSlot(waitMs = 15000) {
  let active = false;
  let waiting;
  function grant() {
    active = true;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active = false;
      waiting?.(true);
    };
  }
  return function acquire(response) {
    if (response.destroyed) return null;
    if (!active) return grant();
    if (waiting) return null;
    return new Promise(resolve => {
      const cancel = () => finish(false);
      const timer = setTimeout(cancel, waitMs);
      function finish(ready) {
        clearTimeout(timer);
        response.off("close", cancel);
        waiting = undefined;
        resolve(ready && !response.destroyed ? grant() : null);
      }
      waiting = finish;
      response.once("close", cancel);
    });
  };
}
