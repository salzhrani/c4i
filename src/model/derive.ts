import { diagramId, type Element, type Model, type Scope } from './types.ts'

export type ViewElement = { element: Element; x: number; y: number; primary: boolean; pinned: boolean }

// A relationship as shown on a diagram. `sourceIds` are the stored flat
// relationships it came from: 1 for an exact (or single-source lifted)
// relationship, >1 when several flat rels collapsed onto the same shown pair.
export type ViewRelationship = {
  id: string
  from: string
  to: string
  description: string
  projected: boolean
  sourceIds: string[]
}

export type View = {
  scope: Scope
  id: string
  title: string
  elements: ViewElement[]
  relationships: ViewRelationship[]
}

export const canDrill = (el: Element | undefined | null): boolean =>
  !!el && el.type === 'Software System' && !el.external

// Opening a Container diagram is gated exactly like its Context (in-scope system).
export const canOpenContainerDiagram = canDrill

// A Component diagram opens only for a container whose parent system is in-scope.
export function canOpenComponentDiagram(model: Model, el: Element | undefined | null): boolean {
  if (!el || el.type !== 'Container') return false
  return canDrill(model.elements.find((e) => e.id === el.parentId))
}

// Canonical breadcrumb stacks (Landscape -> Context -> Container -> Component).
export const contextStack = (systemId: string): Scope[] => [
  { level: 'landscape' },
  { level: 'context', systemId },
]

export const containerStack = (systemId: string): Scope[] => [
  ...contextStack(systemId),
  { level: 'container', systemId },
]

export function componentStack(model: Model, containerId: string): Scope[] | null {
  const container = model.elements.find((e) => e.id === containerId)
  if (!container || !canOpenComponentDiagram(model, container) || !container.parentId) return null
  return [...containerStack(container.parentId), { level: 'component', containerId }]
}

const byId = (model: Model) => new Map(model.elements.map((e) => [e.id, e]))

// Ancestor ids of `el`, nearest first (parent, grandparent, ...).
export function ancestors(model: Model, el: Element): string[] {
  const map = byId(model)
  const out: string[] = []
  let cur = map.get(el.id)
  const seen = new Set<string>()
  while (cur?.parentId && !seen.has(cur.parentId)) {
    seen.add(cur.parentId)
    out.push(cur.parentId)
    cur = map.get(cur.parentId)
  }
  return out
}

export const hasDescendants = (model: Model, id: string): boolean =>
  model.elements.some((e) => e.id !== id && ancestors(model, e).includes(id))

// Representative of `el` at Software System granularity: Person/System are
// themselves; Container/Component lift to their ancestor Software System.
function liftToSystem(model: Model, el: Element): Element | null {
  const map = byId(model)
  let cur: Element | undefined = el
  const seen = new Set<string>()
  while (cur && cur.type !== 'Person' && cur.type !== 'Software System' && cur.parentId && !seen.has(cur.id)) {
    seen.add(cur.id)
    cur = map.get(cur.parentId)
  }
  return cur && (cur.type === 'Person' || cur.type === 'Software System') ? cur : null
}

// Representative at Container granularity: Container/Person/System are themselves;
// Component lifts to its parent Container.
function liftToContainer(model: Model, el: Element): Element | null {
  if (el.type !== 'Component') return el
  return byId(model).get(el.parentId ?? '') ?? null
}

// Project every stored rel through `lift`, drop self-loops/out-of-view, dedupe by lifted pair.
function projectRelationships(
  model: Model,
  memberIds: Set<string>,
  lift: (el: Element) => Element | null,
): ViewRelationship[] {
  const groups = new Map<string, ViewRelationship>()
  for (const r of model.relationships) {
    const f = model.elements.find((e) => e.id === r.from)
    const t = model.elements.find((e) => e.id === r.to)
    if (!f || !t) continue
    const lf = lift(f)
    const lt = lift(t)
    if (!lf || !lt || lf.id === lt.id) continue
    if (!memberIds.has(lf.id) || !memberIds.has(lt.id)) continue
    const projected = lf.id !== r.from || lt.id !== r.to
    const existing = groups.get(`${lf.id}->${lt.id}`)
    if (existing) {
      existing.sourceIds.push(r.id)
      existing.projected = existing.projected || projected
    } else {
      groups.set(`${lf.id}->${lt.id}`, {
        id: r.id, from: lf.id, to: lt.id, description: r.description,
        projected, sourceIds: [r.id],
      })
    }
  }
  return [...groups.values()].map((r) =>
    r.sourceIds.length === 1 && !r.projected ? r : { ...r, id: `lifted:${r.from}->${r.to}` },
  )
}

// Neighbours: far ends (lifted) of rels incident to `insideIds`, excluding lifted-inside/self.
function neighborIdsOf(model: Model, insideIds: Set<string>, lift: (el: Element) => Element | null, primaryIds: Set<string>): Set<string> {
  const out = new Set<string>()
  for (const r of model.relationships) {
    const fromIn = insideIds.has(r.from)
    const toIn = insideIds.has(r.to)
    if (!fromIn && !toIn) continue
    if (fromIn && toIn) continue
    const far = model.elements.find((e) => e.id === (fromIn ? r.to : r.from))
    const lifted = far && lift(far)
    if (lifted && !primaryIds.has(lifted.id)) out.add(lifted.id)
  }
  return out
}

