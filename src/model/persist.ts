import { emptyModel, type Element, type Model, type Relationship } from './types.ts'

export const DRAFT_KEY = 'c4i:draft:v1'

const ELEMENT_TYPES = new Set(['Person', 'Software System', 'Container', 'Component'])
const SHAPES = new Set(['box', 'datastore', 'queue'])

export const slugify = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'untitled-model'

export const serializeModel = (model: Model): string => JSON.stringify(model, null, 2)

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

type Result = { ok: true; model: Model } | { ok: false; error: string }
const fail = (error: string): Result => ({ ok: false, error })

export function parseModel(text: string): Result {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return fail('Not valid JSON.')
  }
  if (!isRecord(raw)) return fail('Model must be a JSON object.')
  if (raw.version !== 1) return fail('Unsupported model version (expected 1).')
  if (typeof raw.name !== 'string' || !raw.name) return fail('Model name must be a non-empty string.')
  if (!Array.isArray(raw.elements)) return fail('Model elements must be an array.')
  if (!Array.isArray(raw.relationships)) return fail('Model relationships must be an array.')
  if (!isRecord(raw.layout)) return fail('Model layout must be an object.')

  const ids = new Set<string>()
  const elements: Element[] = []
  for (const [i, e] of raw.elements.entries()) {
    if (!isRecord(e)) return fail(`Element ${i} must be an object.`)
    if (typeof e.id !== 'string' || !e.id || e.id === '__proto__') return fail(`Element ${i} needs a non-empty id.`)
    if (ids.has(e.id)) return fail(`Duplicate id "${e.id}".`)
    ids.add(e.id)
    if (typeof e.type !== 'string' || !ELEMENT_TYPES.has(e.type)) return fail(`Element "${e.id}" has an invalid type.`)
    if (typeof e.name !== 'string' || !e.name) return fail(`Element "${e.id}" needs a non-empty name.`)
    if (typeof e.description !== 'string') return fail(`Element "${e.id}" needs a description string.`)
    if (!(typeof e.parentId === 'string' || e.parentId === null)) return fail(`Element "${e.id}" needs a parentId string or null.`)
    if (e.technology !== undefined && typeof e.technology !== 'string') return fail(`Element "${e.id}" technology must be a string.`)
    if (e.external !== undefined && typeof e.external !== 'boolean') return fail(`Element "${e.id}" external must be a boolean.`)
    if (e.shape !== undefined && (typeof e.shape !== 'string' || !SHAPES.has(e.shape))) return fail(`Element "${e.id}" has an invalid shape.`)
    if (e.shape !== undefined && e.type !== 'Container') return fail(`Element "${e.id}" shape is only allowed on a Container.`)
    if (e.external !== undefined && e.type !== 'Software System') return fail(`Element "${e.id}" external is only allowed on a Software System.`)
    if (e.technology !== undefined && e.type !== 'Container' && e.type !== 'Component') return fail(`Element "${e.id}" technology is only allowed on a Container or Component.`)
    elements.push({
      id: e.id,
      type: e.type as Element['type'],
      name: e.name,
      description: e.description,
      ...(typeof e.technology === 'string' ? { technology: e.technology } : {}),
      ...(typeof e.external === 'boolean' ? { external: e.external } : {}),
      ...(typeof e.shape === 'string' ? { shape: e.shape as Element['shape'] } : {}),
      parentId: e.parentId as string | null,
    })
  }

  const byId = new Map(elements.map((e) => [e.id, e]))
  for (const el of elements) {
    if (el.type === 'Person' || el.type === 'Software System') {
      if (el.parentId !== null) return fail(`${el.type} "${el.id}" must have parentId null.`)
    } else if (el.type === 'Container') {
      if (byId.get(el.parentId ?? '')?.type !== 'Software System')
        return fail(`Container "${el.id}" parent must be a Software System.`)
    } else if (byId.get(el.parentId ?? '')?.type !== 'Container') {
      return fail(`Component "${el.id}" parent must be a Container.`)
    }
  }

  const relationships: Relationship[] = []
  const directedPairs = new Set<string>()
  for (const [i, r] of raw.relationships.entries()) {
    if (!isRecord(r)) return fail(`Relationship ${i} must be an object.`)
    if (typeof r.id !== 'string' || !r.id || r.id === '__proto__') return fail(`Relationship ${i} needs a non-empty id.`)
    if (ids.has(r.id)) return fail(`Duplicate id "${r.id}".`)
    ids.add(r.id)
    if (typeof r.from !== 'string' || typeof r.to !== 'string') return fail(`Relationship "${r.id}" needs from/to ids.`)
    if (!byId.has(r.from) || !byId.has(r.to)) return fail(`Relationship "${r.id}" references a missing element.`)
    if (r.from === r.to) return fail(`Relationship "${r.id}" cannot link an element to itself.`)
    if (typeof r.description !== 'string') return fail(`Relationship "${r.id}" needs a description string.`)
    const pair = JSON.stringify([r.from, r.to])
    if (directedPairs.has(pair)) return fail(`Duplicate directed relationship "${r.from}" -> "${r.to}".`)
    directedPairs.add(pair)
    relationships.push({ id: r.id, from: r.from, to: r.to, description: r.description })
  }

  const layout: Model['layout'] = {}
  for (const [diagram, positions] of Object.entries(raw.layout)) {
    // Diagram keys must be ones the app generates: 'landscape', 'context:<systemId>',
    // 'container:<systemId>', or 'component:<containerId>' for an existing owner.
    // (Also rejects '__proto__' etc., whose assignment would corrupt the object.)
    const scoped = /^(context|container|component):(.+)$/.exec(diagram)
    if (diagram !== 'landscape') {
      const owner = scoped ? byId.get(scoped[2]) : undefined
      const ownerOk = scoped && (scoped[1] === 'component' ? owner?.type === 'Container' : owner?.type === 'Software System')
      if (!ownerOk) return fail(`Layout "${diagram}" is not a known diagram.`)
    }
    if (!isRecord(positions)) return fail(`Layout "${diagram}" must be an object.`)
    layout[diagram] = {}
    for (const [elementId, pos] of Object.entries(positions)) {
      if (!byId.has(elementId)) return fail(`Layout "${diagram}" references missing element "${elementId}".`)
      if (!isRecord(pos) || typeof pos.x !== 'number' || typeof pos.y !== 'number' || !Number.isFinite(pos.x) || !Number.isFinite(pos.y))
        return fail(`Layout "${diagram}" position for "${elementId}" must have numeric x/y.`)
      layout[diagram][elementId] = { x: pos.x, y: pos.y }
    }
  }

  return { ok: true, model: { version: 1, name: raw.name, elements, relationships, layout } }
}

export function loadDraft(): Model {
  try {
    const text = localStorage.getItem(DRAFT_KEY)
    if (!text) return emptyModel()
    const parsed = parseModel(text)
    return parsed.ok ? parsed.model : emptyModel()
  } catch {
    return emptyModel()
  }
}

export function saveDraft(model: Model): void {
  try {
    localStorage.setItem(DRAFT_KEY, serializeModel(model))
  } catch {
    // Private mode / quota: draft is best-effort only.
  }
}

export function downloadModel(model: Model): void {
  const blob = new Blob([serializeModel(model)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slugify(model.name)}.c4i.json`
  a.click()
  URL.revokeObjectURL(url)
}
