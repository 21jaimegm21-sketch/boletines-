/* Solo cambia el color de la interfaz. Diciembre conserva la paleta original. */
(() => {
  'use strict';
  if (!window.CSS?.supports('color', 'color-mix(in srgb, red, blue)')) return;
  let madrid;
  try {
    madrid = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Madrid', month: 'numeric', hour: 'numeric',
      minute: 'numeric', second: 'numeric', hourCycle: 'h23'
    });
  } catch {
    return; // Conserva la paleta original si el navegador no admite la zona horaria.
  }

  const root = document.documentElement;
  const chromeColor = document.querySelector('meta[name="theme-color"]');
  const originalChromeColor = chromeColor?.content;
  let timer;
  function applyPalette() {
    window.clearTimeout(timer);
    const now = new Date();
    const local = Object.fromEntries(madrid.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
    const next = local.month === 12 ? '' : String(local.month);
    if (root.dataset.bpMonth !== (next || undefined)) {
      if (next) root.dataset.bpMonth = next;
      else delete root.dataset.bpMonth;
    }
    if (chromeColor) {
      const dark = next && getComputedStyle(root).getPropertyValue('--month-deep').trim();
      chromeColor.content = dark || originalChromeColor;
    }
    if (document.visibilityState === 'hidden') return;
    // Espera a medianoche peninsular. El límite permite revalidar tras cambios de hora.
    const untilMidnight = (86400 - local.hour * 3600 - local.minute * 60 - local.second) * 1000 - now.getMilliseconds();
    timer = window.setTimeout(applyPalette, Math.min(300000, untilMidnight));
  }
  applyPalette();
  window.addEventListener('pageshow', applyPalette);
  window.addEventListener('focus', applyPalette);
  document.addEventListener('visibilitychange', applyPalette);
})();
