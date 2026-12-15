import type { Model } from './types.ts'

// Example Model (adapted from the UI prototype's sampleModel): one Person,
// an in-scope system plus two External systems, box/datastore/queue
// Containers, Components under Web/API, and relationships stored at
// Landscape, Container and Component granularity. Every diagram on the
// Landscape -> Context -> Container -> Component path has authored layout.
export function exampleModel(): Model {
  return {
    version: 1,
    name: 'Internet Banking Example',
    elements: [
      { id: 'p1', type: 'Person', name: 'Personal Banking Customer', description: 'A customer of the bank.', parentId: null },
      { id: 's1', type: 'Software System', name: 'Internet Banking System', description: 'Allows customers to view accounts and make payments.', parentId: null },
      { id: 's2', type: 'Software System', name: 'Email System', description: 'Internal Microsoft Exchange.', external: true, parentId: null },
      { id: 's3', type: 'Software System', name: 'Mainframe Banking System', description: 'Stores core banking data.', external: true, parentId: null },
      { id: 'web', type: 'Container', name: 'Web Application', description: 'Delivers static content and the SPA.', technology: 'React', shape: 'box', parentId: 's1' },
      { id: 'api', type: 'Container', name: 'API Application', description: 'Provides banking APIs via HTTPS.', technology: 'Java / Spring Boot', shape: 'box', parentId: 's1' },
      { id: 'db', type: 'Container', name: 'Database', description: 'Stores user registration and auth data.', technology: 'Oracle Database Schema', shape: 'datastore', parentId: 's1' },
      { id: 'mq', type: 'Container', name: 'Message Queue', description: 'Async jobs: statements, notifications.', technology: 'RabbitMQ', shape: 'queue', parentId: 's1' },
      { id: 'frontEnd', type: 'Component', name: 'Web UI', description: 'Browser UI for banking.', technology: 'React', parentId: 'web' },
      { id: 'authSvc', type: 'Component', name: 'Authentication Service', description: 'Validates credentials and issues sessions.', technology: 'Java / Spring Security', parentId: 'api' },
      { id: 'accountSvc', type: 'Component', name: 'Account Service', description: 'Fetches account data; queues statements.', technology: 'Java / Spring Boot', parentId: 'api' },
      { id: 'notifyPub', type: 'Component', name: 'Notification Publisher', description: 'Publishes statement and notification events.', technology: 'Java / Spring Boot', parentId: 'api' },
    ],
    relationships: [
      // Landscape (root -> root, exact)
      { id: 'r1', from: 'p1', to: 's1', description: 'Views accounts and makes payments using' },
      { id: 'r2', from: 's1', to: 's2', description: 'Sends e-mail using' },
      { id: 'r3', from: 's1', to: 's3', description: 'Gets account information from, and uses' },
      // Container level
      { id: 'cr1', from: 'p1', to: 'web', description: 'Visits using' },
      { id: 'cr2', from: 'web', to: 'api', description: 'Makes API calls to' },
      { id: 'cr3', from: 'api', to: 'db', description: 'Reads from and writes to' },
      { id: 'cr4', from: 'api', to: 'mq', description: 'Publishes events to' },
      { id: 'cr5', from: 'api', to: 's3', description: 'Uses' },
      // Component level (projected up to the diagrams above)
      { id: 'xr1', from: 'p1', to: 'frontEnd', description: 'Interacts with' },
      { id: 'xr2', from: 'frontEnd', to: 'authSvc', description: 'Signs in via' },
      { id: 'xr3', from: 'frontEnd', to: 'accountSvc', description: 'Views accounts and makes payments via' },
      { id: 'xr4', from: 'authSvc', to: 'db', description: 'Reads and writes credentials in' },
      { id: 'xr5', from: 'accountSvc', to: 's3', description: 'Gets account information from' },
      { id: 'xr6', from: 'accountSvc', to: 'authSvc', description: 'Validates session token with' },
      { id: 'xr7', from: 'notifyPub', to: 'mq', description: 'Publishes events to' },
      { id: 'xr8', from: 'accountSvc', to: 'notifyPub', description: 'Queues notifications via' },
    ],
    layout: {
      landscape: {
        p1: { x: 40, y: 80 },
        s1: { x: 320, y: 160 },
        s2: { x: 640, y: 80 },
        s3: { x: 640, y: 280 },
      },
      'context:s1': {
        s1: { x: 340, y: 180 },
        p1: { x: 60, y: 120 },
        s2: { x: 660, y: 60 },
        s3: { x: 660, y: 300 },
      },
      'container:s1': {
        p1: { x: 300, y: 24 },
        web: { x: 40, y: 200 },
        api: { x: 280, y: 200 },
        db: { x: 280, y: 400 },
        mq: { x: 540, y: 200 },
        // External neighbours sit outside the system boundary (just right of it).
        s3: { x: 780, y: 400 },
        s2: { x: 780, y: 200 },
      },
      'component:web': {
        frontEnd: { x: 80, y: 80 },
        p1: { x: 80, y: 320 },
        api: { x: 420, y: 180 },
      },
      'component:api': {
        web: { x: 40, y: 80 },
        authSvc: { x: 340, y: 80 },
        accountSvc: { x: 340, y: 280 },
        notifyPub: { x: 340, y: 480 },
        db: { x: 640, y: 80 },
        // Mainframe (external) sits outside the system boundary.
        s3: { x: 900, y: 260 },
        mq: { x: 640, y: 480 },
      },
    },
  }
}
