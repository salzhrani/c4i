import { useEffect } from 'react'

export type VariantMeta = { key: string; name: string }

type Props = {
  variants: VariantMeta[]
  current: string
  onChange: (key: string) => void
}

export function PrototypeSwitcher({ variants, current, onChange }: Props) {
  if (import.meta.env.PROD) return null

  const idx = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  )
  const meta = variants[idx] ?? variants[0]

  const go = (delta: number) => {
    const next = variants[(idx + delta + variants.length) % variants.length]
    onChange(next.key)
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.isContentEditable)
      ) {
        return
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        go(-1)
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        go(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // prototype: rebind each render so idx stays fresh

  return (
    <div className="proto-switcher" role="toolbar" aria-label="Prototype variants">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">
        ←
      </button>
      <span className="proto-switcher__label">
        {meta.key} ({meta.name})
      </span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">
        →
      </button>
    </div>
  )
}
