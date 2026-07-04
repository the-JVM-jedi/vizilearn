// ============================================================
// DIAGRAMS — renders Mermaid markup into a container.
// Themed to match the 3B1B dark aesthetic. Orthogonal: takes a
// code string + element, knows nothing about lessons.
// (DOM glue — verified in-browser, not unit-counted.)
// ============================================================

import mermaid from 'mermaid';
import { CONFIG } from './config.js';

let initialised = false;

function ensureInit() {
  if (initialised) return;
  mermaid.initialize({
    startOnLoad: false,
    theme: 'dark',
    themeVariables: {
      background: CONFIG.colors.bgPrimary,
      primaryColor: CONFIG.colors.bgSurface,
      primaryTextColor: CONFIG.colors.textPrimary,
      primaryBorderColor: CONFIG.colors.accentGold,
      lineColor: CONFIG.colors.accentBlue,
      fontFamily: 'Inter, sans-serif',
    },
  });
  initialised = true;
}

/**
 * Render Mermaid `code` into `container`. Returns a promise.
 * Falls back to a readable error box if the markup is invalid.
 */
export async function renderDiagram(code, container, id = 'diagram') {
  ensureInit();
  try {
    const { svg } = await mermaid.render(`mermaid-${id}-${Date.now()}`, code);
    container.innerHTML = svg;
  } catch (err) {
    container.innerHTML = `<pre class="diagram-error">Diagram could not render.\n${
      err && err.message ? err.message : ''
    }</pre>`;
  }
  return container;
}

export default renderDiagram;
