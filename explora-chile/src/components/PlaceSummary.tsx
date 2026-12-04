import { GRUPO_POR_ID } from '../config/categories'
import type { Tema } from '../config/map'
import type { Place } from '../data'
import { formatoDistancia, urlComoLlegar } from '../lib/geo'
import { Accion, Estrellas, Etiqueta, Foto } from './ui'

interface Props {
  lugar: Place
  tema: Tema
  distanciaKm?: number
  favorito: boolean
  onFavorito: () => void
  onFicha: () => void
}

export function PlaceSummary({ lugar, tema, distanciaKm, favorito, onFavorito, onFicha }: Props) {
  const g = GRUPO_POR_ID[lugar.categoria_principal]
  return (
    <article className="pr-10">
      <div className="flex gap-3">
        <Foto src={lugar.foto_url} grupo={lugar.categoria_principal} className="h-24 w-28 shrink-0 rounded-2xl object-cover" />
        <div className="min-w-0">
          <h2 className="text-lg font-bold leading-tight">{lugar.nombre}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Etiqueta color={g.color[tema]}>{g.nombre}</Etiqueta>
            {lugar.destacado && <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-500 noche:text-amber-300">Destacado</span>}
          </div>
          <p className="mt-1.5 text-sm text-suave">{lugar.subcategoria} · {lugar.localidad}{distanciaKm !== undefined ? ` · ${formatoDistancia(distanciaKm)}` : ''}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Estrellas rating={lugar.rating} n={lugar.n_resenas} />
        {lugar.horario && <span className="text-suave"><span aria-hidden>🕒</span> {lugar.horario}</span>}
        {lugar.ubicacion === 'aproximada' && <span className="text-suave"><span aria-hidden>📍</span> Ubicación aproximada</span>}
      </div>
      <div className="-mr-10 mt-4 grid grid-cols-2 gap-2">
        <Accion href={urlComoLlegar(lugar.lat, lugar.lng)} icono="🧭">Cómo llegar</Accion>
        {lugar.telefono
          ? <Accion href={`tel:${lugar.telefono.replace(/\s/g, '')}`} icono="📞">Llamar</Accion>
          : <Accion href={lugar.instagram || lugar.web || lugar.url_fuente} icono="🔗">{lugar.instagram ? 'Instagram' : 'Sitio web'}</Accion>}
        <Accion onClick={onFavorito} icono={favorito ? '♥' : '♡'} pressed={favorito}>{favorito ? 'En favoritos' : 'Favorito'}</Accion>
        <Accion onClick={onFicha} icono="📄">Ver ficha</Accion>
      </div>
    </article>
  )
}
