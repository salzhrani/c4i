import { diagramId, type Element, type Model, type Pos, type Relationship, type Scope } from './types.ts'

const CAP = 100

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
    past: [...state.past, state.model].slice(-CAP),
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
    past: [...state.past, state.model].slice(-CAP),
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
  const clamped = { x: Math.max(0, pos.x), y: Math.max(0, pos.y) }
  const current = model.layout[diagram]?.[id]
  if (current && current.x === clamped.x && current.y === clamped.y) return model
  return {
    ...model,
    layout: { ...model.layout, [diagram]: { ...model.layout[diagram], [id]: clamped } },
  }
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
