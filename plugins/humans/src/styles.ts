/**
 * The panel's styles. A plugin package brings no CSS file the app would load, and the app's Tailwind only
 * knows its own classes – so the rules come as a <style> element while the plugin is on. Colours are the app's
 * design tokens (--s3d-…), so light and dark mode follow by themselves.
 */
const CSS = `
.s3d-hm { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.8125rem; color: var(--s3d-text); }
.s3d-hm-heading { font-weight: 600; margin-top: 0.25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s3d-hm-field { display: grid; grid-template-columns: 6.5rem 1fr 4.5rem; align-items: center; gap: 0.5rem; }
.s3d-hm-field span { color: var(--s3d-text-2); font-size: 0.75rem; }
.s3d-hm-field input { width: 100%; accent-color: var(--s3d-accent, #1c7ed6); }
.s3d-hm-field output { font-size: 0.75rem; text-align: end; font-variant-numeric: tabular-nums; }
.s3d-hm-hint { margin: 0; font-size: 0.75rem; color: var(--s3d-text-2); }
.s3d-hm-error { color: var(--s3d-danger, #e03131); }
.s3d-hm-buttons { display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem; }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'humans';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
