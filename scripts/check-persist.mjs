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
