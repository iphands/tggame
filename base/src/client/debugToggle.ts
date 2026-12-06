/**
 * The DEBUG switch: a small button beside the shelf chip that turns the page's error reporting on
 * or off for this device. On, every error the page traps is posted to the site's own `/__errors`,
 * where the server keeps it in its log — how a page far from a keyboard (a TV, say) gets debugged.
 * The switch is remembered by the page itself: the inline reporter in every index.html reads the
 * same key, and sends whatever was already trapped when the switch goes on. Null when this page is
 * not served under the shelf — the endpoint lives on the shelf's server.
 */
import { h } from './dom.js';

/** The key the inline reporter reads and writes; it must keep matching. */
const KEY = 'page-error-debug';

function isOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function debugToggle(): { el: HTMLButtonElement } | null {
  if (!/^\/play\/[^/]+\//.test(location.pathname)) return null;
  const el = h('button', { class: 'debug-toggle', type: 'button', 'aria-pressed': 'false' });
  const paint = (): void => {
    const on = isOn();
    el.textContent = on ? 'DEBUG: on' : 'DEBUG: off';
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', String(on));
  };
  el.addEventListener('click', () => {
    const next = !isOn();
    try {
      localStorage.setItem(KEY, next ? '1' : '0');
    } catch {
      /* private mode: this page only */
    }
    paint();
    // the reporter keeps the two in step, and sends what the page already trapped
    (window as unknown as { pageErrorDebug?: (on: boolean) => void }).pageErrorDebug?.(next);
  });
  paint();
  return { el };
}