/** Small shared HTML pieces used by several screens. */

export function bar(value) {
  const width = Math.max(0, Math.min(100, Number(value) || 0));
  return `<div class="pbar"><div class="pfill" style="width:${width}%"></div></div>`;
}
