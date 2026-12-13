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
.s3d-hm-buttons { display: grid; grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); gap: 0.25rem; }
.s3d-hm-row { display: flex; gap: 0.5rem; align-items: center; }
.s3d-hm-row select { flex: 1; min-width: 0; }
.s3d-hm-check { display: flex; gap: 0.25rem; align-items: center; font-size: 0.75rem; color: var(--s3d-text-2); white-space: nowrap; }
.s3d-hm-group summary { cursor: pointer; padding: 0.25rem 0; font-size: 0.75rem; font-weight: 600; color: var(--s3d-text); }
.s3d-hm-group[open] { padding-bottom: 0.25rem; border-bottom: 1px solid var(--s3d-border, #dee2e6); }
.s3d-hm-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem; }
.s3d-hm-switch .on { background: var(--s3d-accent, #1c7ed6); color: #fff; }
.s3d-hm-kind { max-width: 8rem; }
.s3d-hm-assets { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
.s3d-hm-asset { display: grid; grid-template-columns: 2.5rem 1fr auto; gap: 0.5rem; align-items: center; }
.s3d-hm-asset img { width: 2.5rem; height: 2.5rem; object-fit: cover; border-radius: 0.25rem; background: var(--s3d-surface-2, #f1f3f5); }
.s3d-hm-asset-title { font-size: 0.75rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s3d-hm-asset-actions { display: flex; gap: 0.25rem; align-items: center; }
.s3d-hm-wide { grid-template-columns: 6.5rem 1fr; }
.s3d-hm-worn { display: grid; grid-template-columns: 1fr auto; gap: 0.5rem; align-items: center; }
.s3d-hm-dot { color: var(--s3d-accent, #1c7ed6); font-size: 0.6rem; margin-inline-start: 0.25rem; }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'humans';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
