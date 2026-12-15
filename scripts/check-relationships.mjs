// Self-check for ticket 03 relationships. Run: node scripts/check-relationships.mjs
import assert from 'node:assert/strict'
import { emptyModel } from '../src/model/types.ts'
import { parseModel, serializeModel } from '../src/model/persist.ts'
import {
  addLandscapeElement,
  addRelationship,
  commitHistory,
  deleteRelationship,
  endHistoryTx,
  initHistory,
  undoHistory,
  updateRelationship,
} from '../src/model/history.ts'

const person = { id: 'p1', type: 'Person', name: 'Customer', description: '', parentId: null }
const system = { id: 's1', type: 'Software System', name: 'Banking', description: '', parentId: null }
let m = emptyModel()
m = addLandscapeElement(m, person)
m = addLandscapeElement(m, system)

// Directed creation with default label.
const rel = { id: 'r1', from: 'p1', to: 's1', description: 'Uses' }
const m2 = addRelationship(m, rel)
assert.deepEqual(m2.relationships, [rel])
assert.equal(m.relationships.length, 0) // pure: input untouched

// Self-loop, duplicate directed pair, and ghost endpoint are rejected (same model back).
assert.equal(addRelationship(m2, { id: 'r2', from: 'p1', to: 'p1', description: 'Uses' }), m2)
assert.equal(addRelationship(m2, { id: 'r3', from: 'p1', to: 's1', description: 'Again' }), m2)
assert.equal(addRelationship(m2, { id: 'r4', from: 'p1', to: 'ghost', description: 'Uses' }), m2)
assert.equal(addRelationship(m2, { id: 'r5', from: 'ghost', to: 's1', description: 'Uses' }), m2)
// Reverse direction is a distinct relationship.
assert.equal(addRelationship(m2, { id: 'r6', from: 's1', to: 'p1', description: 'Serves' }).relationships.length, 2)

// Description edit: live-label source; unknown id is a no-op.
const m3 = updateRelationship(m2, 'r1', { description: 'Orders via' })
assert.equal(m3.relationships[0].description, 'Orders via')
assert.equal(updateRelationship(m2, 'nope', { description: 'x' }), m2)
assert.equal(updateRelationship(m2, 'r1', { description: 'Uses' }), m2)

// Delete removes only that relationship; unknown id is a no-op.
assert.deepEqual(deleteRelationship(m2, 'r1').relationships, [])
assert.equal(deleteRelationship(m2, 'nope'), m2)

// History: creation is one undo step; description typing coalesces to one step.
let h = initHistory(m)
h = commitHistory(h, addRelationship(h.model, rel))
assert.equal(h.past.length, 1)
for (const d of ['U', 'Us', 'Uses daily'])
  h = commitHistory(h, updateRelationship(h.model, 'r1', { description: d }), 'edit:r1:description')
assert.equal(h.past.length, 2)
h = endHistoryTx(h)
h = undoHistory(h)
assert.equal(h.model.relationships[0].description, 'Uses')
h = undoHistory(h)
assert.equal(h.model.relationships.length, 0)

// Relationship model round-trips through persistence validation.
assert.deepEqual(parseModel(serializeModel(m3)), { ok: true, model: m3 })

console.log('relationships check ok')
