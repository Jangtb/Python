import { GRUPOS, type GrupoId } from '../config/categories'
import type { Tema } from '../config/map'

interface Props {
  tema: Tema
  grupos: GrupoId[]
  onGrupos: (g: GrupoId[]) => void
  localidades: string[]
  localidad: string
  onLocalidad: (l: string) => void
  soloFavoritos: boolean
  onSoloFavoritos: (v: boolean) => void
  nFavoritos: number
}

const chip = 'flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition active:scale-95'

export function CategoryChips(p: Props) {
  const todos = p.grupos.length === 0 && !p.soloFavoritos
  const alternar = (id: GrupoId) =>
    p.onGrupos(p.grupos.includes(id) ? p.grupos.filter((g) => g !== id) : [...p.grupos, id])

  return (
    <div className="sin-barra -mx-3 flex gap-2 overflow-x-auto px-3 pb-1" role="toolbar" aria-label="Filtrar por categoría">
      <label className={`${chip} vidrio relative pr-3`}>
        <span aria-hidden>📍</span>
        <span className="sr-only">Localidad</span>
        <select
          value={p.localidad}
          onChange={(e) => p.onLocalidad(e.target.value)}
          className="appearance-none bg-transparent pr-5 font-semibold text-texto outline-none"
        >
          <option value="">Toda la zona</option>
          {p.localidades.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-3 text-suave" aria-hidden>▾</span>
      </label>
      <button
        type="button"
        className={`${chip} vidrio ${todos ? 'ring-2 ring-acento' : ''}`}
        aria-pressed={todos}
        onClick={() => { p.onGrupos([]); p.onSoloFavoritos(false) }}
      >
        Todo
      </button>
      {GRUPOS.map((g) => {
        const activo = p.grupos.includes(g.id)
        const c = g.color[p.tema]
        return (
          <button
            key={g.id}
            type="button"
            aria-pressed={activo}
            onClick={() => alternar(g.id)}
            className={`${chip} vidrio`}
            style={activo ? { boxShadow: `0 0 0 2px ${c}, 0 0 18px color-mix(in srgb, ${c} 55%, transparent)` } : undefined}
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} aria-hidden />
            {g.nombre}
          </button>
        )
      })}
      <button
        type="button"
        aria-pressed={p.soloFavoritos}
        onClick={() => p.onSoloFavoritos(!p.soloFavoritos)}
        className={`${chip} vidrio ${p.soloFavoritos ? 'ring-2 ring-pink-400' : ''}`}
      >
        <span aria-hidden>{p.soloFavoritos ? '♥' : '♡'}</span> Favoritos{p.nFavoritos ? ` (${p.nFavoritos})` : ''}
      </button>
    </div>
  )
}
