/**
 * PROTOTYPE — Three variants of the c4i editor chrome, switchable via ?variant=.
 * Question: What should the Landscape editor shell look like (nav / canvas / properties)?
 */
import { useCallback, useMemo, useState } from 'react'
import { PrototypeSwitcher, type VariantMeta } from './PrototypeSwitcher'
import { VariantA, VARIANT_A_NAME } from './VariantA'
import { VariantB, VARIANT_B_NAME } from './VariantB'
import { VariantC, VARIANT_C_NAME } from './VariantC'
import { CONTAINER_ELEMENTS, SAMPLE_ELEMENTS } from './sampleModel'

const VARIANTS: VariantMeta[] = [
  { key: 'A', name: VARIANT_A_NAME },
  { key: 'B', name: VARIANT_B_NAME },
  { key: 'C', name: VARIANT_C_NAME },
]

function readVariant(): string {
  // Default C — preferred chrome from prototype feedback
  const v = new URLSearchParams(window.location.search).get('variant') ?? 'C'
  return VARIANTS.some((x) => x.key === v) ? v : 'C'
}

export function PrototypeUiApp() {
  const [variant, setVariant] = useState(readVariant)
  const [selectedId, setSelectedId] = useState<string | null>('db')

  const setVariantInUrl = useCallback((key: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set('variant', key)
    window.history.replaceState({}, '', url)
    setVariant(key)
  }, [])

  const selected = useMemo(() => {
    const pool = variant === 'C' ? CONTAINER_ELEMENTS : SAMPLE_ELEMENTS
    return pool.find((e) => e.id === selectedId) ?? null
  }, [selectedId, variant])

  return (
    <>
      <div className="proto-banner">
        PROTOTYPE · throwaway UI · not the real app · ← → to switch variants
      </div>
      {variant === 'A' && (
        <VariantA selectedId={selectedId} onSelect={setSelectedId} />
      )}
      {variant === 'B' && (
        <VariantB selectedId={selectedId} onSelect={setSelectedId} />
      )}
      {variant === 'C' && (
        <VariantC selectedId={selectedId} onSelect={setSelectedId} />
      )}
      <pre className="proto-state" aria-live="polite">
        {JSON.stringify(
          {
            variant,
            variantName: VARIANTS.find((v) => v.key === variant)?.name,
            selectedId,
            selected: selected
              ? {
                  type: selected.type,
                  shape: selected.shape ?? 'box',
                  name: selected.name,
                  technology: selected.technology,
                  external: selected.external,
                }
              : null,
          },
          null,
          2,
        )}
      </pre>
      <PrototypeSwitcher
        variants={VARIANTS}
        current={variant}
        onChange={setVariantInUrl}
      />
    </>
  )
}
