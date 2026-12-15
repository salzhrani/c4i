// Self-check for ticket 04 external flag + Context derivation. Run: node scripts/check-diagrams.mjs
import assert from 'node:assert/strict'
import { emptyModel } from '../src/model/types.ts'
import { deriveDiagram, canDrill, hasDescendants } from '../src/model/derive.ts'
import { commitHistory, initHistory, moveElement, undoHistory, updateElement, updateRelationship } from '../src/model/history.ts'

const el = (id, type, name, extra = {}) => ({ id, type, name, description: '', parentId: null, ...extra })
const m = {
  ...emptyModel(),
  elements: [
    el('p1', 'Person', 'Customer'),
    el('s1', 'Software System', 'Banking'),
    el('s2', 'Software System', 'Payments', { external: true }),
    el('s3', 'Software System', 'Other'),
    el('p2', 'Person', 'Stranger'),
    el('c1', 'Container', 'Web', { parentId: 's1' }),
    el('c2', 'Container', 'Ledger', { parentId: 's2' }),
  ],
  relationships: [
    { id: 'r1', from: 'p1', to: 's1', description: 'Uses' },
    { id: 'r2', from: 'c1', to: 's2', description: 'Calls' },
    { id: 'r3', from: 's3', to: 'c1', description: 'Feeds' },
    { id: 'r4', from: 'p1', to: 's3', description: 'Also uses' },
    { id: 'r5', from: 'p2', to: 's3', description: 'Unrelated' },
    { id: 'r6', from: 'c1', to: 'c2', description: 'Settles via' },
    { id: 'r7', from: 's2', to: 's1', description: 'Reports to' },
  ],
  layout: { landscape: { s1: { x: 999, y: 999 } } },
}

// Landscape: all roots, only exact root-root rels (no lifting).
const land = deriveDiagram(m, { level: 'landscape' })
assert.equal(land.id, 'landscape')
assert.deepEqual(land.elements.map((e) => e.element.id).sort(), ['p1', 'p2', 's1', 's2', 's3'])
assert.deepEqual(land.relationships.map((r) => r.id).sort(), ['r1', 'r4', 'r5', 'r7'])
assert.equal(land.elements.find((e) => e.element.id === 's1').x, 999)

// Context(s1): s1 + neighbours via rels incident to s1/descendants, far ends lifted to system level.
const ctx = deriveDiagram(m, { level: 'context', systemId: 's1' })
assert.equal(ctx.id, 'context:s1')
assert.deepEqual(ctx.elements.map((e) => e.element.id), ['s1', 'p1', 's2', 's3']) // p2/c1/c2 excluded
assert.equal(ctx.elements[0].primary, true)

// Lifted/projected rels: deduped by lifted pair, first description kept, sources tracked.
const byPair = Object.fromEntries(ctx.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(Object.keys(byPair).sort(), ['p1->s1', 'p1->s3', 's1->s2', 's2->s1', 's3->s1'])
assert.deepEqual(byPair['s1->s2'].sourceIds, ['r2', 'r6'])
assert.equal(byPair['s1->s2'].description, 'Calls')
assert.equal(byPair['s1->s2'].projected, true)
assert.equal(byPair['p1->s1'].projected, false)
assert.equal(byPair['p1->s1'].id, 'r1')
assert.deepEqual(byPair['s3->s1'].sourceIds, ['r3']) // s3->c1 lifted, single source stays editable

// Editing the underlying flat rel is reflected in the projected edge.
const m2 = updateRelationship(m, 'r3', { description: 'Feeds daily' })
assert.equal(deriveDiagram(m2, { level: 'context', systemId: 's1' }).relationships.find((r) => r.from === 's3').description, 'Feeds daily')

// External / non-system cannot be drilled; deriving an external context yields nothing.
assert.equal(canDrill(m.elements.find((e) => e.id === 's1')), true)
assert.equal(canDrill(m.elements.find((e) => e.id === 's2')), false)
assert.equal(canDrill(m.elements.find((e) => e.id === 'p1')), false)
assert.equal(canDrill(undefined), false)
assert.deepEqual(deriveDiagram(m, { level: 'context', systemId: 's2' }).elements, [])

// Layout independence: fallback in Context ignores Landscape pos; moving in one leaves the other.
assert.notEqual(ctx.elements[0].x, 999)
const m3 = moveElement(m, 'context:s1', 's1', { x: 10, y: 20 })
assert.deepEqual(
  (({ x, y }) => ({ x, y }))(deriveDiagram(m3, { level: 'context', systemId: 's1' }).elements[0]),
  { x: 10, y: 20 },
)
assert.equal(deriveDiagram(m3, { level: 'landscape' }).elements.find((e) => e.element.id === 's1').x, 999)
const m4 = moveElement(m3, 'landscape', 's1', { x: 1, y: 2 })
assert.equal(deriveDiagram(m4, { level: 'context', systemId: 's1' }).elements[0].x, 10)

// Deterministic fallback: repeat derivation equal, late neighbour appends after positioned members.
assert.deepEqual(deriveDiagram(m, { level: 'context', systemId: 's1' }), deriveDiagram(m, { level: 'context', systemId: 's1' }))

// External toggle: real update, undoable single step, no-op when unchanged.
assert.equal(hasDescendants(m, 's1'), true) // c1 under s1
assert.equal(hasDescendants(m, 's3'), false)
let h = initHistory(m)
h = commitHistory(h, updateElement(h.model, 's3', { external: true }))
assert.equal(h.model.elements.find((e) => e.id === 's3').external, true)
assert.equal(h.past.length, 1)
assert.equal(updateElement(h.model, 's3', { external: true }), h.model)
h = undoHistory(h)
assert.equal(h.model.elements.find((e) => e.id === 's3').external, undefined)

console.log('diagrams check ok')
