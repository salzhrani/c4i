// Reference-fixture tests, derived from the canonical C4 example diagrams:
//   Context:   https://c4model.com/images/examples/SystemContext.png
//   Container: https://c4model.com/images/examples/Containers.png
//   Component: https://c4model.com/images/examples/Components.png
// The fixture model mirrors those three diagrams (Internet Banking example):
// relationships are stored once, at the finest granularity shown, and each
// level's derivation must reproduce the membership, boundary grouping
// (primary = inside the boundary), and relationships of the reference.
// Run: node scripts/check-reference.mjs
import assert from 'node:assert/strict'
import { deriveDiagram } from '../src/model/derive.ts'
import { emptyModel, externalColorFor } from '../src/model/types.ts'
import { diagramToMermaid } from '../src/model/mermaid.ts'
import { parseModel } from '../src/model/persist.ts'

const el = (id, type, name, extra = {}) => ({ id, type, name, description: '', parentId: null, ...extra })
const rel = (id, from, to, description) => ({ id, from, to, description })

const m = {
  ...emptyModel(),
  name: 'Reference Internet Banking',
  elements: [
    // System Context diagram
    el('p1', 'Person', 'Personal Banking Customer', { description: 'A customer of the bank with one or more personal bank accounts.' }),
    el('s1', 'Software System', 'Internet Banking System', { description: 'Allows customers to view information about their bank accounts and make payments.' }),
    el('sEmail', 'Software System', 'Amazon Web Services Simple Email Service', { external: true, description: 'Cloud-based email service provider.' }),
    el('sCore', 'Software System', 'Core Banking System', { external: true, description: 'Handles core banking functions including customer information, bank account management, transactions, etc.' }),
    // Container diagram: containers of s1 (Statement Store + Database are datastores)
    el('cStatic', 'Container', 'Static Content', { parentId: 's1', technology: 'Directory', description: 'HTML, CSS, JavaScript, etc.' }),
    el('cUI', 'Container', 'UI', { parentId: 's1', technology: 'JavaScript and Angular', description: 'Single-page app that provides Internet banking functionality to customers via their web browser.' }),
    el('cBackend', 'Container', 'Backend', { parentId: 's1', technology: 'Java and Spring Boot', description: 'Provides Internet banking functionality via a JSON/HTTPS API.' }),
    el('cStatementStore', 'Container', 'Statement Store', { parentId: 's1', technology: 'Amazon Web Services S3 Bucket', shape: 'datastore', description: 'Bank account statements rendered as PDF files.' }),
    el('cDatabase', 'Container', 'Database', { parentId: 's1', technology: 'MySQL Database Schema', shape: 'datastore', description: 'User account information, access logs, etc.' }),
    // Component diagram: components of Backend
    el('cpStatementAPI', 'Component', 'Statement API', { parentId: 'cBackend', technology: 'Spring MVC', description: 'API endpoint for access to PDF statements.' }),
    el('cpSignIn', 'Component', 'Sign In API', { parentId: 'cBackend', technology: 'Spring MVC', description: 'API endpoint for customer sign in.' }),
    el('cpAccounts', 'Component', 'Accounts Summary API', { parentId: 'cBackend', technology: 'Spring MVC', description: 'API endpoint for bank accounts summary information.' }),
    el('cpEmail', 'Component', 'Email Component', { parentId: 'cBackend', technology: 'Spring Bean', description: 'Sends e-mails to users.' }),
    el('cpStatement', 'Component', 'Statement Component', { parentId: 'cBackend', technology: 'Spring Bean', description: 'Provides access to PDF statements.' }),
    el('cpSecurity', 'Component', 'Security Component', { parentId: 'cBackend', technology: 'Spring Bean', description: 'Provides functionality related to signing in, changing passwords, etc.' }),
    el('cpCoreAdapter', 'Component', 'Core Banking System Adapter', { parentId: 'cBackend', technology: 'Spring Bean', description: 'A Java wrapper around the API provided by the Core Banking System.' }),
  ],
  relationships: [
    // Context level (finest occurrence: Email -> Person has no container/component counterpart)
    rel('x1', 'sEmail', 'p1', 'Sends e-mails to'),
    // Container level
    rel('c1', 'p1', 'cUI', 'Loads the UI from'),
    rel('c2', 'p1', 'cBackend', 'Views account balances and makes payments using'),
    rel('c3', 'cStatic', 'cUI', 'Delivers'),
    rel('c4', 'cUI', 'cBackend', 'Makes API requests to'),
    rel('c5', 'cBackend', 'cStatementStore', 'Reads from and writes to'),
    rel('c6', 'cBackend', 'cDatabase', 'Reads from and writes to'),
    rel('c7', 'cBackend', 'sEmail', 'Sends e-mails to customers using'),
    rel('c8', 'cBackend', 'sCore', 'Makes API requests to'),
    // Component level
    rel('k1', 'cUI', 'cpSignIn', 'Makes sign in requests to'),
    rel('k2', 'cUI', 'cpStatementAPI', 'Requests statements from'),
    rel('k3', 'cUI', 'cpAccounts', 'Requests a list of bank accounts from'),
    rel('k4', 'cpStatementAPI', 'cpStatement', 'Requests statements from'),
    rel('k5', 'cpStatementAPI', 'cpSecurity', 'Validates authentication token using'),
    rel('k6', 'cpSignIn', 'cpSecurity', 'Validates credentials using'),
    rel('k7', 'cpAccounts', 'cpSecurity', 'Validates authentication token using'),
    rel('k8', 'cpAccounts', 'cpCoreAdapter', 'Requests lists of bank accounts from'),
    rel('k9', 'cpStatement', 'cpCoreAdapter', 'Requests statement information from'),
    rel('k10', 'cpSecurity', 'cpEmail', 'Sends emails using'),
    rel('k11', 'cpSecurity', 'cDatabase', 'Reads from and writes to'),
    rel('k12', 'cpStatement', 'cStatementStore', 'Reads from and writes to'),
    rel('k13', 'cpEmail', 'sEmail', 'Sends e-mails to customers using'),
    rel('k14', 'cpCoreAdapter', 'sCore', 'Makes API requests to'),
  ],
  layout: {},
}

