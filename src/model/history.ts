import { diagramId, type Element, type Model, type Pos, type Relationship, type Scope } from './types.ts'

const HISTORY_LIMIT = 100

export type HistoryState = {
  model: Model
  past: Model[]
  future: Model[]
  tx: string | null
}

export const initHistory = (model: Model): HistoryState => ({
  model,
  past: [],
  future: [],
  tx: null,
})

// Pushes the current model onto `past` (clearing `future`), unless `next` is
// the current model or `tx` continues the active transaction (typing/drag):
// only the first action of a tx pushes a snapshot.
export function commitHistory(state: HistoryState, next: Model, tx: string | null = null): HistoryState {
  if (next === state.model) return state
  if (tx !== null && tx === state.tx) return { ...state, model: next, future: [] }
  return {
    model: next,
    past: [...state.past, state.model].slice(-HISTORY_LIMIT),
    future: [],
    tx,
  }
}

export const endHistoryTx = (state: HistoryState): HistoryState =>
  state.tx === null ? state : { ...state, tx: null }

export function undoHistory(state: HistoryState): HistoryState {
  const previous = state.past[state.past.length - 1]
  if (!previous) return state
  return {
    model: previous,
    past: state.past.slice(0, -1),
    future: [state.model, ...state.future],
    tx: null,
  }
}

export function redoHistory(state: HistoryState): HistoryState {
  const [next, ...future] = state.future
  if (!next) return state
  return {
    model: next,
    past: [...state.past, state.model].slice(-HISTORY_LIMIT),
    future,
    tx: null,
  }
}

export function updateElement(
  model: Model,
  id: string,
  patch: Partial<Pick<Element, 'name' | 'description' | 'external' | 'technology' | 'shape'>>,
): Model {
  const el = model.elements.find((e) => e.id === id)
  if (!el) return model
  const unchanged =
    (patch.name === undefined || patch.name === el.name) &&
    (patch.description === undefined || patch.description === el.description) &&
    (patch.external === undefined || patch.external === !!el.external) &&
    (patch.technology === undefined || patch.technology === (el.technology ?? '')) &&
    (patch.shape === undefined || patch.shape === (el.shape ?? 'box'))
  if (unchanged) return model
  return { ...model, elements: model.elements.map((e) => (e.id === id ? { ...e, ...patch } : e)) }
}

export function moveElement(model: Model, diagram: string, id: string, pos: Pos): Model {
  // Negative positions are kept as-is: React Flow pans/zooms to them, and
  // clamping to >= 0 made elements dragged above/left of the origin snap back.
  const current = model.layout[diagram]?.[id]
  if (current && current.x === pos.x && current.y === pos.y) return model
  return {
    ...model,
    layout: { ...model.layout, [diagram]: { ...model.layout[diagram], [id]: pos } },
  }
}

// Removes an element's position on one diagram (unpins it there); element itself untouched.
export function removeLayoutPosition(model: Model, diagram: string, id: string): Model {
  if (!model.layout[diagram]?.[id]) return model
  const rest = { ...model.layout[diagram] }
  delete rest[id]
  const layout = { ...model.layout }
  if (Object.keys(rest).length > 0) layout[diagram] = rest
  else delete layout[diagram]
  return { ...model, layout }
}

// Rejects (returns `model` unchanged) self-loops, duplicate directed
// (from,to) pairs, and endpoints that are not elements. Reverse direction is distinct.
export function addRelationship(model: Model, rel: Relationship): Model {
  const ids = new Set(model.elements.map((e) => e.id))
  if (rel.from === rel.to || !ids.has(rel.from) || !ids.has(rel.to)) return model
  if (model.relationships.some((r) => r.from === rel.from && r.to === rel.to)) return model
  return { ...model, relationships: [...model.relationships, rel] }
}

export function updateRelationship(
  model: Model,
  id: string,
  patch: Partial<Pick<Relationship, 'description'>>,
): Model {
  const rel = model.relationships.find((r) => r.id === id)
  if (!rel || patch.description === undefined || patch.description === rel.description) return model
  return { ...model, relationships: model.relationships.map((r) => (r.id === id ? { ...r, ...patch } : r)) }
}

export function deleteRelationship(model: Model, id: string): Model {
  if (!model.relationships.some((r) => r.id === id)) return model
  return { ...model, relationships: model.relationships.filter((r) => r.id !== id) }
}

// `id` plus every descendant (via parentId), breadth-first; [] for unknown ids.
export function subtreeIds(model: Model, id: string): string[] {
  if (!model.elements.some((e) => e.id === id)) return []
  const out = [id]
  for (let i = 0; i < out.length; i++) {
    for (const e of model.elements) if (e.parentId === out[i] && !out.includes(e.id)) out.push(e.id)
  }
  return out
}

// Removes `id` and its descendants, every relationship incident to a removed
// element, and layout entries for removed ids (plus whole diagrams scoped to
// a removed system/container). Diagrams left empty are dropped.
export function deleteElementCascade(model: Model, id: string): Model {
  const removed = subtreeIds(model, id)
  if (removed.length === 0) return model
  const removedSet = new Set(removed)
  const dropDiagrams = new Set<string>()
  for (const el of model.elements.filter((e) => removedSet.has(e.id))) {
    if (el.type === 'Software System') {
      dropDiagrams.add(diagramId({ level: 'context', systemId: el.id }))
      dropDiagrams.add(diagramId({ level: 'container', systemId: el.id }))
    } else if (el.type === 'Container') {
      dropDiagrams.add(diagramId({ level: 'component', containerId: el.id }))
    }
  }
  const layout: Model['layout'] = {}
  for (const [diagram, positions] of Object.entries(model.layout)) {
    if (dropDiagrams.has(diagram)) continue
    const kept = Object.fromEntries(Object.entries(positions).filter(([elId]) => !removedSet.has(elId)))
    if (Object.keys(kept).length > 0) layout[diagram] = kept
  }
  return {
    ...model,
    elements: model.elements.filter((e) => !removedSet.has(e.id)),
    relationships: model.relationships.filter((r) => !removedSet.has(r.from) && !removedSet.has(r.to)),
    layout,
  }
}

// Nav stack truncated just before the first scope failing `isValid`
// (nearest surviving ancestor; Landscape is the final fallback).
export function truncateNavForInvalid(nav: Scope[], isValid: (s: Scope) => boolean): Scope[] {
  const i = nav.findIndex((s) => !isValid(s))
  if (i === -1) return nav
  const out = nav.slice(0, i)
  return out.length ? out : [{ level: 'landscape' }]
}

// Nav stack truncated just before the first scope referencing a removed id.
export function truncateNavForDeletion(nav: Scope[], removed: ReadonlySet<string>): Scope[] {
  const refId = (s: Scope): string | null =>
    s.level === 'landscape' ? null : s.level === 'component' ? s.containerId : s.systemId
  return truncateNavForInvalid(nav, (s) => {
    const id = refId(s)
    return id === null || !removed.has(id)
  })
}

// Adds `el` with a grid position in `scope`'s diagram (its primary diagram).
export function addScopedElement(model: Model, el: Element, scope: Scope): Model {
  const i = model.elements.filter((e) => e.parentId === el.parentId).length
  const pos = { x: 40 + (i % 3) * 260, y: 40 + Math.floor(i / 3) * 180 }
  const diagram = diagramId(scope)
  return {
    ...model,
    elements: [...model.elements, el],
    layout: { ...model.layout, [diagram]: { ...model.layout[diagram], [el.id]: pos } },
  }
}

export const addLandscapeElement = (model: Model, el: Element): Model =>
  addScopedElement(model, el, { level: 'landscape' })