// Deterministic fallback positions for members with no stored layout in this
// diagram, offset by the count of already-positioned members.
function withPositions(
  model: Model,
  id: string,
  members: Element[],
  primaryIds: Set<string>,
  pinnedIds: Set<string> = new Set(),
): ViewElement[] {
  const layout = model.layout[id] ?? {}
  const positioned = members.filter((e) => layout[e.id]).length
  let lacking = 0
  return members.map((element) => {
    const p = layout[element.id]
    const pos = p ?? { x: 40 + ((positioned + lacking) % 3) * 260, y: 40 + Math.floor((positioned + lacking) / 3) * 180 }
    if (!p) lacking++
    return { element, x: pos.x, y: pos.y, primary: primaryIds.has(element.id), pinned: pinnedIds.has(element.id) }
  })
}

// Elements pinned onto a diagram by a stored layout position (see the Include
// control): shown even when no relationship makes them a derived member yet.
// `eligible` restricts to the types/owners sensible at that level.
function pinnedMembers(model: Model, id: string, memberIds: Set<string>, eligible: (el: Element) => boolean): Element[] {
  const layout = model.layout[id] ?? {}
  return model.elements.filter((e) => layout[e.id] && !memberIds.has(e.id) && eligible(e))
}

export function deriveDiagram(model: Model, scope: Scope): View {
  const id = diagramId(scope)
  const map = byId(model)

  if (scope.level === 'landscape') {
    const members = model.elements.filter((e) => e.parentId === null)
    const memberIds = new Set(members.map((e) => e.id))
    // Like Context: lift every flat relationship to its root pair and dedupe.
    const relationships = projectRelationships(model, memberIds, (el) => liftToSystem(model, el))
    return {
      scope, id, title: 'Landscape', relationships,
      elements: withPositions(model, id, members, memberIds),
    }
  }

  if (scope.level === 'context') {
    const system = map.get(scope.systemId)
    const title = system ? `Context Diagram: ${system.name}` : 'Context Diagram'
    if (!canDrill(system)) return { scope, id, title, elements: [], relationships: [] }
    const primary = system!

    const insideIds = new Set([primary.id])
    for (const e of model.elements) if (ancestors(model, e).includes(primary.id)) insideIds.add(e.id)

    // Neighbours: far ends of rels incident to the system or a descendant, lifted.
    // Persons are always shown in Context (related or not) - they are the actors
    // around the system, and hiding an as-yet-unrelated Person loses work in progress.
    const lift = (el: Element) => liftToSystem(model, el)
    const neighborIds = neighborIdsOf(model, insideIds, lift, new Set([primary.id]))
    const members = [
      primary,
      ...model.elements.filter((e) => e.id !== primary.id && (neighborIds.has(e.id) || e.type === 'Person')),
    ]
    const relationships = projectRelationships(model, new Set(members.map((e) => e.id)), lift)
    return {
      scope, id, title, relationships,
      elements: withPositions(model, id, members, new Set([primary.id])),
    }
  }

  if (scope.level === 'container') {
    const system = map.get(scope.systemId)
    const title = system ? `Container Diagram: ${system.name}` : 'Container Diagram'
    if (!canDrill(system)) return { scope, id, title, elements: [], relationships: [] }

    const primary = model.elements.filter((e) => e.type === 'Container' && e.parentId === system!.id)
    const primaryIds = new Set(primary.map((e) => e.id))
    const insideIds = new Set(primaryIds)
    // Neighbours are also discovered from rels incident to the system itself, so
    // external systems related only at system level still show as context here.
    insideIds.add(system!.id)
    for (const e of model.elements) if (e.parentId && primaryIds.has(e.parentId)) insideIds.add(e.id)

    const lift = (el: Element) => liftToContainer(model, el)
    const neighborIds = neighborIdsOf(model, insideIds, lift, primaryIds)
    const derived = [...primary, ...model.elements.filter((e) => neighborIds.has(e.id))]
    // Pinned: Persons/Systems/Containers with a layout position here but no derived
    // membership yet (e.g. an external system to be linked from this diagram).
    const pinned = pinnedMembers(model, id, new Set(derived.map((e) => e.id)), (e) =>
      !insideIds.has(e.id) && (e.type === 'Person' || e.type === 'Software System' || e.type === 'Container'))
    const members = [...derived, ...pinned]
    const relationships = projectRelationships(model, new Set(members.map((e) => e.id)), lift)
    return {
      scope, id, title, relationships,
      elements: withPositions(model, id, members, primaryIds, new Set(pinned.map((e) => e.id))),
    }
  }

  // Component diagram.
  const container = map.get(scope.containerId)
  const title = container ? `Component Diagram: ${container.name}` : 'Component Diagram'
  if (!canOpenComponentDiagram(model, container)) return { scope, id, title, elements: [], relationships: [] }

  const primary = model.elements.filter((e) => e.type === 'Component' && e.parentId === container!.id)
  const primaryIds = new Set(primary.map((e) => e.id))
  const lift = (el: Element): Element | null =>
    el.type === 'Component' && el.parentId !== container!.id ? liftToContainer(model, el) : el
  // Neighbours also discovered from rels incident to the container itself.
  const neighborIds = neighborIdsOf(model, new Set([...primaryIds, container!.id]), lift, primaryIds)
  const derived = [...primary, ...model.elements.filter((e) => neighborIds.has(e.id))]
  // Pinned (as on the Container diagram): Persons/Systems/Containers placed here
  // before any relationship links them. The boundary system/container are excluded.
  const pinned = pinnedMembers(model, id, new Set(derived.map((e) => e.id)), (e) =>
    e.id !== container!.id && e.id !== container!.parentId &&
    (e.type === 'Person' || e.type === 'Software System' || e.type === 'Container'))
  const members = [...derived, ...pinned]
  const relationships = projectRelationships(model, new Set(members.map((e) => e.id)), lift)
  return {
    scope, id, title, relationships,
    elements: withPositions(model, id, members, primaryIds, new Set(pinned.map((e) => e.id))),
  }
}
