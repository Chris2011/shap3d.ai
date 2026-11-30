/**
 * The panel's styles. A plugin package brings no CSS file the app would load, and the app's Tailwind only
 * knows its own classes – so the rules come as a <style> element while the plugin is on. Colours are the app's
 * design tokens (--s3d-…), so light and dark mode follow by themselves.
 */
const CSS = `
.s3d-an { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.8125rem; color: var(--s3d-text); }
.s3d-an-modes { display: grid; grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr)); gap: 0.25rem; }
.s3d-an-on { outline: 2px solid var(--s3d-accent, #1c7ed6); }
.s3d-an-field { display: grid; grid-template-columns: 1fr 7rem; align-items: center; gap: 0.5rem; }
.s3d-an-field span { color: var(--s3d-text-2); font-size: 0.75rem; }
.s3d-an-hint { margin: 0; font-size: 0.75rem; color: var(--s3d-text-2); }
.s3d-an-legend { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.75rem; }
.s3d-an-legend i { display: inline-block; width: 0.75rem; height: 0.75rem; border-radius: 0.2rem; margin-inline-end: 0.4rem; vertical-align: -0.1rem; }
/* the same colours as ramp(): hue 240° to 0° */
.s3d-an-ramp { height: 0.75rem; border-radius: 0.25rem; background: linear-gradient(to right, hsl(240 75% 50%), hsl(180 75% 50%), hsl(120 75% 50%), hsl(60 75% 50%), hsl(0 75% 50%)); }
.s3d-an-scale { display: flex; justify-content: space-between; font-size: 0.75rem; color: var(--s3d-text-2); }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'analysis';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
