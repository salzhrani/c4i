/**
 * PROTOTYPE Variant A — Workbench
 * Classic IDE chrome: menubar, left palette, canvas, right inspector.
 */
import { FakeCanvas } from './FakeCanvas'
import {
  BREADCRUMB,
  SAMPLE_ELEMENTS,
  SAMPLE_RELATIONSHIPS,
  type ProtoElement,
} from './sampleModel'

export const VARIANT_A_NAME = 'Workbench'

type Props = {
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export function VariantA({ selectedId, onSelect }: Props) {
  const selected: ProtoElement | undefined = SAMPLE_ELEMENTS.find(
    (e) => e.id === selectedId,
  )

  return (
    <div className="va">
      <header className="va__menubar">
        <div className="va__brand">c4i</div>
        <nav className="va__menu">
          <button type="button">File</button>
          <button type="button">Edit</button>
          <button type="button">View</button>
        </nav>
        <div className="va__file-actions">
          <button type="button" className="va__btn">
            Open…
          </button>
          <button type="button" className="va__btn va__btn--primary">
            Save JSON
          </button>
        </div>
      </header>
      <div className="va__crumb">
        {BREADCRUMB.map((c, i) => (
          <span key={c}>
            {i > 0 && <span className="va__crumb-sep">/</span>}
            <button type="button" className={i === BREADCRUMB.length - 1 ? 'is-current' : ''}>
              {c}
            </button>
          </span>
        ))}
      </div>
      <div className="va__body">
        <aside className="va__palette">
          <p className="va__aside-label">Add</p>
          <button type="button">Person</button>
          <button type="button">Software System</button>
          <button type="button">Relationship</button>
          <p className="va__aside-label">Hint</p>
          <p className="va__hint">Click a node to inspect. Palette is decorative in this prototype.</p>
        </aside>
        <main className="va__main">
          <FakeCanvas
            elements={SAMPLE_ELEMENTS}
            relationships={SAMPLE_RELATIONSHIPS}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        </main>
        <aside className="va__inspector">
          <p className="va__aside-label">Properties</p>
          {selected ? (
            <div className="va__props">
              <label>
                Type
                <input readOnly value={selected.type} />
              </label>
              <label>
                Name
                <input readOnly value={selected.name} />
              </label>
              <label>
                Description
                <textarea readOnly rows={4} value={selected.description} />
              </label>
              {selected.external != null && (
                <label className="va__check">
                  <input type="checkbox" checked={selected.external} readOnly />
                  External
                </label>
              )}
            </div>
          ) : (
            <p className="va__hint">Nothing selected.</p>
          )}
        </aside>
      </div>
    </div>
  )
}
