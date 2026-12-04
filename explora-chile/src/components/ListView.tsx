import { GRUPO_POR_ID } from '../config/categories'
import type { Tema } from '../config/map'
import type { Place } from '../data'
import { formatoDistancia } from '../lib/geo'
import { Foto } from './ui'

export type Orden = 'distancia' | 'nombre'

interface Props {
  tema: Tema
  lugares: Place[]
  distancias: Map<string, number> | null
  orden: Orden
  onOrden: (o: Orden) => void
  esFavorito: (id: string) => boolean
  onFavorito: (id: string) => void
  onElegir: (p: Place) => void
  onLimpiar: () => void
}

export function ListView(p: Props) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-suave" aria-live="polite">
          {p.lugares.length} {p.lugares.length === 1 ? 'lugar' : 'lugares'}
        </p>
        <div className="vidrio flex rounded-full p-1" role="radiogroup" aria-label="Ordenar lista">
          {(['nombre', 'distancia'] as const).map((o) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={p.orden === o}
              onClick={() => p.onOrden(o)}
              className={`min-h-10 rounded-full px-3 text-sm font-semibold transition ${p.orden === o ? 'bg-acento text-white noche:text-[#0b1020]' : 'text-suave'}`}
            >
              {o === 'distancia' ? 'Más cerca' : 'A–Z'}
            </button>
          ))}
        </div>
      </div>

      {p.lugares.length === 0 && (
        <div className="vidrio rounded-2xl p-6 text-center">
          <p className="font-semibold">No encontramos lugares con esos filtros.</p>
          <button type="button" onClick={p.onLimpiar} className="mt-3 min-h-11 rounded-full bg-acento px-5 font-semibold text-[#0b1020]">
            Limpiar filtros
          </button>
        </div>
      )}

      <ul className="flex flex-col gap-3">
        {p.lugares.map((l) => {
          const g = GRUPO_POR_ID[l.categoria_principal]
          const c = g.color[p.tema]
          const fav = p.esFavorito(l.id)
          const km = p.distancias?.get(l.id)
          return (
            <li key={l.id} className="vidrio relative flex gap-3 rounded-2xl p-2.5" style={l.destacado ? { boxShadow: `0 0 0 1px ${c}, 0 0 22px color-mix(in srgb, ${c} 35%, transparent)` } : undefined}>
              <button type="button" onClick={() => p.onElegir(l)} className="flex min-w-0 flex-1 gap-3 text-left">
                <Foto src={l.foto_url} grupo={l.categoria_principal} className="h-20 w-20 shrink-0 rounded-xl object-cover" loading="lazy" />
                <span className="min-w-0 py-0.5">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c, boxShadow: `0 0 8px ${c}` }} aria-hidden />
                    <span className="truncate font-bold">{l.nombre}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-suave">{l.subcategoria} · {l.localidad}</span>
                  <span className="mt-1 flex items-center gap-3 text-sm">
                    {l.horario ? <span className="truncate text-suave">🕒 {l.horario.split(' · ')[0]}</span> : <span className="truncate text-suave">{l.descripcion_corta}</span>}
                    {km !== undefined && <span className="text-suave">{formatoDistancia(km)}</span>}
                    {l.destacado && <span className="text-xs font-semibold" style={{ color: c }}>Destacado</span>}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => p.onFavorito(l.id)}
                aria-pressed={fav}
                aria-label={fav ? `Quitar ${l.nombre} de favoritos` : `Agregar ${l.nombre} a favoritos`}
                className={`grid h-11 w-11 shrink-0 place-items-center self-center rounded-full text-xl ${fav ? 'text-pink-400' : 'text-suave'}`}
              >
                {fav ? '♥' : '♡'}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
