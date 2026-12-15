/**
 * PROTOTYPE Variant B — Canvas stage
 * Full-bleed canvas; floating toolbar + crumb; properties as bottom sheet.
 */
import { FakeCanvas } from './FakeCanvas'
import {
  BREADCRUMB,
  SAMPLE_ELEMENTS,
  SAMPLE_RELATIONSHIPS,
  type ProtoElement,
} from './sampleModel'

export const VARIANT_B_NAME = 'Canvas stage'

type Props = {
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export function VariantB({ selectedId, onSelect }: Props) {
  const selected: ProtoElement | undefined = SAMPLE_ELEMENTS.find(
    (e) => e.id === selectedId,
  )

  return (
    <div className="vb">
      <FakeCanvas
        elements={SAMPLE_ELEMENTS}
        relationships={SAMPLE_RELATIONSHIPS}
        selectedId={selectedId}
        onSelect={onSelect}
        dimmed={Boolean(selected)}
      />

      <div className="vb__crumb">
        {BREADCRUMB.map((c, i) => (
          <span key={c} className="vb__crumb-item">
            {i > 0 && <span>/</span>}
            {c}
          </span>
        ))}
      </div>

      <div className="vb__toolbar">
        <span className="vb__brand">c4i</span>
        <span className="vb__divider" />
        <button type="button">+ Person</button>
        <button type="button">+ System</button>
        <button type="button">↔ Link</button>
        <span className="vb__divider" />
        <button type="button">Open</button>
        <button type="button" className="vb__primary">
          Save
        </button>
      </div>

      <div className={`vb__sheet ${selected ? 'is-open' : ''}`}>
        {selected ? (
          <>
            <div className="vb__sheet-head">
              <div>
                <p className="vb__sheet-type">{selected.type}</p>
                <h2>{selected.name}</h2>
              </div>
              <button type="button" onClick={() => onSelect(null)}>
                Close
              </button>
            </div>
            <p className="vb__sheet-desc">{selected.description}</p>
            <div className="vb__sheet-meta">
              {selected.external ? <span className="vb__tag">External</span> : null}
              <span className="vb__tag">id: {selected.id}</span>
            </div>
          </>
        ) : (
          <p className="vb__sheet-empty">Select an element to edit properties.</p>
        )}
      </div>
    </div>
  )
}