// The reference fixture is a valid native Model file.
assert.ok(parseModel(JSON.stringify(m)).ok, 'reference fixture parses as a native Model')

const ids = (view) => view.elements.map((v) => v.element.id).sort()
const primaries = (view) => view.elements.filter((v) => v.primary).map((v) => v.element.id).sort()
const pairs = (view) => view.relationships.map((r) => `${r.from}->${r.to}`).sort()

// --- System Context (SystemContext.png) ---
// No boundary: the focus system is a plain box; Person + external systems outside.
// Members: the system, the Person, and its two related external systems - nothing else.
const ctx = deriveDiagram(m, { level: 'context', systemId: 's1' })
assert.deepEqual(ids(ctx), ['p1', 's1', 'sCore', 'sEmail'].sort())
assert.deepEqual(primaries(ctx), ['s1'])
assert.deepEqual(pairs(ctx), ['p1->s1', 's1->sCore', 's1->sEmail', 'sEmail->p1'].sort())
// Container/component rels lift to the same system pairs (deduped, sources tracked).
const ctxByPair = Object.fromEntries(ctx.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(ctxByPair['p1->s1'].sourceIds.sort(), ['c1', 'c2'])
assert.deepEqual(ctxByPair['s1->sEmail'].sourceIds.sort(), ['c7', 'k13'])
assert.deepEqual(ctxByPair['s1->sCore'].sourceIds.sort(), ['c8', 'k14'])

// --- Container (Containers.png) ---
// One boundary (the system) around its five containers; Person + externals outside.
const cont = deriveDiagram(m, { level: 'container', systemId: 's1' })
assert.deepEqual(primaries(cont), ['cBackend', 'cDatabase', 'cStatic', 'cStatementStore', 'cUI'].sort())
assert.deepEqual(ids(cont), [...primaries(cont), 'p1', 'sEmail', 'sCore'].sort())
assert.deepEqual(pairs(cont), [
  'cBackend->cDatabase', 'cBackend->cStatementStore', 'cBackend->sCore', 'cBackend->sEmail',
  'cStatic->cUI', 'cUI->cBackend', 'p1->cBackend', 'p1->cUI',
  'sEmail->p1', // both shown, so it projects - the reference diagram omits this one
].sort())
const contByPair = Object.fromEntries(cont.relationships.map((r) => [`${r.from}->${r.to}`, r]))
assert.deepEqual(contByPair['cUI->cBackend'].sourceIds.sort(), ['c4', 'k1', 'k2', 'k3']) // UI->components lift to UI->Backend
assert.deepEqual(contByPair['cBackend->cDatabase'].sourceIds.sort(), ['c6', 'k11'])

// --- Component (Components.png) ---
// Two nested boundaries: outer = the system (components + sibling containers),
// inner = Backend (its seven components). Externals outside both; no Person shown.
const comp = deriveDiagram(m, { level: 'component', containerId: 'cBackend' })
assert.deepEqual(primaries(comp), [
  'cpAccounts', 'cpCoreAdapter', 'cpEmail', 'cpSecurity', 'cpSignIn', 'cpStatement', 'cpStatementAPI',
].sort())
// p1 joins via its direct rel to Backend (c2) - the reference omits the Person
// here (UI is its proxy), derivations keeps direct neighbours of the container.
assert.deepEqual(ids(comp), [...primaries(comp), 'cUI', 'cStatementStore', 'cDatabase', 'sEmail', 'sCore', 'p1'].sort())
// Sibling containers sit inside the system boundary but outside the container boundary.
const siblings = comp.elements
  .filter((v) => !v.primary && v.element.type === 'Container' && v.element.parentId === 's1')
  .map((v) => v.element.id).sort()
assert.deepEqual(siblings, ['cDatabase', 'cStatementStore', 'cUI'].sort())
assert.equal(comp.elements.some((v) => v.element.id === 'cStatic'), false, 'unrelated sibling container not shown')
assert.deepEqual(pairs(comp), [
  'p1->cUI',
  'cUI->cpAccounts', 'cUI->cpSignIn', 'cUI->cpStatementAPI',
  'cpAccounts->cpCoreAdapter', 'cpAccounts->cpSecurity',
  'cpCoreAdapter->sCore', 'cpEmail->sEmail', 'cpSecurity->cDatabase', 'cpSecurity->cpEmail',
  'cpStatement->cStatementStore', 'cpStatement->cpCoreAdapter',
  'cpStatementAPI->cpSecurity', 'cpStatementAPI->cpStatement', 'cpSignIn->cpSecurity',
  'sEmail->p1', // neighbour<->neighbour, projected because both are shown (omitted in the reference)
].sort())

// --- Mermaid export structure mirrors the reference boundaries ---
const aliasOf = (out, name) => {
  const line = out.split('\n').find((l) => l.includes(`"${name}"`) && l.includes('('))
  assert.ok(line, `element line for ${name}`)
  return line.slice(line.indexOf('(') + 1, line.indexOf(',')).trim()
}

// Context: no boundary at all; externals get the _Ext constructors + distinct hues.
let out = diagramToMermaid(m, { level: 'context', systemId: 's1' })
assert.ok(out.startsWith('C4Context\n'))
assert.ok(!out.includes('Boundary'), out)
assert.ok(out.includes(`System_Ext(${aliasOf(out, 'Amazon Web Services Simple Email Service')},`))
assert.ok(out.includes(`System_Ext(${aliasOf(out, 'Core Banking System')},`))
assert.ok(out.includes(`Person(${aliasOf(out, 'Personal Banking Customer')},`))
assert.notEqual(externalColorFor('sEmail'), externalColorFor('sCore'))
for (const id of ['sEmail', 'sCore']) {
  assert.ok(out.includes(`UpdateElementStyle(${aliasOf(out, m.elements.find((e) => e.id === id).name)}, $borderColor="${externalColorFor(id)}"`), out)
}

// Container: one Container_Boundary (the system) around the five containers,
// Person/externals outside it; datastores use ContainerDb.
out = diagramToMermaid(m, { level: 'container', systemId: 's1' })
assert.ok(out.startsWith('C4Container\n'))
assert.ok(out.includes('Container_Boundary(b0, "Internet Banking System") {'))
const contBoundaryAt = out.indexOf('Container_Boundary')
assert.ok(out.indexOf('Person(') < contBoundaryAt && out.indexOf('System_Ext(') < contBoundaryAt, 'neighbours outside boundary')
for (const name of ['Static Content', 'UI', 'Backend', 'Statement Store', 'Database']) {
  const at = out.indexOf(`"${name}"`)
  assert.ok(at > contBoundaryAt && at < out.indexOf('\n    }'), `${name} inside boundary`)
}
assert.ok(out.includes(`ContainerDb(${aliasOf(out, 'Statement Store')}, "Statement Store", "Amazon Web Services S3 Bucket"`), out)
assert.ok(out.includes(`ContainerDb(${aliasOf(out, 'Database')}, "Database", "MySQL Database Schema"`), out)

// Component: nested System_Boundary > Container_Boundary; siblings between the two
// boundaries; externals outside both.
out = diagramToMermaid(m, { level: 'component', containerId: 'cBackend' })
assert.ok(out.startsWith('C4Component\n'))
assert.ok(out.includes('System_Boundary(b0, "Internet Banking System") {'))
assert.ok(out.includes('Container_Boundary(b1, "Backend") {'))
const sysAt = out.indexOf('System_Boundary')
const innerAt = out.indexOf('Container_Boundary')
assert.ok(sysAt < innerAt, 'system boundary wraps container boundary')
assert.ok(out.indexOf('System_Ext(') < sysAt, 'external systems outside both boundaries')
for (const name of ['Statement API', 'Sign In API', 'Accounts Summary API', 'Email Component', 'Statement Component', 'Security Component', 'Core Banking System Adapter']) {
  const at = out.indexOf(`"${name}"`)
  assert.ok(at > innerAt && at < out.indexOf('\n        }'), `${name} inside container boundary`)
}
for (const name of ['UI', 'Statement Store', 'Database']) {
  const at = out.indexOf(`"${name}"`)
  assert.ok(at > out.indexOf('\n        }') && at < out.lastIndexOf('\n    }'), `${name} inside system boundary only`)
}

console.log('reference check ok')
