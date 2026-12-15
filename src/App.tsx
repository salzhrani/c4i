import { useEffect, useMemo, useRef, useState } from 'react'
import {
  addLandscapeElement,
  addRelationship,
  addScopedElement,
  commitHistory,
  deleteElementCascade,
  deleteRelationship,
  endHistoryTx,
  initHistory,
  moveElement,
  redoHistory,
  removeLayoutPosition,
  subtreeIds,
  truncateNavForDeletion,
  truncateNavForInvalid,
  undoHistory,
  updateElement,
  updateRelationship,
  type HistoryState,
} from './model/history'
import { exampleModel } from './model/example'
import { canDrill, canOpenComponentDiagram, componentStack, containerStack, contextStack, deriveDiagram } from './model/derive'
import { downloadMermaid } from './model/mermaid'
import { downloadModel, loadDraft, parseModel, saveDraft, slugify } from './model/persist'
import { externalColorFor, newId, type ContainerShape, type Element, type ElementType, type Model, type Pos, type Scope } from './model/types'

const LANDSCAPE: Scope = { level: 'landscape' }

// A scope survives in `mdl` if its system/container still exists and may be drilled into.
const scopeValidIn = (mdl: Model, s: Scope): boolean =>
  s.level === 'landscape' ||
  (s.level === 'component'
    ? canOpenComponentDiagram(mdl, mdl.elements.find((e) => e.id === s.containerId))
    : canDrill(mdl.elements.find((e) => e.id === s.systemId)))

function PersonGlyph() {
  return (
    <svg className="person-glyph" viewBox="0 0 80 72" width="56" height="50" aria-hidden>
      <circle cx="40" cy="16" r="13" fill="none" />
      <path d="M12 68 V54 C12 42 24 36 40 36 C56 36 68 42 68 54 V68 Z" fill="none" />
    </svg>
  )
}

const widthOf = (el: Element) =>
  el.type === 'Container' && el.shape === 'datastore' ? 168 : el.type === 'Container' && el.shape === 'queue' ? 200 : 180

// Approximate rendered height, for trimming a relationship to the element boundary.
// A box Container grows on the Container diagram by listing its Components inside.
const heightOf = (el: Element, model?: Model) => {
  if (el.type === 'Person') return 140
  if (el.type === 'Container' && el.shape === 'datastore') return 132
  if (el.type === 'Container' && el.shape === 'queue') return 116
  const n =
    model && el.type === 'Container' && (el.shape ?? 'box') === 'box'
      ? model.elements.filter((e) => e.parentId === el.id && e.type === 'Component').length
      : 0
  return 96 + (n ? 10 + Math.ceil(n / 2) * 22 : 0)
}

