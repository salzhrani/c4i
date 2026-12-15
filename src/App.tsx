import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Handle,
  Position,
  MarkerType,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
  type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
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
import { emptyModel, externalColorFor, newId, type ContainerShape, type Element, type ElementType, type Model, type Scope } from './model/types'

const LANDSCAPE: Scope = { level: 'landscape' }

// A scope survives in `mdl` if its system/container still exists and may be drilled into.
const scopeValidIn = (mdl: Model, s: Scope): boolean =>
  s.level === 'landscape' ||
  (s.level === 'component'
    ? canOpenComponentDiagram(mdl, mdl.elements.find((e) => e.id === s.containerId))
    : canDrill(mdl.elements.find((e) => e.id === s.systemId)))

// Browser-history encoding of the navigation stack: `#/`, `#/context/<id>`,
// `#/container/<id>`, `#/component/<id>`. Back/Forward (popstate) restores the
// stack; deep links land directly on the encoded diagram.
const scopeToHash = (s: Scope): string =>
  s.level === 'landscape'
    ? '#/'
    : s.level === 'component'
      ? `#/component/${encodeURIComponent(s.containerId)}`
      : `#/${s.level}/${encodeURIComponent(s.systemId)}`

function stackFromHash(hash: string, mdl: Model): Scope[] {
  // Read-only view mode shares the scope encoding under a `#/view` prefix.
  if (hash.startsWith('#/view')) hash = '#' + hash.slice('#/view'.length)
  const match = /^#\/(\w+)(?:\/(.+))?$/.exec(hash)
  if (!match) return [LANDSCAPE]
  const [, level, rawId] = match
  const id = rawId ? decodeURIComponent(rawId) : ''
  const stack =
    level === 'context' && id
      ? contextStack(id)
      : level === 'container' && id
        ? containerStack(id)
        : level === 'component' && id
          ? (componentStack(mdl, id) ?? [LANDSCAPE])
          : [LANDSCAPE]
  return truncateNavForInvalid(stack, (s) => scopeValidIn(mdl, s))
}

function PersonGlyph() {
  return (
    <svg className="person-glyph" viewBox="0 0 80 72" width="56" height="50" aria-hidden>
      <circle cx="40" cy="16" r="13" fill="none" />
      <path d="M12 68 V54 C12 42 24 36 40 36 C56 36 68 42 68 54 V68 Z" fill="none" />
    </svg>
  )
}

// --- React Flow rendering: Element nodes keep the C4 card visuals; boundaries are
// non-interactive nodes behind them. Pan/zoom/fit come from the library. ---
type ElementNodeData = {
  el: Element
  shape: string
  isExternal: boolean
  showTech: boolean
  extColor?: string
  connectFrom: boolean
  chips: string[]
}
type BoundaryNodeData = { label: string; sub: string }
type ElNode = Node<ElementNodeData, 'element'>
type BdNode = Node<BoundaryNodeData, 'boundary'>
type RenderNode = ElNode | BdNode

