import { diagramId, type Element, type Model, type Scope } from './types.ts'

export type ViewElement = { element: Element; x: number; y: number; primary: boolean }

// A relationship as shown on a diagram. `sourceIds` are the stored flat
// relationships it came from: 1 for an exact (or single-source lifted) edge,
// >1 when several flat rels collapsed onto the same shown pair (display-only).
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

// Deterministic fallback positions for members with no stored layout in this
// diagram, offset by the count of already-positioned members.
function withPositions(model: Model, id: string, members: Element[], primaryIds: Set<string>): ViewElement[] {
  const layout = model.layout[id] ?? {}
  const positioned = members.filter((e) => layout[e.id]).length
  let lacking = 0
  return members.map((element) => {
    const p = layout[element.id]
    const pos = p ?? { x: 40 + ((positioned + lacking) % 3) * 260, y: 40 + Math.floor((positioned + lacking) / 3) * 180 }
    if (!p) lacking++
    return { element, x: pos.x, y: pos.y, primary: primaryIds.has(element.id) }
  })
}

export function deriveDiagram(model: Model, scope: Scope): View {
  const id = diagramId(scope)
  const map = byId(model)

  if (scope.level === 'landscape') {
    const members = model.elements.filter((e) => e.parentId === null)
    const memberIds = new Set(members.map((e) => e.id))
    const relationships: ViewRelationship[] = model.relationships
      .filter((r) => memberIds.has(r.from) && memberIds.has(r.to))
      .map((r) => ({ id: r.id, from: r.from, to: r.to, description: r.description, projected: false, sourceIds: [r.id] }))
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
    const neighborIds = new Set<string>()
    for (const r of model.relationships) {
      const fromIn = insideIds.has(r.from)
      const toIn = insideIds.has(r.to)
      if (!fromIn && !toIn) continue
      const far = map.get(fromIn ? r.to : r.from)
      const lifted = far && liftToSystem(model, far)
      if (lifted && lifted.id !== primary.id) neighborIds.add(lifted.id)
    }
    const members = [primary, ...model.elements.filter((e) => neighborIds.has(e.id))]
    const memberIds = new Set(members.map((e) => e.id))

    // Project every rel (lift both ends, drop self-loops/out-of-view), dedupe by lifted pair.
    const groups = new Map<string, ViewRelationship>()
    for (const r of model.relationships) {
      const f = map.get(r.from)
      const t = map.get(r.to)
      if (!f || !t) continue
      const lf = liftToSystem(model, f)
      const lt = liftToSystem(model, t)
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
    const relationships = [...groups.values()].map((r) =>
      r.sourceIds.length === 1 && !r.projected ? r : { ...r, id: `lifted:${r.from}->${r.to}` },
    )
    return {
      scope, id, title, relationships,
      elements: withPositions(model, id, members, new Set([primary.id])),
    }
  }

  // Container/Component levels arrive in ticket 05.
  return { scope, id, title: scope.level === 'container' ? 'Container Diagram' : 'Component Diagram', elements: [], relationships: [] }
}