function TreeRows({ model, parentId, selectedId, onSelect, onOpenContext, onOpenContainers, onOpenComponents, depth = 0 }: {
  model: Model
  parentId: string | null
  selectedId: string | null
  onSelect: (id: string | null) => void
  onOpenContext: (el: Element) => void
  onOpenContainers: (el: Element) => void
  onOpenComponents: (el: Element) => void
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
              <>
                <button type="button" className="vc__tree-item" onClick={() => onOpenContext(el)}>
                  <span className="vc__tree-kind">Diagram</span>
                  Context
                </button>
                <button type="button" className="vc__tree-item" onClick={() => onOpenContainers(el)}>
                  <span className="vc__tree-kind">Diagram</span>
                  Containers
                </button>
              </>
            ) : null}
            {el.type === 'Container' && canOpenComponentDiagram(model, el) ? (
              <button type="button" className="vc__tree-item" onClick={() => onOpenComponents(el)}>
                <span className="vc__tree-kind">Diagram</span>
                Components
              </button>
            ) : null}
            <TreeRows model={model} parentId={el.id} selectedId={selectedId} onSelect={onSelect} onOpenContext={onOpenContext} onOpenContainers={onOpenContainers} onOpenComponents={onOpenComponents} depth={depth + 1} />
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
  const surfaceRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: string; tx: string; dx: number; dy: number } | null>(null)
  const modelRef = useRef(model)
  modelRef.current = model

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

  // Flush the draft synchronously on unload/hide so the last edit is not lost to the debounce.
  useEffect(() => {
    const flush = () => saveDraft(modelRef.current)
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  const scope = nav[nav.length - 1]
  const view = useMemo(() => deriveDiagram(model, scope), [model, scope])

  // Boundaries (as in the C4 reference views): a Container diagram gets the system
  // boundary around its containers; a Component diagram gets two nested boundaries -
  // the system around everything of that system shown (components + sibling
  // containers), and the container around its components.
  const boundaries = (() => {
    const box = (els: typeof view.elements, pad: number, owner: Element) => {
      // Clamp to the visible surface so borders near the origin/far edge are
      // never cropped away by the surface's overflow:hidden.
      const vw = surfaceRef.current?.clientWidth ?? Infinity
      const vh = surfaceRef.current?.clientHeight ?? Infinity
      const left = Math.max(0, Math.min(...els.map((v) => v.x)) - pad)
      const top = Math.max(0, Math.min(...els.map((v) => v.y)) - pad)
      const right = Math.min(vw, Math.max(...els.map((v) => v.x + widthOf(v.element))) + pad)
      const bottom = Math.min(vh, Math.max(...els.map((v) => v.y + heightOf(v.element, model))) + pad)
      return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top), owner }
    }
    const prim = view.elements.filter((v) => v.primary)
    if (!prim.length) return []
    if (scope.level === 'container') {
      const owner = model.elements.find((e) => e.id === scope.systemId)
      return owner ? [box(prim, 26, owner)] : []
    }
    if (scope.level === 'component') {
      const container = model.elements.find((e) => e.id === scope.containerId)
      const system = container?.parentId ? model.elements.find((e) => e.id === container.parentId) : undefined
      if (!container || !system) return []
      const siblings = view.elements.filter(
        (v) => !v.primary && v.element.type === 'Container' && v.element.parentId === system.id,
      )
      return [box([...prim, ...siblings], 58, system), box(prim, 26, container)]
    }
    return []
  })()

  // Candidates for pinning onto Container/Component diagrams: Persons and Software
  // Systems not already shown (the boundary owners excluded - they are the boundary).
  const includeCandidates = (() => {
    if (scope.level !== 'container' && scope.level !== 'component') return []
    const shown = new Set(view.elements.map((v) => v.element.id))
    const ownerIds = new Set<string>()
    if (scope.level === 'container') ownerIds.add(scope.systemId)
    else {
      ownerIds.add(scope.containerId)
      const parentId = model.elements.find((e) => e.id === scope.containerId)?.parentId
      if (parentId) ownerIds.add(parentId)
    }
    return model.elements.filter(
      (e) => (e.type === 'Person' || e.type === 'Software System') && !shown.has(e.id) && !ownerIds.has(e.id),
    )
  })()

  const pinElement = (elId: string) => {
    // First free grid cell (keeps the pinned element on-screen), else right of everything.
    let spot = { x: 40, y: 40 }
    const cols = surfaceRef.current ? Math.max(1, Math.floor((surfaceRef.current.clientWidth - 230) / 220) + 1) : 8
    outer: for (let row = 0; row < 10; row++) {
      for (let col = 0; col < cols; col++) {
        const cand = { x: 40 + col * 220, y: 40 + row * 160 }
        const clash = view.elements.some(
          (v) =>
            cand.x < v.x + widthOf(v.element) + 12 &&
            cand.x + 190 > v.x - 12 &&
            cand.y < v.y + heightOf(v.element, model) + 12 &&
            cand.y + 130 > v.y - 12,
        )
        if (!clash) {
          spot = cand
          break outer
        }
      }
    }
    if (view.elements.length && spot.x === 40 && spot.y === 40 && view.elements.some((v) => v.x === 40 && v.y === 40)) {
      spot = { x: Math.max(...view.elements.map((v) => v.x + widthOf(v.element))) + 40, y: Math.min(...view.elements.map((v) => v.y)) }
    }
    commit(moveElement(model, view.id, elId, spot))
    setSelectedId(elId)
  }

  // Relationship geometry, shared by the line layer (below elements) and the
  // label layer (above elements, so long labels on short edges stay readable).
  const relGeom = view.relationships.flatMap((r) => {
    const a = model.elements.find((e) => e.id === r.from)
    const b = model.elements.find((e) => e.id === r.to)
    const pa = view.elements.find((v) => v.element.id === r.from)
    const pb = view.elements.find((v) => v.element.id === r.to)
    if (!a || !b || !pa || !pb) return []
    const x1 = pa.x + widthOf(a) / 2
    const y1 = pa.y + heightOf(a, model) / 2
    const x2 = pb.x + widthOf(b) / 2
    const y2 = pb.y + heightOf(b, model) / 2
    const dx = x2 - x1
    const dy = y2 - y1
    const dist = Math.hypot(dx, dy) || 1
    const ux = dx / dist
    const uy = dy / dist
    const reach = (el: Element) =>
      Math.min(
        ux !== 0 ? widthOf(el) / 2 / Math.abs(ux) : Infinity,
        uy !== 0 ? heightOf(el, model) / 2 / Math.abs(uy) : Infinity,
        dist / 2,
      )
    return [{
      r, x1, y1, x2, y2,
      vx1: x1 + ux * reach(a), vy1: y1 + uy * reach(a),
      vx2: x2 - ux * reach(b), vy2: y2 - uy * reach(b),
      isSelected: selectedId === r.id,
    }]
  })
  const isLandscape = scope.level === 'landscape'
  // A scope can become invalid (system toggled External / removed via undo or import):
  // truncate to the nearest surviving ancestor instead of resetting to Landscape.
  useEffect(() => {
    if (nav.some((s) => !scopeValidIn(model, s))) {
      setNav((n) => truncateNavForInvalid(n, (s) => scopeValidIn(model, s)))
      setConnecting(false)
      setConnectFromId(null)
      setConnectHint(null)
    }
  }, [model, nav])

  const openContext = (el: Element) => {
    if (!canDrill(el)) return
    if (scope.level === 'context' && scope.systemId === el.id) return
    stopConnecting()
    setNav(contextStack(el.id))
    setSelectedId(el.id)
  }
  const openContainers = (el: Element) => {
    if (!canDrill(el)) return
    stopConnecting()
    setNav(containerStack(el.id))
    setSelectedId(el.id)
  }
  const openComponents = (el: Element) => {
    const stack = componentStack(model, el.id)
    if (!stack) return
    stopConnecting()
    setNav(stack)
    setSelectedId(el.id)
  }
  // Dblclick drill: Landscape->Context for systems; Context primary -> Containers,
  // Context neighbours (ticket 04) -> their Context; Container primary -> Components.
  // Neighbours below Context and leaf Components never drill.
  const drill = (el: Element) => {
    if (connecting) return
    const ve = view.elements.find((v) => v.element.id === el.id)
    if (!ve) return
    if (scope.level === 'landscape') openContext(el)
    else if (scope.level === 'context') {
      if (ve.primary) openContainers(el)
      else openContext(el)
    } else if (scope.level === 'container' && ve.primary) openComponents(el)
  }
  const truncateNav = (index: number) => {
    stopConnecting()
    setNav((n) => n.slice(0, index + 1))
  }
  const scopeLabel = (s: Scope): string => {
    if (s.level === 'landscape') return 'Landscape'
    const name = model.elements.find((e) => e.id === (s.level === 'component' ? s.containerId : s.systemId))?.name ?? s.level
    const level = s.level === 'context' ? 'Context' : s.level === 'container' ? 'Containers' : 'Components'
    return `${name} (${level})`
  }

  const selected = model.elements.find((e) => e.id === selectedId) ?? null
  const selectedViewEl = selected ? view.elements.find((v) => v.element.id === selected.id) ?? null : null
  // Relationship shown in current view (id may be a lifted-pair key, not a stored id).
  const selectedViewRel = view.relationships.find((r) => r.id === selectedId) ?? null
  // Editable target for a shown relationship: the exact stored rel if one of the
  // sources matches the shown endpoints, otherwise the first underlying source.
  const selectedRelSources = selectedViewRel
    ? selectedViewRel.sourceIds
        .map((id) => model.relationships.find((r) => r.id === id))
        .filter((r): r is NonNullable<typeof r> => !!r)
    : []
  const selectedRelExact = selectedViewRel
    ? selectedRelSources.find((r) => r.from === selectedViewRel.from && r.to === selectedViewRel.to) ?? null
    : null
  const selectedRel = selectedRelExact ?? selectedRelSources[0] ?? null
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
    // QOL: an already-selected element becomes the source, so the next click is the target.
    const picked = selectedId ? view.elements.find((v) => v.element.id === selectedId)?.element : undefined
    if (picked) {
      setConnectFromId(picked.id)
      setConnectHint(`${picked.type} · ${picked.name} → click the target element`)
    } else {
      setConnectFromId(null)
      setConnectHint('Connect: click the source element')
    }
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

  const loadExample = () => {
    const nonEmpty = model.elements.length > 0 || model.relationships.length > 0
    if (
      nonEmpty &&
      !window.confirm('Load the example model? This replaces your current model (Undo can bring it back).')
    )
      return
    commit(exampleModel())
    setSelectedId(null)
    setNav([LANDSCAPE])
    stopConnecting()
    setError(null)
  }

  const deleteSelected = () => {
    if (!selected) return
    const removed = subtreeIds(model, selected.id)
    const descendants = removed.length - 1
    const text =
      descendants > 0
        ? `Delete ${selected.type} "${selected.name}" and its ${descendants} descendant${descendants === 1 ? '' : 's'}? Related layouts and relationships will also be removed. Undo can restore everything.`
        : `Delete ${selected.type} "${selected.name}"? Its relationships and layouts will also be removed. Undo can restore it.`
    if (!window.confirm(text)) return
    const next = deleteElementCascade(model, selected.id)
    if (next === model) return
    commit(next)
    setSelectedId(null)
    setNav((n) => truncateNavForDeletion(n, new Set(removed)))
    stopConnecting()
  }

  const onImport = async (file: File | undefined) => {
    if (!file) return
    const parsed = parseModel(await file.text())
    if (parsed.ok) {
      commit(parsed.model)
      setSelectedId(null)
      setNav((n) => truncateNavForInvalid(n, (s) => scopeValidIn(parsed.model, s)))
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

  // Container add: offered on the system's Context (navigates into its Container
  // diagram) and on the Container diagram itself.
  const addContainerTarget =
    scope.level === 'context' || scope.level === 'container' ? scope.systemId : null
  const addContainer = () => {
    if (!addContainerTarget || !canDrill(model.elements.find((e) => e.id === addContainerTarget))) return
    const el: Element = {
      id: newId(), type: 'Container', name: 'New Container', description: '',
      shape: 'box', parentId: addContainerTarget,
    }
    commit(addScopedElement(model, el, { level: 'container', systemId: addContainerTarget }))
    setSelectedId(el.id)
    if (scope.level === 'context') {
      stopConnecting()
      setNav((n) => [...n, { level: 'container', systemId: addContainerTarget }])
    }
  }

  // Component add: on the Component diagram, or from a primary Container selection
  // on the Container diagram (navigates into its Component diagram).
  const addComponentTarget =
    scope.level === 'component'
      ? scope.containerId
      : scope.level === 'container' && selected?.type === 'Container' && selectedViewEl?.primary
        ? selected.id
        : null
  const addComponent = () => {
    if (!addComponentTarget || !canOpenComponentDiagram(model, model.elements.find((e) => e.id === addComponentTarget))) return
    const el: Element = {
      id: newId(), type: 'Component', name: 'New Component', description: '', parentId: addComponentTarget,
    }
    commit(addScopedElement(model, el, { level: 'component', containerId: addComponentTarget }))
    setSelectedId(el.id)
    if (scope.level === 'container') {
      stopConnecting()
      setNav((n) => [...n, { level: 'component', containerId: addComponentTarget }])
    }
  }

  const onElementPointerDown = (e: React.PointerEvent<HTMLButtonElement>, el: Element, p: Pos) => {
    if (connecting) return // click (not drag) picks connect endpoints
    setSelectedId(el.id)
    const rect = surfaceRef.current?.getBoundingClientRect()
    if (!rect) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    // Grab offset from the stored layout position, via the element's own rect:
    // the rendered rect can sit offset from (p.x, p.y) (e.g. Person margin-top
    // for its glyph), and that offset must not become a jump on first move.
    const elRect = e.currentTarget.getBoundingClientRect()
    dragRef.current = {
      id: el.id,
      tx: `drag:${el.id}:${newId()}`,
      dx: e.clientX - elRect.left + (elRect.left - rect.left - p.x),
      dy: e.clientY - elRect.top + (elRect.top - rect.top - p.y),
    }
  }

  const onElementPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    const rect = surfaceRef.current?.getBoundingClientRect()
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
          <button type="button" onClick={loadExample}>Load example</button>
          <button
            type="button"
            title="Download the current diagram as Mermaid C4 (.mmd)"
            onClick={() => downloadMermaid(model, scope)}
          >
            Export Mermaid
          </button>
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
              <TreeRows model={model} parentId={null} selectedId={selectedId} onSelect={setSelectedId} onOpenContext={openContext} onOpenContainers={openContainers} onOpenComponents={openComponents} />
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
                    {!selectedRelExact && selectedRelSources.length > 1 ? (
                      <p className="vc__hint">Several underlying relationships project onto this relationship - editing changes the first underlying relationship.</p>
                    ) : null}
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
                  </>
                )}
              </>
            ) : selected ? (
              <>
                <p className="vc__sel-type">
                  {selected.type === 'Container' && selected.shape === 'datastore'
                    ? 'Container · Datastore'
                    : selected.type === 'Container' && selected.shape === 'queue'
                      ? 'Container · Queue'
                      : selected.type}
                  {selected.type === 'Software System' && selected.external ? ' · External' : ''}
                  {(selected.type === 'Container' || selected.type === 'Component') && selected.technology ? ` · ${selected.technology}` : ''}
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
                {selected.type === 'Container' || selected.type === 'Component' ? (
                  <>
                    <label className="vc__field">
                      Technology
                      <input
                        value={selected.technology ?? ''}
                        onChange={(e) => commit(updateElement(model, selected.id, { technology: e.target.value }), `edit:${selected.id}:technology`)}
                        onBlur={endTx}
                      />
                    </label>
                    {selected.type === 'Container' ? (
                      <>
                        <label className="vc__field">
                          Container shape
                          <select
                            value={selected.shape ?? 'box'}
                            onChange={(e) => commit(updateElement(model, selected.id, { shape: e.target.value as ContainerShape }))}
                          >
                            <option value="box">Box</option>
                            <option value="datastore">Datastore</option>
                            <option value="queue">Queue</option>
                          </select>
                        </label>
                        <button
                          type="button"
                          disabled={!selectedViewEl?.primary || !canOpenComponentDiagram(model, selected)}
                          onClick={() => openComponents(selected)}
                        >
                          Open Components
                        </button>
                        {!selectedViewEl?.primary ? (
                          <p className="vc__hint">Open Components from this container on its Container diagram.</p>
                        ) : null}
                      </>
                    ) : null}
                  </>
                ) : null}
                {selected.type === 'Software System' ? (
                  <>
                    <label className="vc__field vc__field--inline">
                      <input
                        type="checkbox"
                        checked={!!selected.external}
                        onChange={(e) => commit(updateElement(model, selected.id, { external: e.target.checked }))}
                      />
                      External
                    </label>
                    <button
                      type="button"
                      disabled={!canDrill(selected) || (scope.level === 'context' && scope.systemId === selected.id)}
                      onClick={() => openContext(selected)}
                    >
                      Open Context
                    </button>
                    <button
                      type="button"
                      disabled={!canDrill(selected) || (scope.level === 'container' && scope.systemId === selected.id)}
                      onClick={() => openContainers(selected)}
                    >
                      Open Containers
                    </button>
                    {selected.external ? <p className="vc__hint">External systems cannot be opened.</p> : null}
                  </>
                ) : null}
                {selectedViewEl?.pinned ? (
                  <button
                    type="button"
                    onClick={() => {
                      commit(removeLayoutPosition(model, view.id, selected.id))
                      setSelectedId(null)
                    }}
                  >
                    Remove from diagram
                  </button>
                ) : null}
                <button
                  type="button"
                  className="vc__delete-btn"
                  onClick={deleteSelected}
                >
                  Delete {selected.type}
                </button>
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
              <button type="button" disabled={!addContainerTarget || !canDrill(model.elements.find((e) => e.id === addContainerTarget))} title={addContainerTarget ? undefined : 'Open a Context or Container diagram to add a Container'} onClick={addContainer}>Add Container</button>
              <button type="button" disabled={!addComponentTarget} title={addComponentTarget ? undefined : 'Open a Component diagram, or select a Container on its Container diagram, to add a Component'} onClick={addComponent}>Add Component</button>
              {includeCandidates.length > 0 ? (
                <label className="vc__include">
                  Include:
                  <select
                    aria-label="Include an existing Person or Software System on this diagram"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) pinElement(e.target.value)
                      e.target.value = ''
                    }}
                  >
                    <option value="">Select element…</option>
                    {includeCandidates.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.type} · {e.name}
                        {e.external ? ' (External)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button type="button" aria-pressed={connecting} onClick={toggleConnecting}>
                {connecting ? 'Cancel connect' : 'Connect'}
              </button>
            </div>
          </div>
          <div
            className="diagram-surface"
            ref={surfaceRef}
            onClick={() => {
              if (connecting) stopConnecting()
              setSelectedId(null)
            }}
          >
            {boundaries.map((b) => (
              <div
                key={b.owner.id}
                className="diagram-boundary"
                style={{ left: b.left, top: b.top, width: b.width, height: b.height }}
                aria-hidden
              >
                <span className="diagram-boundary__label">
                  {b.owner.name} <span>[{b.owner.type}]</span>
                </span>
              </div>
            ))}
            <svg className="diagram-surface__relationships" aria-hidden>
              {relGeom.map(({ r, x1, y1, x2, y2, vx1, vy1, vx2, vy2, isSelected }) => {
                const selectRel = (e: React.MouseEvent) => {
                  e.stopPropagation()
                  setSelectedId(r.id)
                }
                return (
                  <g key={r.id}>
                    <line
                      x1={x1} y1={y1} x2={x2} y2={y2}
                      className="relationship-hit"
                      onClick={selectRel}
                    />
                    <line
                      x1={vx1} y1={vy1} x2={vx2} y2={vy2}
                      className={`relationship${isSelected ? ' relationship--selected' : ''}`}
                      markerEnd="url(#arrow)"
                    />
                  </g>
                )
              })}
              <defs>
                <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
                  <path d="M0,0 L6,3 L0,6 Z" className="relationship-arrow" />
                </marker>
              </defs>
            </svg>
            {view.elements.length === 0 ? (
              <div className="vc__empty">{isLandscape ? 'Empty Landscape - add elements' : `Empty ${view.title}`}</div>
            ) : (
              view.elements.map(({ element: el, x, y }) => {
                const p = { x, y }
                const shape = el.type === 'Container' ? (el.shape ?? 'box') : 'box'
                const isExternal = el.type === 'Software System' && !!el.external
                const showTech = (el.type === 'Container' || el.type === 'Component') && !!el.technology
                return (
                  <button
                    key={el.id}
                    type="button"
                    className={[
                      'diagram-element',
                      `diagram-element--${el.type.replace(/\s+/g, '-').toLowerCase()}`,
                      shape === 'datastore' ? 'diagram-element--datastore' : shape === 'queue' ? 'diagram-element--queue' : '',
                      isExternal ? 'diagram-element--external' : '',
                      selectedId === el.id ? 'diagram-element--selected' : '',
                      connectFromId === el.id ? 'diagram-element--connect-from' : '',
                    ].filter(Boolean).join(' ')}
                    style={
                      {
                        left: p.x,
                        top: p.y,
                        ...(isExternal ? { '--ext-color': externalColorFor(el.id) } : {}),
                      } as React.CSSProperties
                    }
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      onElementPointerDown(e, el, p)
                    }}
                    onPointerMove={onElementPointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!connectClick(el)) setSelectedId(el.id)
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      drill(el)
                    }}
                  >
                    {el.type === 'Person' ? <PersonGlyph /> : null}
                    {shape === 'datastore' ? <span className="datastore-cap" aria-hidden /> : null}
                    <span className="diagram-element__inner">
                      <span className="diagram-element__type">
                        {el.type}
                        {isExternal ? ' · External' : ''}
                      </span>
                      <span className="diagram-element__name">{el.name}</span>
                      {showTech ? <span className="diagram-element__tech">[{el.technology}]</span> : null}
                      <span className="diagram-element__desc">{el.description}</span>
                      {scope.level === 'container' && el.type === 'Container' && shape === 'box' ? (
                        <span className="diagram-element__components">
                          {model.elements
                            .filter((e) => e.parentId === el.id && e.type === 'Component')
                            .map((c) => (
                              <span key={c.id}>{c.name}</span>
                            ))}
                        </span>
                      ) : null}
                    </span>
                    {shape === 'datastore' ? <span className="datastore-base" aria-hidden /> : null}
                  </button>
                )
              })
            )}
            <svg className="diagram-surface__relationship-labels" aria-hidden>
              {relGeom.map(({ r, vx1, vy1, vx2, vy2, isSelected }) => (
                <text
                  key={r.id}
                  x={(vx1 + vx2) / 2} y={(vy1 + vy2) / 2 - 6}
                  className={`relationship-label${isSelected ? ' relationship-label--selected' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    setSelectedId(r.id)
                  }}
                >
                  {r.description}
                </text>
              ))}
            </svg>
          </div>
        </main>
      </div>
    </div>
  )
}
