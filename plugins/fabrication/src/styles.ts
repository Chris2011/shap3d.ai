/**
 * The panel's styles. A plugin package brings no CSS file the app would load, and the app's Tailwind only
 * knows its own classes – so the rules come as a <style> element while the plugin is on. Colours are the app's
 * design tokens (--s3d-…), so light and dark mode follow by themselves.
 */
const CSS = `
.s3d-fb { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.8125rem; color: var(--s3d-text); }
.s3d-fb-field { display: grid; grid-template-columns: 1fr 7rem; align-items: center; gap: 0.5rem; }
.s3d-fb-field span { color: var(--s3d-text-2); font-size: 0.75rem; }
.s3d-fb-save { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.s3d-fb-summary { margin: 0; font-weight: 600; }
.s3d-fb-hint { margin: 0; font-size: 0.75rem; color: var(--s3d-text-2); }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'fabrication';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
