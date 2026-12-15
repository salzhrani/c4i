// Self-check for ticket 06 cascade delete + example model. Run: node scripts/check-cascade.mjs
import assert from 'node:assert/strict'
import { emptyModel } from '../src/model/types.ts'
import {
  commitHistory,
  deleteElementCascade,
  initHistory,
  subtreeIds,
  truncateNavForDeletion,
  undoHistory,
} from '../src/model/history.ts'
import { deriveDiagram } from '../src/model/derive.ts'
import { parseModel, serializeModel } from '../src/model/persist.ts'
import { exampleModel } from '../src/model/example.ts'

const el = (id, type, name, extra = {}) => ({ id, type, name, description: '', parentId: null, ...extra })
const m = {
  ...emptyModel(),
  elements: [
    el('p1', 'Person', 'Customer'),
    el('s1', 'Software System', 'Banking'),
    el('s2', 'Software System', 'Payments', { external: true }),
    el('c1', 'Container', 'Web', { parentId: 's1' }),
    el('cDb', 'Container', 'Database', { parentId: 's1', shape: 'datastore' }),
    el('cOther', 'Container', 'Other API', { parentId: 's2' }),
    el('comp1', 'Component', 'Handler', { parentId: 'c1' }),
    el('comp2', 'Component', 'UI', { parentId: 'c1' }),
    el('compDb', 'Component', 'Repository', { parentId: 'cDb' }),
  ],
  relationships: [
    { id: 'r1', from: 'p1', to: 's1', description: 'Uses' },
    { id: 'r2', from: 'c1', to: 's2', description: 'Calls outside' },
    { id: 'r3', from: 'p1', to: 'comp1', description: 'Acts via handler' },
    { id: 'r4', from: 'comp1', to: 'compDb', description: 'Reads' },
    { id: 'r5', from: 'compDb', to: 'cOther', description: 'Syncs' },
    { id: 'r6', from: 'p1', to: 's2', description: 'Unrelated survivor' },
  ],
  layout: {
    landscape: { p1: { x: 0, y: 0 }, s1: { x: 200, y: 0 }, s2: { x: 400, y: 0 } },
    'context:s1': { s1: { x: 200, y: 0 }, p1: { x: 0, y: 0 }, s2: { x: 400, y: 0 } },
    'container:s1': { c1: { x: 0, y: 0 }, cDb: { x: 200, y: 0 }, p1: { x: 0, y: 200 }, s2: { x: 200, y: 200 } },
    'component:c1': { comp1: { x: 0, y: 0 }, comp2: { x: 200, y: 0 }, cDb: { x: 400, y: 0 } },
    'component:cDb': { compDb: { x: 0, y: 0 }, c1: { x: 200, y: 0 } },
  },
}

// --- Subtree closure ---
assert.deepEqual(subtreeIds(m, 's1').sort(), ['c1', 'cDb', 'comp1', 'comp2', 'compDb', 's1'])
assert.deepEqual(subtreeIds(m, 'c1').sort(), ['c1', 'comp1', 'comp2'])
assert.deepEqual(subtreeIds(m, 'comp1'), ['comp1'])
assert.deepEqual(subtreeIds(m, 'ghost'), [])

// --- Delete a system: descendants, incident rels (incl. descendant<->outside), layouts ---
const afterS1 = deleteElementCascade(m, 's1')
assert.deepEqual(afterS1.elements.map((e) => e.id).sort(), ['cOther', 'p1', 's2'])
assert.deepEqual(afterS1.relationships.map((r) => r.id), ['r6']) // r2/r3/r4/r5 all touched the subtree
assert.equal(afterS1.layout['context:s1'], undefined)
assert.equal(afterS1.layout['container:s1'], undefined)
assert.equal(afterS1.layout['component:c1'], undefined)
assert.equal(afterS1.layout['component:cDb'], undefined)
assert.deepEqual(Object.keys(afterS1.layout.landscape).sort(), ['p1', 's2'])
for (const positions of Object.values(afterS1.layout)) assert.ok(Object.keys(positions).length > 0)
assert.deepEqual(parseModel(serializeModel(afterS1)), { ok: true, model: afterS1 })

// --- Delete a container: its components go, sibling branch survives ---
const afterC1 = deleteElementCascade(m, 'c1')
assert.deepEqual(afterC1.elements.map((e) => e.id).sort(), ['cDb', 'cOther', 'compDb', 'p1', 's1', 's2'])
assert.deepEqual(afterC1.relationships.map((r) => r.id).sort(), ['r1', 'r5', 'r6'])
assert.equal(afterC1.layout['component:c1'], undefined)
assert.deepEqual(Object.keys(afterC1.layout['container:s1']).sort(), ['cDb', 'p1', 's2'])
assert.deepEqual(Object.keys(afterC1.layout['component:cDb']).sort(), ['compDb']) // c1 entry pruned, diagram kept

