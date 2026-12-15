import { useEffect, useMemo, useRef, useState } from 'react'
import { downloadModel, loadDraft, parseModel, saveDraft, slugify } from './model/persist'
import { diagramId, type Element, type Model } from './model/types'

function PersonGlyph() {
  return (
    <svg className="proto-person-glyph" viewBox="0 0 80 72" width="56" height="50" aria-hidden>
      <circle cx="40" cy="18" r="14" fill="none" />
      <path d="M12 68 V52 C12 38 24 32 40 32 C56 32 68 38 68 52 V68 Z" fill="none" />
    </svg>
  )
}

const widthOf = (el: Element) =>
  el.shape === 'datastore' ? 168 : el.shape === 'queue' ? 200 : 180

function TreeRows({ model, parentId, selectedId, onSelect, depth = 0 }: {
  model: Model
  parentId: string | null
  selectedId: string | null
  onSelect: (id: string | null) => void
  depth?: number
}) {
  return (
    <ul className="vc__tree" style={{ paddingLeft: depth ? 12 : 0 }}>
      {model.elements
        .filter((e) => e.parentId === parentId)
        .map((el) => (
          <li key={el.id}>
            <button
              type="button"
              className={`vc__tree-item ${selectedId === el.id ? 'is-selected' : ''}`}
              onClick={() => onSelect(el.id)}
            >
              <span className="vc__tree-kind">{el.type}{el.external ? ' · External' : ''}</span>
              {el.name}
            </button>
            <TreeRows model={model} parentId={el.id} selectedId={selectedId} onSelect={onSelect} depth={depth + 1} />
          </li>
        ))}
    </ul>
  )
}

export function App() {
  const [model, setModel] = useState<Model>(loadDraft)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const t = setTimeout(() => saveDraft(model), 300)
    return () => clearTimeout(t)
  }, [model])

  const landscape = useMemo(() => {
    const members = model.elements.filter((e) => e.parentId === null)
    const pos = new Map(members.map((el, i) => {
      const p = model.layout[diagramId({ level: 'landscape' })]?.[el.id]
      return [el.id, p ?? { x: 40 + (i % 3) * 260, y: 40 + Math.floor(i / 3) * 180 }]
    }))
    const memberIds = new Set(members.map((e) => e.id))
    const rels = model.relationships.filter((r) => memberIds.has(r.from) && memberIds.has(r.to))
    return { members, pos, rels }
  }, [model])

  const selected = model.elements.find((e) => e.id === selectedId) ?? null

  const onImport = async (file: File | undefined) => {
    if (!file) return
    const parsed = parseModel(await file.text())
    if (parsed.ok) {
      setModel(parsed.model)
      setSelectedId(null)
      setError(null)
    } else {
      setError(`Import failed: ${parsed.error}`)
    }
  }

  return (
    <div className="vc">
      <header className="vc__top">
        <div className="vc__brand">c4i</div>
        <p className="vc__path">Model / {model.name} ({slugify(model.name)}.c4i.json)</p>
        <div className="vc__actions">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            aria-label="Import model JSON"
            onChange={(e) => {
              void onImport(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()}>Import</button>
          <button type="button" className="vc__primary" onClick={() => downloadModel(model)}>
            Download
          </button>
        </div>
      </header>
      <div className="vc__split">
        <aside className="vc__nav">
          <p className="vc__nav-title">Model</p>
          <ul className="vc__tree">
            <li>
              <button
                type="button"
                className={`vc__tree-item ${selectedId === null ? 'is-selected' : ''}`}
                onClick={() => setSelectedId(null)}
              >
                <span className="vc__tree-kind">Diagram</span>
                Landscape
              </button>
              <TreeRows model={model} parentId={null} selectedId={selectedId} onSelect={setSelectedId} />
            </li>
          </ul>
          {error ? (
            <p className="vc__error" role="alert">{error}</p>
          ) : null}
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
              <p className="vc__hint">Nothing selected. Import a model or pick an element in the tree.</p>
            )}
          </div>
        </aside>
        <main className="vc__preview">
          <div className="vc__preview-bar">
            <span>Preview · Landscape</span>
          </div>
          <div className="proto-canvas" onClick={() => setSelectedId(null)}>
            <svg className="proto-canvas__edges" aria-hidden>
              {landscape.rels.map((r) => {
                const a = model.elements.find((e) => e.id === r.from)!
                const b = model.elements.find((e) => e.id === r.to)!
                const pa = landscape.pos.get(a.id)!
                const pb = landscape.pos.get(b.id)!
                const x1 = pa.x + widthOf(a) / 2
                const y1 = pa.y + (a.type === 'Person' ? 70 : 48)
                const x2 = pb.x + widthOf(b) / 2
                const y2 = pb.y + (b.type === 'Person' ? 70 : 48)
                return (
                  <g key={r.id}>
                    <line x1={x1} y1={y1} x2={x2} y2={y2} className="proto-edge" markerEnd="url(#arrow)" />
                    <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} className="proto-edge-label">
                      {r.description}
                    </text>
                  </g>
                )
              })}
              <defs>
                <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                  <path d="M0,0 L6,3 L0,6 Z" className="proto-edge-arrow" />
                </marker>
              </defs>
            </svg>
            {landscape.members.length === 0 ? (
              <div className="vc__empty">Empty Landscape - add elements</div>
            ) : (
              landscape.members.map((el) => {
                const p = landscape.pos.get(el.id)!
                const shape = el.shape ?? 'box'
                return (
                  <button
                    key={el.id}
                    type="button"
                    className={[
                      'proto-node',
                      `proto-node--${el.type.replace(/\s+/g, '-').toLowerCase()}`,
                      shape === 'datastore' ? 'proto-node--datastore' : shape === 'queue' ? 'proto-node--queue' : '',
                      el.external ? 'proto-node--external' : '',
                      selectedId === el.id ? 'proto-node--selected' : '',
                    ].filter(Boolean).join(' ')}
                    style={{ left: p.x, top: p.y }}
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedId(el.id)
                    }}
                  >
                    {el.type === 'Person' ? <PersonGlyph /> : null}
                    {shape === 'datastore' ? <span className="proto-cyl-cap" aria-hidden /> : null}
                    <span className="proto-node__inner">
                      <span className="proto-node__type">
                        {el.type}
                        {el.external ? ' · External' : ''}
                      </span>
                      <span className="proto-node__name">{el.name}</span>
                      {el.technology ? <span className="proto-node__tech">[{el.technology}]</span> : null}
                      <span className="proto-node__desc">{el.description}</span>
                    </span>
                    {shape === 'datastore' ? <span className="proto-cyl-base" aria-hidden /> : null}
                  </button>
                )
              })
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
