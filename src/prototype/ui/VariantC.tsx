/**
 * PROTOTYPE Variant C — Navigator
 * Hierarchy tree owns selection; canvas is a secondary preview; props under tree.
 * Preview defaults to Containers so Datastore + Queue shapes are visible.
 */
import { FakeCanvas } from './FakeCanvas'
import {
  CONTAINER_ELEMENTS,
  CONTAINER_RELATIONSHIPS,
  type ProtoElement,
} from './sampleModel'

export const VARIANT_C_NAME = 'Navigator'

const TREE = [
  {
    id: 'landscape',
    label: 'Landscape',
    kind: 'diagram' as const,
    children: [
      { id: 'p1', label: 'Personal Banking Customer', kind: 'Person' as const },
      {
        id: 's1',
        label: 'Internet Banking System',
        kind: 'Software System' as const,
        children: [
          { id: 'ctx', label: 'Context diagram', kind: 'diagram' as const },
          {
            id: 'containers',
            label: 'Containers diagram',
            kind: 'diagram' as const,
            children: [
              { id: 'web', label: 'Web Application', kind: 'Container' as const },
              { id: 'api', label: 'API Application', kind: 'Container' as const },
              {
                id: 'db',
                label: 'Database (Datastore)',
                kind: 'Container' as const,
              },
              {
                id: 'mq',
                label: 'Message Queue',
                kind: 'Container' as const,
              },
            ],
          },
        ],
      },
      {
        id: 's2',
        label: 'Email System (External)',
        kind: 'Software System' as const,
      },
      {
        id: 's3',
        label: 'Mainframe Banking System (External)',
        kind: 'Software System' as const,
      },
    ],
  },
]

type Props = {
  selectedId: string | null
  onSelect: (id: string | null) => void
}

export function VariantC({ selectedId, onSelect }: Props) {
  const selected: ProtoElement | undefined = CONTAINER_ELEMENTS.find(
    (e) => e.id === selectedId,
  )
  const focusId =
    selectedId && CONTAINER_ELEMENTS.some((e) => e.id === selectedId)
      ? selectedId
      : 'db'

  return (
    <div className="vc">
      <header className="vc__top">
        <div className="vc__brand">c4i</div>
        <p className="vc__path">Model / internet-banking.c4i.json</p>
        <div className="vc__actions">
          <button type="button">Import</button>
          <button type="button" className="vc__primary">
            Export
          </button>
        </div>
      </header>
      <div className="vc__split">
        <aside className="vc__nav">
          <p className="vc__nav-title">Model</p>
          <Tree
            nodes={TREE}
            selectedId={selectedId ?? 'containers'}
            onSelect={onSelect}
          />
          <div className="vc__props-inline">
            <p className="vc__nav-title">Selection</p>
            {selected ? (
              <>
                <p className="vc__sel-type">
                  {selected.shape === 'datastore'
                    ? 'Container · Datastore'
                    : selected.shape === 'queue'
                      ? 'Container · Queue'
                      : selected.type}
                  {selected.technology ? ` · ${selected.technology}` : ''}
                </p>
                <p className="vc__sel-name">{selected.name}</p>
                <p className="vc__sel-desc">{selected.description}</p>
              </>
            ) : (
              <p className="vc__hint">
                Pick Database or Message Queue to judge Datastore / Queue shapes.
              </p>
            )}
          </div>
        </aside>
        <main className="vc__preview">
          <div className="vc__preview-bar">
            <span>Preview · Containers of Internet Banking System</span>
            <button type="button">Open in canvas focus</button>
          </div>
          <FakeCanvas
            elements={CONTAINER_ELEMENTS}
            relationships={CONTAINER_RELATIONSHIPS}
            selectedId={focusId}
            onSelect={onSelect}
          />
        </main>
      </div>
    </div>
  )
}

type TreeNode = {
  id: string
  label: string
  kind: string
  children?: TreeNode[]
}

function Tree({
  nodes,
  selectedId,
  onSelect,
  depth = 0,
}: {
  nodes: TreeNode[]
  selectedId: string
  onSelect: (id: string | null) => void
  depth?: number
}) {
  return (
    <ul className="vc__tree" style={{ paddingLeft: depth ? 12 : 0 }}>
      {nodes.map((n) => (
        <li key={n.id}>
          <button
            type="button"
            className={`vc__tree-item ${selectedId === n.id ? 'is-selected' : ''}`}
            onClick={() =>
              onSelect(
                CONTAINER_ELEMENTS.some((e) => e.id === n.id) ? n.id : null,
              )
            }
          >
            <span className="vc__tree-kind">{n.kind}</span>
            {n.label}
          </button>
          {n.children ? (
            <Tree
              nodes={n.children}
              selectedId={selectedId}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ) : null}
        </li>
      ))}
    </ul>
  )
}