// --- Delete a leaf: only it + incident rels ---
const afterLeaf = deleteElementCascade(m, 'comp1')
assert.deepEqual(afterLeaf.elements.map((e) => e.id).sort(), ['c1', 'cDb', 'cOther', 'comp2', 'compDb', 'p1', 's1', 's2'])
assert.deepEqual(afterLeaf.relationships.map((r) => r.id).sort(), ['r1', 'r2', 'r5', 'r6'])
assert.deepEqual(Object.keys(afterLeaf.layout['component:c1']).sort(), ['cDb', 'comp2'])

// --- Unknown id is a no-op ---
assert.equal(deleteElementCascade(m, 'ghost'), m)

// --- Undoable as one transaction (history snapshot restores everything) ---
let h = initHistory(m)
h = commitHistory(h, deleteElementCascade(h.model, 's1'))
assert.equal(h.past.length, 1)
assert.equal(h.model.elements.some((e) => e.id === 's1'), false)
h = undoHistory(h)
assert.deepEqual(h.model, m)

// --- Nav stack truncates to nearest surviving ancestor ---
const stack = [
  { level: 'landscape' },
  { level: 'context', systemId: 's1' },
  { level: 'container', systemId: 's1' },
  { level: 'component', containerId: 'c1' },
]
assert.deepEqual(truncateNavForDeletion(stack, new Set(subtreeIds(m, 's1'))), [{ level: 'landscape' }])
assert.deepEqual(truncateNavForDeletion(stack, new Set(subtreeIds(m, 'c1'))), stack.slice(0, 3))
assert.deepEqual(truncateNavForDeletion(stack, new Set(subtreeIds(m, 'comp1'))), stack)

// --- Example model: valid round-trip, full Landscape->Component path, authored layouts ---
const ex = exampleModel()
assert.deepEqual(parseModel(serializeModel(ex)), { ok: true, model: ex })
assert.ok(ex.elements.some((e) => e.type === 'Person'))
assert.ok(ex.elements.some((e) => e.type === 'Software System' && !e.external))
assert.ok(ex.elements.some((e) => e.type === 'Software System' && e.external))
assert.ok(ex.elements.some((e) => e.type === 'Container' && e.shape === 'datastore'))
assert.ok(ex.elements.some((e) => e.type === 'Container' && e.shape === 'queue'))
assert.ok(ex.elements.filter((e) => e.type === 'Component').length >= 3)
const byId = new Map(ex.elements.map((e) => [e.id, e]))
assert.ok(ex.relationships.some((r) => byId.get(r.from).parentId === null && byId.get(r.to).parentId === null))
assert.ok(ex.relationships.some((r) => byId.get(r.to)?.type === 'Component'))

const scopes = [
  { level: 'landscape' },
  { level: 'context', systemId: 's1' },
  { level: 'container', systemId: 's1' },
  { level: 'component', containerId: 'api' },
  { level: 'component', containerId: 'web' },
]
for (const scope of scopes) {
  const view = deriveDiagram(ex, scope)
  assert.ok(view.elements.length > 0, `${view.id} should render elements`)
  const spots = new Set()
  for (const v of view.elements) {
    const laid = ex.layout[view.id]?.[v.element.id]
    assert.ok(laid, `${view.id}:${v.element.id} needs an authored layout position`)
    const spot = `${laid.x},${laid.y}`
    assert.ok(!spots.has(spot), `${view.id} has overlapping positions at ${spot}`)
    spots.add(spot)
  }
}
assert.deepEqual(
  deriveDiagram(ex, { level: 'landscape' }).elements.map((v) => v.element.id).sort(),
  ['p1', 's1', 's2', 's3'],
)
assert.deepEqual(
  deriveDiagram(ex, { level: 'container', systemId: 's1' }).elements.filter((v) => v.primary).map((v) => v.element.id),
  ['web', 'api', 'db', 'mq'],
)
assert.ok(deriveDiagram(ex, { level: 'component', containerId: 'api' }).elements.filter((v) => v.primary).length >= 3)

// Loading the example goes through history like any commit (undo restores the prior model).
let h2 = initHistory(emptyModel())
h2 = commitHistory(h2, ex)
assert.equal(h2.model, ex)
h2 = undoHistory(h2)
assert.equal(h2.model.elements.length, 0)

console.log('cascade check ok')
