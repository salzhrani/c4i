/** PROTOTYPE fixture — fake data for judging chrome + C4 shapes, not real Model state. */

export type ProtoElementType =
  | 'Person'
  | 'Software System'
  | 'Container'
  | 'Component'

/** How a Container is drawn — apps stay boxes; DBs and queues get C4 shapes. */
export type ProtoShape = 'box' | 'datastore' | 'queue'

export type ProtoElement = {
  id: string
  type: ProtoElementType
  name: string
  description: string
  technology?: string
  external?: boolean
  /** Only meaningful for Container (and sometimes Component). Default: box. */
  shape?: ProtoShape
  x: number
  y: number
}

export type ProtoRelationship = {
  id: string
  from: string
  to: string
  description: string
}

/** Landscape / Context sample (Person + Software Systems). */
export const SAMPLE_ELEMENTS: ProtoElement[] = [
  {
    id: 'p1',
    type: 'Person',
    name: 'Personal Banking Customer',
    description: 'A customer of the bank.',
    x: 40,
    y: 80,
  },
  {
    id: 's1',
    type: 'Software System',
    name: 'Internet Banking System',
    description: 'Allows customers to view accounts and make payments.',
    x: 320,
    y: 160,
  },
  {
    id: 's2',
    type: 'Software System',
    name: 'Email System',
    description: 'Internal Microsoft Exchange.',
    external: true,
    x: 640,
    y: 80,
  },
  {
    id: 's3',
    type: 'Software System',
    name: 'Mainframe Banking System',
    description: 'Stores core banking data.',
    external: true,
    x: 640,
    y: 280,
  },
]

export const SAMPLE_RELATIONSHIPS: ProtoRelationship[] = [
  { id: 'r1', from: 'p1', to: 's1', description: 'Views accounts and makes payments using' },
  { id: 'r2', from: 's1', to: 's2', description: 'Sends e-mail using' },
  { id: 'r3', from: 's1', to: 's3', description: 'Gets account information from, and uses' },
]

/**
 * Container-level sample — includes Datastore (cylinder) and Queue (pipe)
 * so those shapes are visible in the prototype.
 */
export const CONTAINER_ELEMENTS: ProtoElement[] = [
  {
    id: 'p1',
    type: 'Person',
    name: 'Personal Banking Customer',
    description: 'A customer of the bank.',
    x: 300,
    y: 24,
  },
  {
    id: 'web',
    type: 'Container',
    name: 'Web Application',
    description: 'Delivers static content and the SPA.',
    technology: 'React',
    shape: 'box',
    x: 40,
    y: 200,
  },
  {
    id: 'api',
    type: 'Container',
    name: 'API Application',
    description: 'Provides banking APIs via HTTPS.',
    technology: 'Java / Spring Boot',
    shape: 'box',
    x: 280,
    y: 200,
  },
  {
    id: 'db',
    type: 'Container',
    name: 'Database',
    description: 'Stores user registration and auth data.',
    technology: 'Oracle Database Schema',
    shape: 'datastore',
    x: 280,
    y: 400,
  },
  {
    id: 'mq',
    type: 'Container',
    name: 'Message Queue',
    description: 'Async jobs: statements, notifications.',
    technology: 'RabbitMQ',
    shape: 'queue',
    x: 540,
    y: 200,
  },
  {
    id: 's3',
    type: 'Software System',
    name: 'Mainframe Banking System',
    description: 'Core banking.',
    external: true,
    x: 540,
    y: 400,
  },
]

export const CONTAINER_RELATIONSHIPS: ProtoRelationship[] = [
  { id: 'cr1', from: 'p1', to: 'web', description: 'Visits using' },
  { id: 'cr2', from: 'web', to: 'api', description: 'Makes API calls to' },
  { id: 'cr3', from: 'api', to: 'db', description: 'Reads from and writes to' },
  { id: 'cr4', from: 'api', to: 'mq', description: 'Publishes events to' },
  { id: 'cr5', from: 'api', to: 's3', description: 'Uses' },
]

export const BREADCRUMB = ['Landscape', 'Internet Banking System', 'Containers'] as const
