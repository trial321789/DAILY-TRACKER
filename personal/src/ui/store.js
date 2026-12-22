/**
 * Tiny observable store.
 * ═══════════════════════════════════════════════════════════════════
 * No framework, no dependencies. State is a plain object; updates are
 * merged (or produced by a function) and subscribers are notified once
 * per change. Views subscribe and re-render.
 */

export function createStore(initialState = {}) {
  let state = { ...initialState };
  const listeners = new Set();

  function get() {
    return state;
  }

  function set(next) {
    const patch = typeof next === 'function' ? next(state) : next;
    if (!patch) return state;
    if (typeof patch === 'object' && Object.keys(patch).length === 0) return state;
    state = { ...state, ...patch };
    for (const listener of [...listeners]) listener(state);
    return state;
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  /** Derive a value without subscribing (for tests and event handlers). */
  function select(selector) {
    return selector(state);
  }

  return { get, set, subscribe, select };
}
