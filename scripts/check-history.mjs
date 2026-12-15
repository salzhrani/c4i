// Self-check for ticket 02 editing/history logic. Run: node scripts/check-history.mjs
import assert from 'node:assert/strict'
import { emptyModel } from '../src/model/types.ts'
import { parseModel, serializeModel } from '../src/model/persist.ts'
import {
  addLandscapeElement,
  commitHistory,
  endHistoryTx,
  initHistory,
  moveElement,
  redoHistory,
  undoHistory,
  updateElement,
} from '../src/model/history.ts'

const person = { id: 'p1', type: 'Person', name: 'Customer', description: '', parentId: null }
const system = { id: 's1', type: 'Software System', name: 'Banking', description: '', parentId: null }

let h = initHistory(emptyModel())
h = commitHistory(h, addLandscapeElement(h.model, person))
h = commitHistory(h, addLandscapeElement(h.model, system))
assert.equal(h.model.elements.length, 2)
assert.equal(h.past.length, 2)
assert.deepEqual(Object.keys(h.model.layout.landscape).sort(), ['p1', 's1'])

// Typing coalesces under one tx: 3 keystrokes = 1 undo step back to the pre-typing name.
for (const name of ['C', 'Cu', 'Customer!']) {
  h = commitHistory(h, updateElement(h.model, 'p1', { name }), 'edit:p1:name')
}
assert.equal(h.past.length, 3)
assert.equal(h.model.elements[0].name, 'Customer!')
h = endHistoryTx(h)
h = undoHistory(h)
assert.equal(h.model.elements[0].name, 'Customer')
assert.equal(h.future.length, 1)
h = redoHistory(h)
assert.equal(h.model.elements[0].name, 'Customer!')
assert.equal(h.future.length, 0)

// A discrete edit after the tx ended is its own undo step.
h = commitHistory(h, updateElement(h.model, 'p1', { description: 'Uses it' }))
assert.equal(h.past.length, 4)
h = undoHistory(h)
assert.equal(h.model.elements[0].description, '')

// Drag coalesces under one tx, keeps negative positions (no >= 0 clamp - that
// snapped elements dragged above/left of the origin back to 0), one diagram only.
h = commitHistory(h, moveElement(h.model, 'landscape', 'p1', { x: 10, y: 20 }), 'drag:p1')
h = commitHistory(h, moveElement(h.model, 'landscape', 'p1', { x: -5, y: 99 }), 'drag:p1')
assert.deepEqual(h.model.layout.landscape.p1, { x: -5, y: 99 })
// Negative positions persist on every diagram level (shared moveElement).
for (const diagram of ['landscape', 'context:s1', 'container:s1', 'component:api']) {
  const moved = moveElement(h.model, diagram, 'p1', { x: -400, y: -300 })
  assert.deepEqual(moved.layout[diagram].p1, { x: -400, y: -300 }, `${diagram} keeps negative position`)
}
h = endHistoryTx(h)
h = undoHistory(h) // one step undoes the whole drag
assert.notDeepEqual(h.model.layout.landscape.p1, { x: -5, y: 99 })

// Undo on empty past is a no-op; a fresh commit clears the redo stack.
h = undoHistory(h)
h = undoHistory(h)
h = undoHistory(h)
const drained = undoHistory(h)
assert.equal(drained.model, h.model)
assert.equal(drained.past.length, 0)
h = commitHistory(drained, addLandscapeElement(drained.model, { ...person, name: 'New Customer' }))
assert.equal(h.future.length, 0)
assert.equal(h.model.elements[0].name, 'New Customer')

// Edited model still round-trips through persistence validation.
assert.deepEqual(parseModel(serializeModel(h.model)), { ok: true, model: h.model })

console.log('history check ok')
