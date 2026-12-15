// Self-check for ticket 01 persistence logic. Run: node scripts/check-persist.mjs
import assert from 'node:assert/strict'
import { emptyModel } from '../src/model/types.ts'
import { loadDraft, parseModel, saveDraft, serializeModel, slugify } from '../src/model/persist.ts'

const empty = emptyModel()
assert.deepEqual(parseModel(serializeModel(empty)), { ok: true, model: empty })

const model = {
  version: 1,
  name: 'Internet Banking',
  elements: [
    { id: 'p1', type: 'Person', name: 'Customer', description: 'Uses it', parentId: null },
    { id: 's1', type: 'Software System', name: 'Banking', description: '', parentId: null },
    { id: 'c1', type: 'Container', name: 'DB', description: 'Stores', technology: 'Postgres', shape: 'datastore', parentId: 's1' },
  ],
  relationships: [{ id: 'r1', from: 'p1', to: 's1', description: 'Uses' }],
  layout: { landscape: { p1: { x: 40, y: 80 } } },
}
assert.deepEqual(parseModel(serializeModel(model)), { ok: true, model })

assert.equal(parseModel('{"version":2}').ok, false)
assert.equal(parseModel('not json').ok, false)
assert.equal(parseModel(JSON.stringify({ ...model, elements: [{ ...model.elements[2], parentId: 'nope' }] })).ok, false)
assert.equal(parseModel(JSON.stringify({ ...model, relationships: [{ id: 'r9', from: 'p1', to: 'ghost', description: '' }] })).ok, false)
// Shape/external/technology restricted to applicable element types; duplicate directed pair rejected.
const withEl = (el) => JSON.stringify({ ...model, elements: [...model.elements.slice(0, 2), el], relationships: [] })
assert.equal(parseModel(withEl({ id: 'p9', type: 'Person', name: 'X', description: '', shape: 'box', parentId: null })).ok, false) // shape on Person
assert.equal(parseModel(withEl({ ...model.elements[2], type: 'Person', parentId: null, shape: 'datastore', external: true })).ok, false)
assert.equal(parseModel(withEl({ id: 'c9', type: 'Container', name: 'X', description: '', external: true, parentId: 's1' })).ok, false) // external on Container
assert.equal(parseModel(withEl({ id: 'p9', type: 'Person', name: 'X', description: '', technology: 'React', parentId: null })).ok, false) // technology on Person
assert.equal(parseModel(withEl({ id: 's9', type: 'Software System', name: 'X', description: '', technology: 'React', parentId: null })).ok, false) // technology on System
assert.equal(
  parseModel(JSON.stringify({ ...model, relationships: [...model.relationships, { id: 'r2', from: 'p1', to: 's1', description: 'Again' }] })).ok,
  false,
) // duplicate directed (from,to) pair
assert.equal(
  parseModel(JSON.stringify({ ...model, relationships: [...model.relationships, { id: 'r2', from: 's1', to: 'p1', description: 'Reverse ok' }] })).ok,
  true,
) // reverse direction is distinct
// Schema hardening: layout keys must be generated diagram ids for existing owners,
// layout positions must reference existing elements, names/ids must be sane.
const withLayout = (layout) => JSON.stringify({ ...model, layout })
assert.equal(parseModel(withLayout({ garbage: { p1: { x: 1, y: 2 } } })).ok, false) // unknown diagram key
assert.equal(parseModel(withLayout({ 'context:nope': { p1: { x: 1, y: 2 } } })).ok, false) // missing owner
assert.equal(parseModel(withLayout({ 'component:p1': { p1: { x: 1, y: 2 } } })).ok, false) // owner not a Container
assert.equal(parseModel(withLayout({ 'container:s1': { p1: { x: -10, y: -20 } } })).ok, true) // pinned pos, negatives ok
assert.equal(parseModel(withLayout({ landscape: { ghost: { x: 1, y: 2 } } })).ok, false) // missing element
assert.equal(parseModel(withLayout({ landscape: { p1: { x: '1', y: 2 } } })).ok, false) // non-numeric pos
assert.equal(parseModel(JSON.stringify({ ...model, elements: [{ ...model.elements[0], name: '' }] })).ok, false) // empty name
assert.equal(parseModel(withEl({ id: '__proto__', type: 'Person', name: 'X', description: '', parentId: null })).ok, false) // __proto__ id
// Directed-pair key must not collide for ids containing '->'.
const tricky = {
  version: 1, name: 'Tricky', layout: {},
  elements: ['x', 'x->y', 'y->z', 'z'].map((id) => ({ id, type: 'Software System', name: id, description: '', parentId: null })),
  relationships: [
    { id: 'r1', from: 'x', to: 'y->z', description: '' },
    { id: 'r2', from: 'x->y', to: 'z', description: '' },
  ],
}
assert.equal(parseModel(JSON.stringify(tricky)).ok, true)
assert.equal(slugify('Internet Banking!'), 'internet-banking')
assert.equal(slugify('!!!'), 'untitled-model')
// Draft: refresh restores saved model; corrupted draft falls back to empty.
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, v),
}
saveDraft(model)
assert.deepEqual(loadDraft(), model)
store.set('c4i:draft:v1', '{"version":99}')
assert.deepEqual(loadDraft(), emptyModel())

console.log('persist check ok')
