// Self-check for ticket 04 external flag + Context derivation. Run: node scripts/check-diagrams.mjs
import assert from 'node:assert/strict'
import { emptyModel } from '../src/model/types.ts'
import { deriveDiagram, canDrill, canOpenComponentDiagram, componentStack, containerStack, hasDescendants } from '../src/model/derive.ts'
import { addScopedElement, commitHistory, initHistory, moveElement, removeLayoutPosition, undoHistory, updateElement, updateRelationship } from '../src/model/history.ts'
import { parseModel, serializeModel } from '../src/model/persist.ts'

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
    el('cDb', 'Container', 'Database', { parentId: 's1', shape: 'datastore', technology: 'Postgres' }),
    el('c3', 'Container', 'Other API', { parentId: 's3' }),
    el('comp1', 'Component', 'Handler', { parentId: 'c1', technology: 'Java' }),
    el('comp2', 'Component', 'UI', { parentId: 'c1' }),
    el('compDb', 'Component', 'Repository', { parentId: 'cDb' }),
    el('compOther', 'Component', 'External Comp', { parentId: 'c2' }),
    el('comp3', 'Component', 'Other Comp', { parentId: 'c3' }),
  ],
  relationships: [
    { id: 'r1', from: 'p1', to: 's1', description: 'Uses' },
    { id: 'r2', from: 'c1', to: 's2', description: 'Calls' },
    { id: 'r3', from: 's3', to: 'c1', description: 'Feeds' },
    { id: 'r4', from: 'p1', to: 's3', description: 'Also uses' },
    { id: 'r5', from: 'p2', to: 's3', description: 'Unrelated' },
    { id: 'r6', from: 'c1', to: 'c2', description: 'Settles via' },
    { id: 'r7', from: 's2', to: 's1', description: 'Reports to' },
    { id: 'r8', from: 'p1', to: 'comp1', description: 'Acts via handler' },
    { id: 'r9', from: 'comp1', to: 'comp2', description: 'Renders' },
    { id: 'r10', from: 'comp1', to: 'cDb', description: 'Reads' },
    { id: 'r11', from: 'compDb', to: 'compOther', description: 'Syncs' },
    { id: 'r12', from: 's3', to: 'comp1', description: 'Drives handler' },
    { id: 'r13', from: 'comp2', to: 's2', description: 'Posts to' },
  ],
  layout: { landscape: { s1: { x: 999, y: 999 } } },
}

