// Self-check for Mermaid C4 export. Run: node scripts/check-mermaid.mjs
import assert from 'node:assert/strict'
import { exampleModel } from '../src/model/example.ts'
import { diagramToMermaid } from '../src/model/mermaid.ts'
import { externalColorFor } from '../src/model/types.ts'

const model = exampleModel()

// Landscape -> C4Context, exact root elements, external suffix, projected rels deduped.
let out = diagramToMermaid(model, { level: 'landscape' })
assert.ok(out.startsWith('C4Context\n'), out)
assert.ok(out.includes('title Landscape'), out)
assert.ok(out.includes('Person(e1, "Personal Banking Customer", "A customer of the bank.")'), out)
assert.ok(out.includes('System_Ext(e3, "Email System", "Internal Microsoft Exchange.")'), out)
assert.ok(out.includes('Rel(e1, e2, "Views accounts and makes payments using")'), out)
// Each external system has a distinct hue (canvas palette, mirrored in Mermaid styles).
assert.notEqual(externalColorFor('s2'), externalColorFor('s3'))
assert.equal(externalColorFor('s2'), externalColorFor('s2'), 'external colour is stable per id')
for (const [alias, id] of [['e3', 's2'], ['e4', 's3']]) {
  const c = externalColorFor(id)
  assert.ok(out.includes(`UpdateElementStyle(${alias}, $borderColor="${c}", $fontColor="${c}")`), out)
}
assert.ok(!out.includes('Container_Boundary'), out)

// Context -> C4Context with the system as primary, no boundary.
out = diagramToMermaid(model, { level: 'context', systemId: 's1' })
assert.ok(out.startsWith('C4Context\n'), out)
assert.ok(out.includes('title Context Diagram: Internet Banking System'), out)
assert.ok(out.includes('System(e1, "Internet Banking System"'), out)

// Container -> C4Container, primaries inside Container_Boundary, shapes map to Db/Queue.
out = diagramToMermaid(model, { level: 'container', systemId: 's1' })
assert.ok(out.startsWith('C4Container\n'), out)
assert.ok(out.includes('Container_Boundary(b0, "Internet Banking System") {'), out)
assert.ok(out.includes('Container(e1, "Web Application", "React", "Delivers static content and the SPA.")'), out)
assert.ok(out.includes('ContainerDb(e3, "Database", "Oracle Database Schema", "Stores user registration and auth data.")'), out)
assert.ok(out.includes('ContainerQueue(e4, "Message Queue", "RabbitMQ", "Async jobs: statements, notifications.")'), out)
assert.ok(out.indexOf('Container_Boundary') < out.indexOf('Container(e1,'), out)
assert.ok(out.indexOf('Container(e1,') < out.indexOf('\n    }'), out)
assert.ok(out.includes('Rel(e1, e2, "Makes API calls to")'), out)
// Email System is a neighbour via its system-level rel to the boundary system.
assert.ok(out.includes('System_Ext(e6, "Email System", "Internal Microsoft Exchange.")'), out)
assert.ok(out.indexOf('System_Ext(e6,') < out.indexOf('Container_Boundary'), out)

// Component -> C4Component, nested boundaries: System_Boundary > Container_Boundary,
// sibling containers inside the system only, technology slot kept only when needed.
out = diagramToMermaid(model, { level: 'component', containerId: 'api' })
assert.ok(out.startsWith('C4Component\n'), out)
assert.ok(out.includes('System_Boundary(b0, "Internet Banking System") {'), out)
assert.ok(out.includes('Container_Boundary(b1, "API Application") {'), out)
assert.ok(out.includes('Container(e5, "Web Application", "React", "Delivers static content and the SPA.")'), out)
assert.ok(out.indexOf('System_Boundary') < out.indexOf('Container_Boundary'), out)
assert.ok(out.indexOf('Container_Boundary') < out.indexOf('Container(e5,'), out)
assert.ok(out.includes('Component(e1, "Authentication Service", "Java / Spring Security", "Validates credentials and issues sessions.")'), out)
assert.ok(out.includes('ContainerDb(e6, "Database", "Oracle Database Schema", "Stores user registration and auth data.")'), out)

// Empty diagram still emits a valid header + title.
out = diagramToMermaid(model, { level: 'context', systemId: 's2' })
assert.equal(out, 'C4Context\n    title Context Diagram: Email System\n')

// Quote/backslash escaping: names with quotes must not break the string literal.
const tricky = {
  ...exampleModel(),
  elements: [{ id: 'p1', type: 'Person', name: 'A "quoted" \\ person', description: 'line1\nline2', parentId: null }],
  relationships: [],
  layout: {},
}
out = diagramToMermaid(tricky, { level: 'landscape' })
assert.ok(out.includes('Person(e1, "A \\"quoted\\" \\\\ person", "line1 line2")'), out)

console.log('mermaid check ok')