function ElementNode({ data, selected }: NodeProps<ElNode>) {
  const { el, shape, isExternal, showTech, extColor, connectFrom, chips } = data
  return (
    <div
      className={[
        'diagram-element',
        `diagram-element--${el.type.replace(/\s+/g, '-').toLowerCase()}`,
        shape === 'datastore' ? 'diagram-element--datastore' : shape === 'queue' ? 'diagram-element--queue' : '',
        isExternal ? 'diagram-element--external' : '',
        selected ? 'diagram-element--selected' : '',
        connectFrom ? 'diagram-element--connect-from' : '',
      ].filter(Boolean).join(' ')}
      style={extColor ? ({ '--ext-color': extColor } as React.CSSProperties) : undefined}
    >
      <Handle type="target" id="tt" position={Position.Top} />
      <Handle type="target" id="tr" position={Position.Right} />
      <Handle type="target" id="tb" position={Position.Bottom} />
      <Handle type="target" id="tl" position={Position.Left} />
      <Handle type="source" id="st" position={Position.Top} />
      <Handle type="source" id="sr" position={Position.Right} />
      <Handle type="source" id="sb" position={Position.Bottom} />
      <Handle type="source" id="sl" position={Position.Left} />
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
        {chips.length ? (
          <span className="diagram-element__components">
            {chips.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </span>
        ) : null}
      </span>
      {shape === 'datastore' ? <span className="datastore-base" aria-hidden /> : null}
    </div>
  )
}

function BoundaryNode({ data }: NodeProps<BdNode>) {
  return (
    <div className="diagram-boundary" style={{ width: '100%', height: '100%' }} aria-hidden>
      <span className="diagram-boundary__label">
        {data.label} <span>[{data.sub}]</span>
      </span>
    </div>
  )
}

const nodeTypes: NodeTypes = { element: ElementNode, boundary: BoundaryNode } as NodeTypes

const widthOf = (el: Element) =>
  el.type === 'Container' && el.shape === 'datastore' ? 168 : el.type === 'Container' && el.shape === 'queue' ? 200 : 180

// Approximate rendered height, for trimming a relationship to the element boundary.
// A box Container grows on the Container diagram by listing its Components inside
// (unless the pills are toggled off).
const heightOf = (el: Element, model?: Model, showPills = true) => {
  if (el.type === 'Person') return 160
  if (el.type === 'Container' && el.shape === 'datastore') return 132
  if (el.type === 'Container' && el.shape === 'queue') return 116
  const n =
    showPills && model && el.type === 'Container' && (el.shape ?? 'box') === 'box'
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
  // Initial nav from the URL hash (deep link); invalid hashes truncate to Landscape.
  const [nav, setNav] = useState<Scope[]>(() => stackFromHash(window.location.hash, hist.model))
  // Read-only view mode (`#/view/...`): same canvas, no editing chrome/interactions.
  const [viewMode, setViewMode] = useState(() => window.location.hash.startsWith('#/view'))
  const [connecting, setConnecting] = useState(false)
  const [connectFromId, setConnectFromId] = useState<string | null>(null)
  const [connectHint, setConnectHint] = useState<string | null>(null)
  // Component pills inside containers (Container diagram); persisted UI pref.
  const [showPills, setShowPills] = useState<boolean>(() => {
    try { return localStorage.getItem('c4i:show-pills') !== '0' } catch { return true }
  })
  const togglePills = () => {
    setShowPills((v) => {
      const next = !v
      try { localStorage.setItem('c4i:show-pills', next ? '1' : '0') } catch { /* best-effort */ }
      return next
    })
  }
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const modelRef = useRef(model)
  modelRef.current = model

  const commit = (next: Model, tx: string | null = null) =>
    setHist((h) => commitHistory(h, next, tx))
  const endTx = () => setHist((h) => endHistoryTx(h))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (viewMode) return // read-only: no editing shortcuts
      if (!e.metaKey && !e.ctrlKey) return
      if (e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      setHist((h) => (e.shiftKey ? redoHistory(h) : undoHistory(h)))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewMode])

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
      const left = Math.min(...els.map((v) => v.x)) - pad
      const top = Math.min(...els.map((v) => v.y)) - pad
      const right = Math.max(...els.map((v) => v.x + widthOf(v.element))) + pad
      const bottom = Math.max(...els.map((v) => v.y + heightOf(v.element, model, showPills))) + pad
      return { left, top, width: right - left, height: bottom - top, owner }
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
            cand.y < v.y + heightOf(v.element, model, showPills) + 12 &&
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

  // React Flow state: nodes are rebuilt from the derived view whenever the model,
  // selection, or connect source changes; drags apply locally via onNodesChange
  // and commit to the model (one history step) on drag stop.
  const rfRef = useRef<ReactFlowInstance<RenderNode, Edge> | null>(null)
  const lastClickRef = useRef<{ id: string; at: number } | null>(null)
  const [rfReady, setRfReady] = useState(false)
  const fittedFor = useRef<string | null>(null)
  const [rfNodes, setRfNodes, onRfNodesChange] = useNodesState<RenderNode>([])

  useEffect(() => {
    const boundaryNodes: RenderNode[] = boundaries.map((b) => ({
      id: `boundary:${b.owner.id}`,
      type: 'boundary',
      position: { x: b.left, y: b.top },
      draggable: false,
      selectable: false,
      deletable: false,
      zIndex: -1,
      style: { width: b.width, height: b.height },
      data: { label: b.owner.name, sub: b.owner.type },
    }))
    const elementNodes: RenderNode[] = view.elements.map((v) => {
      const el = v.element
      const shape = el.type === 'Container' ? (el.shape ?? 'box') : 'box'
      const isExternal = el.type === 'Software System' && !!el.external
      return {
        id: el.id,
        type: 'element',
        position: { x: v.x, y: v.y },
        deletable: false,
        data: {
          el,
          shape,
          isExternal,
          showTech: (el.type === 'Container' || el.type === 'Component') && !!el.technology,
          extColor: isExternal ? externalColorFor(el.id) : undefined,
          connectFrom: false,
          chips:
            showPills && scope.level === 'container' && el.type === 'Container' && shape === 'box'
              ? model.elements.filter((e) => e.parentId === el.id && e.type === 'Component').map((c) => c.name)
              : [],
        },
      } as RenderNode
    })
    setRfNodes([...boundaryNodes, ...elementNodes])
    // NOTE: no selectedId/connecting deps on purpose. Rebuilding the whole nodes
    // array on selection change makes React Flow re-adopt nodes and reset their
    // measured size for a frame - a fast second click (double-click) then lands
    // on the pane instead of the node. Selection is synced separately below.
  }, [view, model, scope, showPills])

  // Sync selection/connect-source flags onto the existing node objects.
  useEffect(() => {
    setRfNodes((nds) => {
      let changed = false
      const next = nds.map((n) => {
        if (n.type !== 'element') return n
        const sel = n.id === selectedId
        const cls = n.id === connectFromId ? 'connect-from-node' : undefined
        if (n.selected === sel && n.className === cls) return n
        changed = true
        return { ...n, selected: sel, className: cls }
      })
      return changed ? next : nds
    })
  }, [selectedId, connectFromId, setRfNodes])

  // Frame the whole diagram (elements + boundaries) when the shown element set
  // changes (diagram switch, import, add/delete) - only once the node state
  // actually matches the current view, so we never fit stale nodes. The viewport
  // is computed from our own bounds, avoiding fitView's measurement race.
  const fitToView = () => {
    const surface = surfaceRef.current
    const inst = rfRef.current
    if (!surface || !inst || !view.elements.length) return
    const w = surface.clientWidth
    const h = surface.clientHeight
    if (!w || !h) return
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const v of view.elements) {
      minX = Math.min(minX, v.x); minY = Math.min(minY, v.y)
      maxX = Math.max(maxX, v.x + widthOf(v.element)); maxY = Math.max(maxY, v.y + heightOf(v.element, model, showPills))
    }
    for (const b of boundaries) {
      minX = Math.min(minX, b.left); minY = Math.min(minY, b.top)
      maxX = Math.max(maxX, b.left + b.width); maxY = Math.max(maxY, b.top + b.height)
    }
    const bw = maxX - minX
    const bh = maxY - minY
    if (!bw || !bh || !isFinite(bw)) return
    const zoom = Math.min(1.2, Math.max(0.15, Math.min(w / bw, h / bh) * 0.92))
    inst.setViewport(
      { x: (w - bw * zoom) / 2 - minX * zoom, y: (h - bh * zoom) / 2 - minY * zoom, zoom },
      { duration: 0 },
    )
  }

  const fittedKey = `${view.id}:${view.elements.map((v) => v.element.id).sort().join(',')}`
  useEffect(() => {
    if (!rfReady || !rfRef.current || !rfNodes.length || fittedFor.current === fittedKey) return
    const nodeIds = rfNodes.filter((n) => n.type === 'element').map((n) => n.id).sort().join(',')
    const viewIds = view.elements.map((v) => v.element.id).sort().join(',')
    if (nodeIds !== viewIds) return
    fittedFor.current = fittedKey
    const t = requestAnimationFrame(fitToView)
    return () => cancelAnimationFrame(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rfReady, rfNodes, fittedKey, view])

  const rfEdges: Edge[] = useMemo(
    () =>
      view.relationships.flatMap((r) => {
        const pa = view.elements.find((v) => v.element.id === r.from)
        const pb = view.elements.find((v) => v.element.id === r.to)
        if (!pa || !pb) return []
        const dx = pb.x + widthOf(pb.element) / 2 - (pa.x + widthOf(pa.element) / 2)
        const dy = pb.y + heightOf(pb.element, model, showPills) / 2 - (pa.y + heightOf(pa.element, model, showPills) / 2)
        const horiz = Math.abs(dx) >= Math.abs(dy)
        const sourceHandle = horiz ? (dx >= 0 ? 'sr' : 'sl') : dy >= 0 ? 'sb' : 'st'
        const targetHandle = horiz ? (dx >= 0 ? 'tl' : 'tr') : dy >= 0 ? 'tt' : 'tb'
        const isSelected = selectedId === r.id
        return [
          {
            id: r.id,
            source: r.from,
            target: r.to,
            sourceHandle,
            targetHandle,
            type: 'straight',
            label: r.description || undefined,
            selected: isSelected,
            // Above the nodes so labels stay readable where an edge passes a box.
            zIndex: 5,
            markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14 },
            style: {
              strokeDasharray: '6 4',
              strokeWidth: isSelected ? 2.5 : 1.5,
              stroke: isSelected ? '#0f6e6a' : '#4a5a6a',
            },
            labelStyle: { fontSize: 11, fill: isSelected ? '#0f6e6a' : '#5a6a75', fontWeight: isSelected ? 650 : 400 },
            labelBgStyle: { fill: '#f3efe6', fillOpacity: 0.88 },
            labelBgPadding: [4, 2] as [number, number],
            labelBgBorderRadius: 3,
          } as Edge,
        ]
      }),
    [view, model, selectedId, showPills],
  )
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

  // Browser history: push the encoded scope on navigation; restore the stack
  // from the hash on deep-link load and on Back/Forward (popstate).
  const suppressHashPush = useRef(false)
  const firstSync = useRef(true)
  useEffect(() => {
    const isFirst = firstSync.current
    firstSync.current = false
    const desired = viewMode ? `#/view${scopeToHash(scope).slice(1)}` : scopeToHash(scope)
    if (window.location.hash === desired) {
      suppressHashPush.current = false
      return
    }
    if (!window.location.hash || isFirst || suppressHashPush.current) {
      // Cold load (deep link correction) and popstate restores replace; real navigations push.
      suppressHashPush.current = false
      window.history.replaceState(null, '', desired)
    } else {
      window.history.pushState(null, '', desired)
    }
    // `nav` included so a popstate restoring the same scope object (LANDSCAPE is
    // a shared constant) still reruns this effect and consumes the suppress flag.
  }, [scope, viewMode, nav])
  useEffect(() => {
    const applyHash = () => {
      suppressHashPush.current = true
      stopConnecting()
      setViewMode(window.location.hash.startsWith('#/view'))
      setNav(stackFromHash(window.location.hash, modelRef.current))
    }
    window.addEventListener('popstate', applyHash)
    window.addEventListener('hashchange', applyHash)
    return () => {
      window.removeEventListener('popstate', applyHash)
      window.removeEventListener('hashchange', applyHash)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const enterView = () => {
    window.history.pushState(null, '', `#/view${scopeToHash(scope).slice(1)}`)
    setViewMode(true)
    setSelectedId(null)
    stopConnecting()
  }
  const exitView = () => {
    window.history.pushState(null, '', scopeToHash(scope))
    setViewMode(false)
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

  const clearModel = () => {
    const nonEmpty = model.elements.length > 0 || model.relationships.length > 0
    if (
      nonEmpty &&
      !window.confirm('Clear the current model? This removes all elements and relationships (Undo can bring it back).')
    )
      return
    commit(emptyModel())
    setSelectedId(null)
    setNav([LANDSCAPE])
    stopConnecting()
    setError(null)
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

  return (
    <div className={viewMode ? 'vc vc--view' : 'vc'}>
      {!viewMode ? (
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
          <button type="button" onClick={clearModel}>New / Clear</button>
          <button
            type="button"
            title="Download the current diagram as Mermaid C4 (.mmd)"
            onClick={() => downloadMermaid(model, scope)}
          >
            Export Mermaid
          </button>
          <button type="button" title="Open this diagram in read-only view mode" onClick={enterView}>View</button>
          <button type="button" className="vc__primary" onClick={() => downloadModel(model)}>
            Download
          </button>
        </div>
      </header>
      ) : null}
      <div className="vc__split">
        {!viewMode ? (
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
        ) : null}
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
              {!viewMode ? (
                <>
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
              {scope.level === 'container' ? (
                <button type="button" aria-pressed={showPills} title="Show or hide the components listed inside containers" onClick={togglePills}>
                  {showPills ? 'Hide components' : 'Show components'}
                </button>
              ) : null}
              <button type="button" aria-pressed={connecting} onClick={toggleConnecting}>
                {connecting ? 'Cancel connect' : 'Connect'}
              </button>
                </>
              ) : (
                <button type="button" onClick={exitView}>Exit view</button>
              )}
              <button type="button" title="Fit the whole diagram in view" onClick={fitToView}>
                Fit view
              </button>
            </div>
          </div>
          <div className="diagram-surface" ref={surfaceRef}>
            {view.elements.length === 0 ? (
              <div className="vc__empty">{isLandscape ? 'Empty Landscape - add elements' : `Empty ${view.title}`}</div>
            ) : (
              <ReactFlow
                nodes={rfNodes}
                edges={rfEdges}
                nodeTypes={nodeTypes}
                onNodesChange={onRfNodesChange}
                onNodeClick={(_, node) => {
                  if (node.type !== 'element') return
                  const el = model.elements.find((e) => e.id === node.id)
                  if (!el) return
                  if (connecting) {
                    connectClick(el)
                    return
                  }
                  // Double-click detection here rather than onNodeDoubleClick:
                  // React Flow only wires dblclick through its drag handling,
                  // which is disabled in view mode (nodesDraggable=false).
                  const now = Date.now()
                  const last = lastClickRef.current
                  lastClickRef.current = { id: el.id, at: now }
                  if (last?.id === el.id && now - last.at < 450) {
                    lastClickRef.current = null
                    drill(el)
                    return
                  }
                  if (!viewMode) setSelectedId(el.id)
                }}
                onNodeDragStop={(_, node) => {
                  if (!viewMode && node.type === 'element') commit(moveElement(model, view.id, node.id, node.position))
                }}
                onEdgeClick={(_, edge) => setSelectedId(edge.id)}
                onPaneClick={() => {
                  if (connecting) stopConnecting()
                  setSelectedId(null)
                }}
                onInit={(instance) => {
                  rfRef.current = instance
                  setRfReady(true)
                }}
                nodesDraggable={!viewMode && !connecting}
                nodesConnectable={false}
                elementsSelectable
                deleteKeyCode={null}
                minZoom={0.15}
                maxZoom={2.5}
              >
                <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="rgba(26, 35, 50, 0.14)" />
              </ReactFlow>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
