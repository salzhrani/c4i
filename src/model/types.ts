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

// Distinct hue per External system (stable hash of id, no stored state), so
// several external systems are tellable apart at a glance. Shared by the
// canvas and the Mermaid export.
export const EXTERNAL_COLORS = ['#b3261e', '#e65100', '#ad1457', '#283593', '#5d4037', '#455a64'] as const

export const externalColorFor = (id: string): string => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return EXTERNAL_COLORS[h % EXTERNAL_COLORS.length]
}

let counter = 0
export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `el-${Date.now()}-${counter++}`
