import { deriveDiagram } from './derive.ts'
import { slugify } from './persist.ts'
import { externalColorFor, type Element, type Model, type Scope } from './types.ts'

// Mermaid C4 export for the current diagram (https://mermaid.ai/open-source/syntax/c4.html).
// Landscape/Context -> C4Context, Container -> C4Container, Component -> C4Component.
// Primary elements go inside the scope boundary; neighbours stay outside, as on screen.

const q = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s+/g, ' ').trim()}"`

function ctor(el: Element): string {
  const ext = el.external ? '_Ext' : ''
  switch (el.type) {
    case 'Person':
      return `Person${ext}`
    case 'Software System':
      return `System${ext}`
    case 'Container':
      return `${el.shape === 'datastore' ? 'ContainerDb' : el.shape === 'queue' ? 'ContainerQueue' : 'Container'}${ext}`
    case 'Component':
      return `Component${ext}`
  }
}

function elementLine(el: Element, alias: string): string {
  const args = [alias, q(el.name)]
  if (el.type === 'Container' || el.type === 'Component') {
    // (alias, label, ?techn, ?descr) - keep the technology slot when a description follows.
    if (el.technology || el.description) args.push(q(el.technology ?? ''))
    if (el.description) args.push(q(el.description))
  } else if (el.description) {
    args.push(q(el.description))
  }
  return `${ctor(el)}(${args.join(', ')})`
}

export function diagramToMermaid(model: Model, scope: Scope): string {
  const view = deriveDiagram(model, scope)
  const header =
    scope.level === 'container' ? 'C4Container' : scope.level === 'component' ? 'C4Component' : 'C4Context'
  const alias = new Map(view.elements.map((v, i) => [v.element.id, `e${i + 1}`]))
  const at = (id: string) => alias.get(id) ?? id
  const lines = [header, `    title ${view.title.replace(/\s+/g, ' ').trim()}`]

  const boundaryOwner =
    scope.level === 'container'
      ? model.elements.find((e) => e.id === scope.systemId)
      : scope.level === 'component'
        ? model.elements.find((e) => e.id === scope.containerId)
        : undefined
  const inside = boundaryOwner ? view.elements.filter((v) => v.primary) : []
  const outside = boundaryOwner ? view.elements.filter((v) => !v.primary) : view.elements

  // Nested, as in the C4 component view: System_Boundary > Container_Boundary
  // around the components, sibling containers inside the system only.
  const system =
    scope.level === 'component' && boundaryOwner?.parentId
      ? model.elements.find((e) => e.id === boundaryOwner.parentId)
      : undefined
  if (scope.level === 'component' && boundaryOwner && system) {
    const siblings = outside.filter((v) => v.element.type === 'Container' && v.element.parentId === system.id)
    const farOutside = outside.filter((v) => !siblings.includes(v))
    for (const v of farOutside) lines.push(`    ${elementLine(v.element, at(v.element.id))}`)
    lines.push(`    System_Boundary(b0, ${q(system.name)}) {`)
    lines.push(`        Container_Boundary(b1, ${q(boundaryOwner.name)}) {`)
    for (const v of inside) lines.push(`            ${elementLine(v.element, at(v.element.id))}`)
    lines.push('        }')
    for (const v of siblings) lines.push(`        ${elementLine(v.element, at(v.element.id))}`)
    lines.push('    }')
  }
  if (!(scope.level === 'component' && boundaryOwner && system)) {
    for (const v of outside) lines.push(`    ${elementLine(v.element, at(v.element.id))}`)
    if (boundaryOwner) {
      lines.push(`    Container_Boundary(b0, ${q(boundaryOwner.name)}) {`)
      for (const v of inside) lines.push(`        ${elementLine(v.element, at(v.element.id))}`)
      lines.push('    }')
    }
  }
  for (const r of view.relationships) {
    lines.push(`    Rel(${at(r.from)}, ${at(r.to)}, ${q(r.description)})`)
  }
  // Each external system gets its own hue (same palette as the canvas).
  for (const v of view.elements) {
    if (!v.element.external) continue
    const c = externalColorFor(v.element.id)
    lines.push(`    UpdateElementStyle(${at(v.element.id)}, $borderColor="${c}", $fontColor="${c}")`)
  }
  return lines.join('\n') + '\n'
}

export function downloadMermaid(model: Model, scope: Scope): void {
  const blob = new Blob([diagramToMermaid(model, scope)], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slugify(model.name)}-${scope.level}.mmd`
  a.click()
  URL.revokeObjectURL(url)
}
