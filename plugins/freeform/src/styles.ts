/**
 * The panel's styles. A plugin package brings no CSS file the app would load, and the app's Tailwind only
 * knows its own classes – so the rules come as a <style> element while the plugin is on. Colours are the app's
 * design tokens (--s3d-…), so light and dark mode follow by themselves.
 */
const CSS = `
.s3d-ff { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.8125rem; color: var(--s3d-text); }
.s3d-ff-heading { font-weight: 600; margin-top: 0.25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s3d-ff-row { display: flex; gap: 0.25rem; }
.s3d-ff-row .s3d-btn { flex: 1 1 0; }
.s3d-ff-row .s3d-btn.active { background: var(--s3d-navy-bg); border-color: var(--s3d-navy-bg); color: #fff; font-weight: 600; }
.s3d-ff-field { display: grid; grid-template-columns: 1fr 7rem; align-items: center; gap: 0.5rem; }
.s3d-ff-field span { color: var(--s3d-text-2); font-size: 0.75rem; }
.s3d-ff-hint { margin: 0; font-size: 0.75rem; color: var(--s3d-text-2); }
.s3d-ff-error { color: var(--s3d-danger, #e03131); }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'freeform';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
