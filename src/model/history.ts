import { diagramId, type Element, type Model, type Pos } from './types.ts'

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
  patch: Partial<Pick<Element, 'name' | 'description'>>,
): Model {
  const el = model.elements.find((e) => e.id === id)
  if (!el || (patch.name === undefined || patch.name === el.name) && (patch.description === undefined || patch.description === el.description))
    return model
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

export function addLandscapeElement(model: Model, el: Element): Model {
  const i = model.elements.filter((e) => e.parentId === null).length
  const pos = { x: 40 + (i % 3) * 260, y: 40 + Math.floor(i / 3) * 180 }
  const diagram = diagramId({ level: 'landscape' })
  return {
    ...model,
    elements: [...model.elements, el],
    layout: { ...model.layout, [diagram]: { ...model.layout[diagram], [el.id]: pos } },
  }
}
