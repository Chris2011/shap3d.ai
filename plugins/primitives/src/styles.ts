/**
 * The panel's styles. A plugin package brings no CSS file the app would load, and the app's Tailwind only
 * knows its own classes – so the rules come as a <style> element while the plugin is on. Colours are the app's
 * design tokens (--s3d-…), so light and dark mode follow by themselves.
 */
const CSS = `
.s3d-pr { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.8125rem; color: var(--s3d-text); }
.s3d-pr-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.25rem; }
.s3d-pr-grid button { padding: 0.4rem 0.3rem; border: 1px solid var(--s3d-line-2); border-radius: 6px; background: transparent; color: inherit; font: inherit; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s3d-pr-grid button.active { background: var(--s3d-navy-bg); border-color: var(--s3d-navy-bg); color: #fff; font-weight: 600; }
.s3d-pr-field { display: grid; grid-template-columns: 1fr 7rem; align-items: center; gap: 0.5rem; }
.s3d-pr-field span { color: var(--s3d-text-2); font-size: 0.75rem; }
.s3d-pr-actions { display: flex; gap: 0.25rem; }
.s3d-pr-actions .s3d-btn { flex: 1 1 auto; }
.s3d-pr-hint { margin: 0; font-size: 0.75rem; color: var(--s3d-text-2); }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'primitives';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
