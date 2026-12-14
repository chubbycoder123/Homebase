import { SHORTCUT_LIST } from "./shortcuts";

export default function ShortcutsPanel({ onClose }: { onClose: () => void }) {
  return (
    <section className="theme-editor shortcuts-panel" aria-labelledby="shortcuts-title">
      <div className="section-header">
        <h2 id="shortcuts-title">Keyboard shortcuts</h2>
        <button type="button" className="secondary small" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="help">They work anywhere in the app, except while you're typing in a box.</p>
      <dl className="shortcut-list">
        {SHORTCUT_LIST.map(({ keys, does }) => (
          <div key={keys}>
            <dt>
              <kbd>{keys}</kbd>
            </dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
