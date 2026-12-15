export type ElementType = 'Person' | 'Software System' | 'Container' | 'Component'
export type ContainerShape = 'box' | 'datastore' | 'queue'

export type Element = {
  id: string
  type: ElementType
  name: string
  description: string
  technology?: string
  external?: boolean
  shape?: ContainerShape
  parentId: string | null
}

export type Relationship = {
  id: string
  from: string
  to: string
  description: string
}

export type Pos = { x: number; y: number }

export type Model = {
  version: 1
  name: string
  elements: Element[]
  relationships: Relationship[]
  layout: Record<string, Record<string, Pos>>
}

export const emptyModel = (): Model => ({
  version: 1,
  name: 'Untitled Model',
  elements: [],
  relationships: [],
  layout: {},
})

export type Scope =
  | { level: 'landscape' }
  | { level: 'context'; systemId: string }
  | { level: 'container'; systemId: string }
  | { level: 'component'; containerId: string }

export const diagramId = (s: Scope): string =>
  s.level === 'landscape'
    ? 'landscape'
    : s.level === 'context'
      ? `context:${s.systemId}`
      : s.level === 'container'
        ? `container:${s.systemId}`
        : `component:${s.containerId}`

let counter = 0
export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `el-${Date.now()}-${counter++}`
