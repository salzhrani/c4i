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
import { canDrill, deriveDiagram, hasDescendants } from './model/derive'
import { downloadModel, loadDraft, parseModel, saveDraft, slugify } from './model/persist'
import { newId, type Element, type ElementType, type Model, type Pos, type Scope } from './model/types'

const LANDSCAPE: Scope = { level: 'landscape' }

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

function TreeRows({ model, parentId, selectedId, onSelect, onOpenContext, depth = 0 }: {
  model: Model
  parentId: string | null
  selectedId: string | null
  onSelect: (id: string | null) => void
  onOpenContext: (el: Element) => void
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
            {parentId === null && el.type === 'Software System' && !el.external ? (
              <button type="button" className="vc__tree-item" onClick={() => onOpenContext(el)}>
                <span className="vc__tree-kind">Diagram</span>
                Context
              </button>
            ) : null}
            <TreeRows model={model} parentId={el.id} selectedId={selectedId} onSelect={onSelect} onOpenContext={onOpenContext} depth={depth + 1} />
          </li>
        ))}
    </ul>
  )
}

export function App() {
  const [hist, setHist] = useState<HistoryState>(() => initHistory(loadDraft()))
  const model = hist.model
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [nav, setNav] = useState<Scope[]>([LANDSCAPE])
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

  const scope = nav[nav.length - 1]
  const view = useMemo(() => deriveDiagram(model, scope), [model, scope])
  const isLandscape = scope.level === 'landscape'
  // A context scope can become invalid (system toggled External / removed via undo or import).
  useEffect(() => {
    if (scope.level === 'context' && !canDrill(model.elements.find((e) => e.id === scope.systemId))) {
      setNav([LANDSCAPE])
      setConnecting(false)
      setConnectFromId(null)
      setConnectHint(null)
    }
  }, [model, scope])

  const openContext = (el: Element) => {
    if (!canDrill(el)) return
    if (scope.level === 'context' && scope.systemId === el.id) return
    stopConnecting()
    setNav((n) => [...n, { level: 'context', systemId: el.id }])
    setSelectedId(el.id)
  }
  const truncateNav = (index: number) => {
    stopConnecting()
    setNav((n) => n.slice(0, index + 1))
  }
  const scopeLabel = (s: Scope): string =>
    s.level === 'landscape'
      ? 'Landscape'
      : model.elements.find((e) => e.id === (s.level === 'component' ? s.containerId : s.systemId))?.name ?? s.level

  const selected = model.elements.find((e) => e.id === selectedId) ?? null
  // Relationship shown in current view (id may be a lifted-pair key, not a stored id).
  const selectedViewRel = view.relationships.find((r) => r.id === selectedId) ?? null
  const selectedRelSource = selectedViewRel?.sourceIds.length === 1
    ? model.relationships.find((r) => r.id === selectedViewRel.sourceIds[0]) ?? null
    : null
  const selectedRel = selectedRelSource // editable iff single underlying stored rel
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
      setNav([LANDSCAPE])
      stopConnecting()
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
      moveElement(model, view.id, drag.id, {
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
                className={`vc__tree-item ${selectedId === null && isLandscape ? 'is-selected' : ''}`}
                aria-current={isLandscape ? 'true' : undefined}
                onClick={() => { setSelectedId(null); truncateNav(0) }}
              >
                <span className="vc__tree-kind">Diagram</span>
                Landscape
              </button>
              <TreeRows model={model} parentId={null} selectedId={selectedId} onSelect={setSelectedId} onOpenContext={openContext} />
            </li>
          </ul>
          {error ? (
            <p className="vc__error" role="alert">{error}</p>
          ) : null}
          <div className="vc__props-inline">
            <p className="vc__nav-title">Selection</p>
            {selectedViewRel ? (
              <>
                <p className="vc__sel-type">Relationship{selectedViewRel.projected ? ' · Projected' : ''}</p>
                <p className="vc__hint">
                  {endpointLabel(selectedViewRel.from)} → {endpointLabel(selectedViewRel.to)}
                </p>
                {selectedRel ? (
                  <>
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
                ) : (
                  <>
                    <label className="vc__field">
                      Description
                      <textarea value={selectedViewRel.description} rows={3} disabled readOnly />
                    </label>
                    <p className="vc__hint">Several underlying relationships project onto this edge - edit one at its source diagram.</p>
                  </>
                )}
              </>
            ) : selected ? (
              <>
                <p className="vc__sel-type">
                  {selected.shape === 'datastore'
                    ? 'Container · Datastore'
                    : selected.shape === 'queue'
                      ? 'Container · Queue'
                      : selected.type}
                  {selected.type === 'Software System' && selected.external ? ' · External' : ''}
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
                  <>
                    <label className="vc__field vc__field--inline">
                      <input
                        type="checkbox"
                        checked={!!selected.external}
                        disabled={!selected.external && hasDescendants(model, selected.id)}
                        onChange={(e) => commit(updateElement(model, selected.id, { external: e.target.checked }))}
                      />
                      External
                    </label>
                    {!selected.external && hasDescendants(model, selected.id) ? (
                      <p className="vc__hint">Cannot mark External while this system has Containers/Components.</p>
                    ) : null}
                    <button
                      type="button"
                      disabled={!canDrill(selected) || (scope.level === 'context' && scope.systemId === selected.id)}
                      onClick={() => openContext(selected)}
                    >
                      Open Context
                    </button>
                    {selected.external ? <p className="vc__hint">External systems cannot be opened.</p> : null}
                  </>
                ) : null}
              </>
            ) : (
              <p className="vc__hint">Nothing selected. Import a model or pick an element in the tree.</p>
            )}
          </div>
        </aside>
        <main className="vc__preview">
          <div className="vc__preview-bar">
            <nav aria-label="Breadcrumb">
              {nav.map((s, i) => (
                <span key={i}>
                  {i > 0 ? ' › ' : ''}
                  <button type="button" onClick={() => truncateNav(i)} aria-current={i === nav.length - 1 ? 'page' : undefined}>
                    {scopeLabel(s)}
                  </button>
                </span>
              ))}
              <span> - {view.title}</span>
            </nav>
            {connectHint ? <span>{connectHint}</span> : null}
            <div className="vc__preview-actions">
              <button type="button" disabled={hist.past.length === 0} title="Undo (Ctrl/Cmd+Z)" onClick={() => setHist((h) => undoHistory(h))}>
                Undo
              </button>
              <button type="button" disabled={hist.future.length === 0} title="Redo (Shift+Ctrl/Cmd+Z)" onClick={() => setHist((h) => redoHistory(h))}>
                Redo
              </button>
              <button type="button" disabled={!isLandscape} title={isLandscape ? undefined : 'Persons and Software Systems are added on the Landscape'} onClick={() => addElement('Person')}>Add Person</button>
              <button type="button" disabled={!isLandscape} title={isLandscape ? undefined : 'Persons and Software Systems are added on the Landscape'} onClick={() => addElement('Software System')}>Add Software System</button>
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
              {view.relationships.map((r) => {
                const a = model.elements.find((e) => e.id === r.from)!
                const b = model.elements.find((e) => e.id === r.to)!
                const pa = view.elements.find((v) => v.element.id === a.id)!
                const pb = view.elements.find((v) => v.element.id === b.id)!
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
            {view.elements.length === 0 ? (
              <div className="vc__empty">{isLandscape ? 'Empty Landscape - add elements' : `Empty ${view.title}`}</div>
            ) : (
              view.elements.map(({ element: el, x, y }) => {
                const p = { x, y }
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
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      if (!connecting) openContext(el)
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
