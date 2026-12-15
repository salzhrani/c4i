import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addLandscapeElement,
  addRelationship,
  commitHistory,
  deleteRelationship,
  endHistoryTx,
  initHistory,
  moveElement,
  redoHistory,
  undoHistory,
  updateElement,
  updateRelationship,
  type HistoryState,
} from './model/history'
import { downloadModel, loadDraft, parseModel, saveDraft, slugify } from './model/persist'
import { diagramId, newId, type Element, type ElementType, type Model, type Pos } from './model/types'

const LANDSCAPE_ID = diagramId({ level: 'landscape' })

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
  const [hist, setHist] = useState<HistoryState>(() => initHistory(loadDraft()))
  const model = hist.model
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(false)
  const [connectFromId, setConnectFromId] = useState<string | null>(null)
  const [connectHint, setConnectHint] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: string; tx: string; dx: number; dy: number } | null>(null)

  const commit = (next: Model, tx: string | null = null) =>
    setHist((h) => commitHistory(h, next, tx))
  const endTx = () => setHist((h) => endHistoryTx(h))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) return
      if (e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      setHist((h) => (e.shiftKey ? redoHistory(h) : undoHistory(h)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const t = setTimeout(() => saveDraft(model), 300)
    return () => clearTimeout(t)
  }, [model])

  const landscape = useMemo(() => {
    const members = model.elements.filter((e) => e.parentId === null)
    const pos = new Map(members.map((el, i) => {
      const p = model.layout[LANDSCAPE_ID]?.[el.id]
      return [el.id, p ?? { x: 40 + (i % 3) * 260, y: 40 + Math.floor(i / 3) * 180 }]
    }))
    const memberIds = new Set(members.map((e) => e.id))
    const rels = model.relationships.filter((r) => memberIds.has(r.from) && memberIds.has(r.to))
    return { members, pos, rels }
  }, [model])

  const selected = model.elements.find((e) => e.id === selectedId) ?? null
  const selectedRel = model.relationships.find((r) => r.id === selectedId) ?? null
  const endpointLabel = (id: string) => {
    const el = model.elements.find((e) => e.id === id)
    return el ? `${el.type} · ${el.name}` : id
  }

  const stopConnecting = () => {
    setConnecting(false)
    setConnectFromId(null)
    setConnectHint(null)
  }

  const toggleConnecting = () => {
    if (connecting) return stopConnecting()
    setConnecting(true)
    setConnectFromId(null)
    setConnectHint('Connect: click the source element')
  }

  // Click-click creation: first click is `from`, second is `to`.
  const connectClick = (el: Element): boolean => {
    if (!connecting) return false
    setSelectedId(el.id)
    if (!connectFromId) {
      setConnectFromId(el.id)
      setConnectHint(`${el.type} · ${el.name} → click the target element`)
      return true
    }
    if (el.id === connectFromId) {
      setConnectHint('Self-relationships are not allowed - click a different target')
      return true
    }
    const rel = { id: newId(), from: connectFromId, to: el.id, description: 'Uses' }
    const next = addRelationship(model, rel)
    if (next === model) {
      setConnectHint('That directed relationship already exists - click another target')
      return true
    }
    commit(next)
    stopConnecting()
    setSelectedId(rel.id)
    return true
  }

  const onImport = async (file: File | undefined) => {
    if (!file) return
    const parsed = parseModel(await file.text())
    if (parsed.ok) {
      commit(parsed.model)
      setSelectedId(null)
      setError(null)
    } else {
      setError(`Import failed: ${parsed.error}`)
    }
  }

  const addElement = (type: Extract<ElementType, 'Person' | 'Software System'>) => {
    const el: Element = {
      id: newId(),
      type,
      name: type === 'Person' ? 'New Person' : 'New Software System',
      description: '',
      parentId: null,
    }
    commit(addLandscapeElement(model, el))
    setSelectedId(el.id)
  }

  const onNodePointerDown = (e: React.PointerEvent<HTMLButtonElement>, el: Element, p: Pos) => {
    if (connecting) return // click (not drag) picks connect endpoints
    setSelectedId(el.id)
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragRef.current = {
      id: el.id,
      tx: `drag:${el.id}:${newId()}`,
      dx: e.clientX - rect.left - p.x,
      dy: e.clientY - rect.top - p.y,
    }
  }

  const onNodePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!drag || !rect) return
    commit(
      moveElement(model, LANDSCAPE_ID, drag.id, {
        x: e.clientX - rect.left - drag.dx,
        y: e.clientY - rect.top - drag.dy,
      }),
      drag.tx,
    )
  }

  const endDrag = () => {
    dragRef.current = null
    endTx()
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
            {selectedRel ? (
              <>
                <p className="vc__sel-type">Relationship</p>
                <p className="vc__hint">
                  {endpointLabel(selectedRel.from)} → {endpointLabel(selectedRel.to)}
                </p>
                <label className="vc__field">
                  Description
                  <textarea
                    value={selectedRel.description}
                    rows={3}
                    onChange={(e) => commit(updateRelationship(model, selectedRel.id, { description: e.target.value }), `edit:${selectedRel.id}:description`)}
                    onBlur={endTx}
                  />
                </label>
                <button
                  type="button"
                  className="vc__delete-btn"
                  onClick={() => {
                    commit(deleteRelationship(model, selectedRel.id))
                    setSelectedId(null)
                  }}
                >
                  Delete relationship
                </button>
              </>
            ) : selected ? (
              <>
                <p className="vc__sel-type">
                  {selected.shape === 'datastore'
                    ? 'Container · Datastore'
                    : selected.shape === 'queue'
                      ? 'Container · Queue'
                      : selected.type}
                  {selected.technology ? ` · ${selected.technology}` : ''}
                </p>
                <label className="vc__field">
                  Name
                  <input
                    value={selected.name}
                    onChange={(e) => commit(updateElement(model, selected.id, { name: e.target.value }), `edit:${selected.id}:name`)}
                    onBlur={endTx}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur()
                    }}
                  />
                </label>
                <label className="vc__field">
                  Description
                  <textarea
                    value={selected.description}
                    rows={3}
                    onChange={(e) => commit(updateElement(model, selected.id, { description: e.target.value }), `edit:${selected.id}:description`)}
                    onBlur={endTx}
                  />
                </label>
                {selected.type === 'Software System' ? (
                  <label className="vc__field vc__field--inline">
                    <input type="checkbox" checked={!!selected.external} disabled readOnly />
                    External
                  </label>
                ) : null}
              </>
            ) : (
              <p className="vc__hint">Nothing selected. Import a model or pick an element in the tree.</p>
            )}
          </div>
        </aside>
        <main className="vc__preview">
          <div className="vc__preview-bar">
            <span>{connectHint ?? 'Preview · Landscape'}</span>
            <div className="vc__preview-actions">
              <button type="button" disabled={hist.past.length === 0} title="Undo (Ctrl/Cmd+Z)" onClick={() => setHist((h) => undoHistory(h))}>
                Undo
              </button>
              <button type="button" disabled={hist.future.length === 0} title="Redo (Shift+Ctrl/Cmd+Z)" onClick={() => setHist((h) => redoHistory(h))}>
                Redo
              </button>
              <button type="button" onClick={() => addElement('Person')}>Add Person</button>
              <button type="button" onClick={() => addElement('Software System')}>Add Software System</button>
              <button type="button" aria-pressed={connecting} onClick={toggleConnecting}>
                {connecting ? 'Cancel connect' : 'Connect'}
              </button>
            </div>
          </div>
          <div
            className="proto-canvas"
            ref={canvasRef}
            onClick={() => {
              if (connecting) stopConnecting()
              setSelectedId(null)
            }}
          >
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
                const isSelected = selectedId === r.id
                const selectRel = (e: React.MouseEvent) => {
                  e.stopPropagation()
                  setSelectedId(r.id)
                }
                return (
                  <g key={r.id}>
                    <line
                      x1={x1} y1={y1} x2={x2} y2={y2}
                      className="proto-edge-hit"
                      onClick={selectRel}
                    />
                    <line
                      x1={x1} y1={y1} x2={x2} y2={y2}
                      className={`proto-edge${isSelected ? ' proto-edge--selected' : ''}`}
                      markerEnd="url(#arrow)"
                    />
                    <text
                      x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6}
                      className={`proto-edge-label${isSelected ? ' proto-edge-label--selected' : ''}`}
                      onClick={selectRel}
                    >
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
                      connectFromId === el.id ? 'proto-node--connect-from' : '',
                    ].filter(Boolean).join(' ')}
                    style={{ left: p.x, top: p.y }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      onNodePointerDown(e, el, p)
                    }}
                    onPointerMove={onNodePointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!connectClick(el)) setSelectedId(el.id)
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
