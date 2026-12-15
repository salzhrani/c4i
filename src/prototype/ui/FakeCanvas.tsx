import type { ProtoElement, ProtoRelationship, ProtoShape } from './sampleModel'

/**
 * Official C4 person glyph (c4model.com): outline circle head + arch torso,
 * clear gap between them, head ~40% of torso width.
 */
function PersonGlyph() {
  return (
    <svg
      className="proto-person-glyph"
      viewBox="0 0 80 72"
      width="56"
      height="50"
      aria-hidden
    >
      <circle cx="40" cy="18" r="14" fill="none" />
      <path
        d="M12 68 V52 C12 38 24 32 40 32 C56 32 68 38 68 52 V68 Z"
        fill="none"
      />
    </svg>
  )
}

function shapeClass(shape: ProtoShape | undefined): string {
  if (shape === 'datastore') return 'proto-node--datastore'
  if (shape === 'queue') return 'proto-node--queue'
  return ''
}

function typeLabel(el: ProtoElement): string {
  if (el.shape === 'datastore') return 'Container · Datastore'
  if (el.shape === 'queue') return 'Container · Queue'
  return el.type
}

type Props = {
  elements: ProtoElement[]
  relationships: ProtoRelationship[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  dimmed?: boolean
}

export function FakeCanvas({
  elements,
  relationships,
  selectedId,
  onSelect,
  dimmed,
}: Props) {
  const byId = Object.fromEntries(elements.map((e) => [e.id, e]))

  return (
    <div
      className={`proto-canvas ${dimmed ? 'proto-canvas--dimmed' : ''}`}
      onClick={() => onSelect(null)}
    >
      <svg className="proto-canvas__edges" aria-hidden>
        {relationships.map((r) => {
          const a = byId[r.from]
          const b = byId[r.to]
          if (!a || !b) return null
          const x1 = a.x + 90
          const y1 = a.y + (a.type === 'Person' ? 70 : 48)
          const x2 = b.x + 90
          const y2 = b.y + (b.type === 'Person' ? 70 : 48)
          const mx = (x1 + x2) / 2
          const my = (y1 + y2) / 2
          return (
            <g key={r.id}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                className="proto-edge"
                markerEnd="url(#arrow)"
              />
              <text x={mx} y={my - 6} className="proto-edge-label">
                {r.description}
              </text>
            </g>
          )
        })}
        <defs>
          <marker
            id="arrow"
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L6,3 L0,6 Z" className="proto-edge-arrow" />
          </marker>
        </defs>
      </svg>
      {elements.map((el) => {
        const shape = el.shape ?? 'box'
        return (
          <button
            key={el.id}
            type="button"
            className={[
              'proto-node',
              `proto-node--${el.type.replace(/\s+/g, '-').toLowerCase()}`,
              shapeClass(shape),
              el.external ? 'proto-node--external' : '',
              selectedId === el.id ? 'proto-node--selected' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            style={{ left: el.x, top: el.y }}
            onClick={(e) => {
              e.stopPropagation()
              onSelect(el.id)
            }}
          >
            {el.type === 'Person' ? <PersonGlyph /> : null}
            {shape === 'datastore' ? <span className="proto-cyl-cap" aria-hidden /> : null}
            <span className="proto-node__inner">
              <span className="proto-node__type">
                {typeLabel(el)}
                {el.external ? ' · External' : ''}
              </span>
              <span className="proto-node__name">{el.name}</span>
              {el.technology ? (
                <span className="proto-node__tech">[{el.technology}]</span>
              ) : null}
              <span className="proto-node__desc">{el.description}</span>
            </span>
            {shape === 'datastore' ? (
              <span className="proto-cyl-base" aria-hidden />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
