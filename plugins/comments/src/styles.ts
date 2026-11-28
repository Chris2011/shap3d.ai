/**
 * The panel's styles. A plugin package brings no CSS file the app would load, and the app's Tailwind only
 * knows its own classes – so the rules come as a <style> element while the plugin is on. Colours are the app's
 * design tokens (--s3d-…), so light and dark mode follow by themselves.
 */
const CSS = `
.s3d-cm { display: flex; flex-direction: column; gap: 0.5rem; font-size: 0.8125rem; color: var(--s3d-text); }
.s3d-cm-actions { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.s3d-cm-actions .s3d-btn { flex: 1 1 auto; }
.s3d-cm-hint { margin: 0; font-size: 0.75rem; color: var(--s3d-text-2); }
.s3d-cm-item { display: flex; flex-direction: column; gap: 0.3rem; padding: 0.4rem 0.5rem; border: 1px solid var(--s3d-line-2); border-radius: 6px; cursor: pointer; }
.s3d-cm-item.picked { border-color: #1d4ed8; box-shadow: 0 0 0 1px #1d4ed8; cursor: default; }
.s3d-cm-item.done .s3d-cm-text { text-decoration: line-through; color: var(--s3d-text-2); }
.s3d-cm-item header { display: flex; align-items: center; gap: 0.4rem; }
.s3d-cm-number { display: inline-flex; align-items: center; justify-content: center; min-width: 1.4rem; height: 1.4rem; border-radius: 999px; background: #e8590c; color: #fff; font-weight: 700; font-size: 0.7rem; }
.s3d-cm-item.done .s3d-cm-number { background: #868e96; }
.s3d-cm-date { font-size: 0.7rem; color: var(--s3d-text-2); }
.s3d-cm-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.s3d-cm-reply { margin: 0 0 0 0.8rem; padding-left: 0.5rem; border-left: 2px solid var(--s3d-line-2); white-space: pre-wrap; overflow-wrap: anywhere; }
`;

/** adds the styles; returns a function that removes them again */
export const injectStyles = () => {
  const style = document.createElement('style');
  style.dataset.plugin = 'comments';
  style.textContent = CSS;
  document.head.appendChild(style);
  return () => style.remove();
};
