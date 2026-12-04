import { useId, useMemo, useState } from 'react'
import { GRUPO_POR_ID } from '../config/categories'
import type { Tema } from '../config/map'
import type { Place } from '../data'
import { normalizar } from '../lib/geo'

interface Props {
  tema: Tema
  lugares: Place[]
  valor: string
  onValor: (v: string) => void
  onElegir: (p: Place) => void
}

export function coincide(p: Place, q: string) {
  const n = normalizar(q.trim())
  if (!n) return true
  return [p.nombre, p.subcategoria, p.localidad, ...p.tags].some((t) => normalizar(t).includes(n))
}

export function SearchBox({ tema, lugares, valor, onValor, onElegir }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)
  const idLista = useId()
  const sugerencias = useMemo(() => {
    const n = normalizar(valor.trim())
    if (!n) return []
    // Primero coincidencias por nombre, luego por tag/subcategoría.
    const porNombre = lugares.filter((p) => normalizar(p.nombre).includes(n))
    const porOtro = lugares.filter((p) => !porNombre.includes(p) && coincide(p, valor))
    return [...porNombre, ...porOtro].slice(0, 6)
  }, [lugares, valor])

  const elegir = (p: Place) => { onElegir(p); setAbierto(false) }

  return (
    <div className="relative min-w-0 flex-1">
      <div className="vidrio flex h-12 items-center gap-2 rounded-full px-4 focus-within:ring-2 focus-within:ring-acento">
        <span className="text-suave" aria-hidden>🔍</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={abierto && sugerencias.length > 0}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-label="Buscar por nombre o etiqueta"
          placeholder="Buscar lugares, termas, café…"
          value={valor}
          onChange={(e) => { onValor(e.target.value); setAbierto(true); setActivo(0) }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(e) => {
            if (!sugerencias.length) return
            if (e.key === 'ArrowDown') { e.preventDefault(); setActivo((a) => (a + 1) % sugerencias.length) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActivo((a) => (a - 1 + sugerencias.length) % sugerencias.length) }
            if (e.key === 'Enter') { e.preventDefault(); elegir(sugerencias[activo]) }
            if (e.key === 'Escape') setAbierto(false)
          }}
          className="min-w-0 flex-1 bg-transparent text-base focus-visible:outline-none text-texto outline-none placeholder:text-suave [&::-webkit-search-cancel-button]:hidden"
        />
        {valor && (
          <button type="button" onClick={() => onValor('')} className="grid h-9 w-9 place-items-center rounded-full text-suave" aria-label="Borrar búsqueda">
            ✕
          </button>
        )}
      </div>
      {abierto && sugerencias.length > 0 && (
        <ul id={idLista} role="listbox" className="vidrio absolute inset-x-0 top-14 z-30 overflow-hidden rounded-2xl py-1">
          {sugerencias.map((p, i) => {
            const g = GRUPO_POR_ID[p.categoria_principal]
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === activo}
                onMouseDown={(e) => { e.preventDefault(); elegir(p) }}
                className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 ${i === activo ? 'bg-white/10' : ''}`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color[tema], boxShadow: `0 0 8px ${g.color[tema]}` }} />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{p.nombre}</span>
                  <span className="block truncate text-xs text-suave">{p.subcategoria} · {p.localidad}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