// Landscape: all roots; flat rels lifted to root pairs and deduped (like Context).
const land = deriveDiagram(m, { level: 'landscape' })
assert.equal(land.id, 'landscape')
assert.deepEqual(land.elements.map((e) => e.element.id).sort(), ['p1', 'p2', 's1', 's2', 's3'])
assert.deepEqual(land.relationships.map((r) => r.id).sort(), ['lifted:p1->s1', 'lifted:s1->s2', 'lifted:s3->s1', 'r4', 'r5', 'r7'])
const landByPair = Object.fromEntries(land.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(landByPair['p1->s1'].sourceIds, ['r1', 'r8']) // r8 p1->comp1 lifts to p1->s1
assert.deepEqual(landByPair['s1->s2'].sourceIds, ['r2', 'r6', 'r11', 'r13']) // container/component rels lift to s1->s2
assert.deepEqual(landByPair['s3->s1'].sourceIds, ['r3', 'r12'])
assert.equal(land.relationships.some((r) => r.from === 's1' && r.to === 's1'), false) // internal rels collapse/drop
assert.equal(landByPair['p1->s3'].id, 'r4') // single exact rel keeps its id
assert.equal(land.elements.find((e) => e.element.id === 's1').x, 999)

// Context(s1): s1 + neighbours via rels incident to s1/descendants, far ends lifted to system level.
const ctx = deriveDiagram(m, { level: 'context', systemId: 's1' })
assert.equal(ctx.id, 'context:s1')
// All Persons show in Context even when unrelated (p2 'Stranger'); c1/c2 (descendants) excluded.
assert.deepEqual(ctx.elements.map((e) => e.element.id), ['s1', 'p1', 's2', 's3', 'p2'])
assert.equal(ctx.elements[0].primary, true)

// Lifted/projected rels: deduped by lifted pair, first description kept, sources tracked.
const byPair = Object.fromEntries(ctx.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(Object.keys(byPair).sort(), ['p1->s1', 'p1->s3', 'p2->s3', 's1->s2', 's2->s1', 's3->s1']) // p2->s3 now projects since p2 is shown
assert.deepEqual(byPair['s1->s2'].sourceIds, ['r2', 'r6', 'r11', 'r13'])
assert.equal(byPair['s1->s2'].description, 'Calls')
assert.equal(byPair['s1->s2'].projected, true)
assert.deepEqual(byPair['p1->s1'].sourceIds, ['r1', 'r8']) // exact rel now shares its pair with a lifted rel
assert.equal(byPair['p1->s1'].projected, true)
assert.equal(byPair['p1->s1'].id, 'lifted:p1->s1')
assert.deepEqual(byPair['s3->s1'].sourceIds, ['r3', 'r12']) // s3->c1 and s3->comp1 both lift to s3->s1

// Editing the underlying flat rel is reflected in the projected relationship.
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
assert.equal(hasDescendants(m, 's3'), true) // c3 under s3
assert.equal(hasDescendants(m, 'p2'), false)
let h = initHistory(m)
h = commitHistory(h, updateElement(h.model, 's3', { external: true }))
assert.equal(h.model.elements.find((e) => e.id === 's3').external, true)
assert.equal(h.past.length, 1)
assert.equal(updateElement(h.model, 's3', { external: true }), h.model)
h = undoHistory(h)
assert.equal(h.model.elements.find((e) => e.id === 's3').external, undefined)

// External with descendants: allowed at model level; not drilled, descendants remain in the tree.
const mExt = updateElement(m, 's1', { external: true })
assert.equal(mExt.elements.find((e) => e.id === 's1').external, true)
assert.equal(canDrill(mExt.elements.find((e) => e.id === 's1')), false)
assert.deepEqual(deriveDiagram(mExt, { level: 'context', systemId: 's1' }).elements, [])
assert.ok(mExt.elements.some((e) => e.id === 'c1' && e.parentId === 's1'))
assert.ok(deriveDiagram(mExt, { level: 'landscape' }).elements.some((e) => e.element.id === 's1'))
assert.deepEqual(parseModel(serializeModel(mExt)), { ok: true, model: mExt })

// --- Ticket 05: Container diagram (containers of S + cross-boundary neighbours lifted) ---
const cont = deriveDiagram(m, { level: 'container', systemId: 's1' })
assert.equal(cont.id, 'container:s1')
assert.equal(cont.title, 'Container Diagram: Banking')
assert.deepEqual(cont.elements.map((e) => e.element.id).sort(), ['c1', 'c2', 'cDb', 'p1', 's2', 's3'])
assert.deepEqual(cont.elements.filter((e) => e.primary).map((e) => e.element.id), ['c1', 'cDb']) // p1/s2/s3/c2 are neighbours
const contByPair = Object.fromEntries(cont.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(Object.keys(contByPair).sort(), ['c1->c2', 'c1->cDb', 'c1->s2', 'cDb->c2', 'p1->c1', 'p1->s3', 's3->c1'])
assert.deepEqual(contByPair['p1->c1'].sourceIds, ['r8']) // p1->comp1 lifted to its container
assert.equal(contByPair['p1->c1'].projected, true)
assert.deepEqual(contByPair['s3->c1'].sourceIds, ['r3', 'r12'])
assert.deepEqual(contByPair['c1->s2'].sourceIds, ['r2', 'r13'])
assert.equal(contByPair['c1->s2'].projected, true)
assert.equal(contByPair['cDb->c2'].description, 'Syncs') // compDb->compOther lifted at container granularity
assert.equal(contByPair['c1->c2'].projected, false)
// Internal comp1->comp2 collapses to c1->c1 and is dropped; s1 itself is not a member.
assert.equal(cont.relationships.some((r) => r.from === 'c1' && r.to === 'c1'), false)
assert.equal(cont.elements.some((e) => e.element.id === 's1' || e.element.id === 'comp1'), false)

// --- Ticket 05: Component diagram (components of C + neighbours; far components lift to their container) ---
const comp = deriveDiagram(m, { level: 'component', containerId: 'c1' })
assert.equal(comp.id, 'component:c1')
assert.equal(comp.title, 'Component Diagram: Web')
// c2 joins via a rel incident to the container itself (c1 -> compOther lifts to c2).
assert.deepEqual(comp.elements.map((e) => e.element.id).sort(), ['c2', 'cDb', 'comp1', 'comp2', 'p1', 's2', 's3'])
assert.deepEqual(comp.elements.filter((e) => e.primary).map((e) => e.element.id), ['comp1', 'comp2'])
const compByPair = Object.fromEntries(comp.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(Object.keys(compByPair).sort(), ['cDb->c2', 'comp1->cDb', 'comp1->comp2', 'comp2->s2', 'p1->comp1', 'p1->s3', 's3->comp1'])
assert.equal(compByPair['p1->comp1'].projected, false) // p1->comp1 is exact at this level
assert.equal(compByPair['comp1->comp2'].projected, false)

// Cross-boundary component neighbour lifts to its container.
const compDbView = deriveDiagram(m, { level: 'component', containerId: 'cDb' })
// c1 joins via rels incident to cDb (comp1->cDb lifts comp1 to its container c1).
assert.deepEqual(compDbView.elements.map((e) => e.element.id), ['compDb', 'c1', 'c2'])
assert.deepEqual(compDbView.relationships.map((r) => [`${r.from}->${r.to}`, r.sourceIds, r.projected]), [['c1->c2', ['r6'], false], ['compDb->c2', ['r11'], true]])

// Pinned inclusion: a layout position on container:s1 / component:c1 shows an otherwise
// unrelated Person (p2) on that diagram, flagged pinned; removing the position unpins it.
const pinnedM = moveElement(m, 'container:s1', 'p2', { x: 900, y: 40 })
const pinnedCont = deriveDiagram(pinnedM, { level: 'container', systemId: 's1' })
const pinnedP2 = pinnedCont.elements.find((e) => e.element.id === 'p2')
assert.ok(pinnedP2 && pinnedP2.pinned && !pinnedP2.primary, 'p2 pinned on container diagram')
assert.equal(pinnedP2.x, 900)
const unpinned = deriveDiagram(removeLayoutPosition(pinnedM, 'container:s1', 'p2'), { level: 'container', systemId: 's1' })
assert.equal(unpinned.elements.some((e) => e.element.id === 'p2'), false)
const pinnedComp = deriveDiagram(moveElement(m, 'component:c1', 'p2', { x: 900, y: 40 }), { level: 'component', containerId: 'c1' })
assert.equal(pinnedComp.elements.find((e) => e.element.id === 'p2')?.pinned, true)
// Derived members are never flagged pinned, and the boundary owner cannot be pinned in.
assert.ok(pinnedCont.elements.filter((e) => e.primary).every((e) => !e.pinned))
assert.equal(pinnedCont.elements.some((e) => e.element.id === 's1'), false)

// Guards: external system has no Container diagram; non-container/missing has no Component diagram.
assert.deepEqual(deriveDiagram(m, { level: 'container', systemId: 's2' }).elements, [])
assert.deepEqual(deriveDiagram(m, { level: 'component', containerId: 's1' }).elements, [])
assert.deepEqual(deriveDiagram(m, { level: 'component', containerId: 'ghost' }).elements, [])
assert.equal(canOpenComponentDiagram(m, m.elements.find((e) => e.id === 'c1')), true)
assert.equal(canOpenComponentDiagram(m, m.elements.find((e) => e.id === 'c2')), false) // parent s2 is external
assert.equal(canOpenComponentDiagram(m, m.elements.find((e) => e.id === 'comp1')), false)
assert.equal(canOpenComponentDiagram(m, undefined), false)

// Breadcrumb stack: Landscape -> Context -> Container -> Component, truncatable at any depth.
assert.deepEqual(containerStack('s1').map((s) => s.level), ['landscape', 'context', 'container'])
const fullStack = componentStack(m, 'c1')
assert.deepEqual(fullStack.map((s) => s.level), ['landscape', 'context', 'container', 'component'])
assert.deepEqual(fullStack.slice(0, 2).map((s) => s.level), ['landscape', 'context'])
assert.equal(componentStack(m, 'ghost'), null)
const cont2 = moveElement(m, 'container:s1', 'c1', { x: 7, y: 8 })
assert.deepEqual((({ x, y }) => ({ x, y }))(deriveDiagram(cont2, { level: 'container', systemId: 's1' }).elements.find((e) => e.element.id === 'c1')), { x: 7, y: 8 })
assert.notDeepEqual((({ x, y }) => ({ x, y }))(deriveDiagram(cont2, { level: 'landscape' }).elements.find((e) => e.element.id === 'p1')), { x: 7, y: 8 })

// Scoped adds place the element in its primary diagram's layout with the right parent.
const mAddC = addScopedElement(m, { id: 'cNew', type: 'Container', name: 'Queue', description: '', shape: 'queue', parentId: 's1' }, { level: 'container', systemId: 's1' })
assert.equal(mAddC.elements.find((e) => e.id === 'cNew').parentId, 's1')
assert.ok(mAddC.layout['container:s1'].cNew)
assert.equal(deriveDiagram(mAddC, { level: 'container', systemId: 's1' }).elements.some((e) => e.element.id === 'cNew' && e.primary), true)
const mAddComp = addScopedElement(m, { id: 'compNew', type: 'Component', name: 'Svc', description: '', parentId: 'c1' }, { level: 'component', containerId: 'c1' })
assert.ok(mAddComp.layout['component:c1'].compNew)
assert.equal(deriveDiagram(mAddComp, { level: 'component', containerId: 'c1' }).elements.some((e) => e.element.id === 'compNew' && e.primary), true)

// Shape + technology edits persist, round-trip, and undo as one step.
let hs = initHistory(mAddC)
hs = commitHistory(hs, updateElement(hs.model, 'c1', { shape: 'queue', technology: 'Kafka' }))
assert.equal(hs.model.elements.find((e) => e.id === 'c1').shape, 'queue')
assert.equal(updateElement(hs.model, 'c1', { shape: 'queue', technology: 'Kafka' }), hs.model) // no-op when unchanged
assert.deepEqual(parseModel(serializeModel(hs.model)), { ok: true, model: hs.model })
hs = undoHistory(hs)
assert.equal(hs.model.elements.find((e) => e.id === 'c1').shape, undefined)
const mShape = updateElement(m, 'cDb', { shape: 'box' })
assert.deepEqual(parseModel(serializeModel(mShape)), { ok: true, model: mShape })

console.log('diagrams check ok')
