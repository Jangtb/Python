import { COLORES_CAPAS } from '../config/categories'
import type { Tema } from '../config/map'
import type { EventItem, RouteProps } from '../data'
import { formatoFecha, urlComoLlegar } from '../lib/geo'
import { Accion, Etiqueta } from './ui'

export function EventSummary({ evento, tema }: { evento: EventItem; tema: Tema }) {
  return (
    <article className="pr-10">
      <Etiqueta color={COLORES_CAPAS.eventos[tema]}>Evento</Etiqueta>
      <h2 className="mt-2 text-lg font-bold">{evento.titulo}</h2>
      <p className="mt-1 text-sm font-semibold first-letter:uppercase">
        {formatoFecha(evento.fecha, { weekday: 'long', day: 'numeric', month: 'long' })} · {evento.hora} h
      </p>
      <p className="text-sm text-suave">{evento.lugar}, {evento.localidad}</p>
      <p className="mt-2 text-sm">{evento.descripcion}</p>
      <div className="-mr-10 mt-4 grid grid-cols-1">
        <Accion href={urlComoLlegar(evento.lat, evento.lng)} icono="🧭">Cómo llegar</Accion>
      </div>
    </article>
  )
}

export function RouteSummary({ ruta, inicio, tema }: { ruta: RouteProps; inicio: [number, number]; tema: Tema }) {
  return (
    <article className="pr-10">
      <Etiqueta color={COLORES_CAPAS.rutas[tema]}>Ruta de trekking</Etiqueta>
      <h2 className="mt-2 text-lg font-bold">{ruta.nombre}</h2>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        {[
          ['Dificultad', ruta.dificultad],
          ['Distancia', `${ruta.distancia_km.toLocaleString('es-CL')} km`],
          ['Duración', ruta.duracion],
          ['Desnivel', `${ruta.desnivel_m.toLocaleString('es-CL')} m`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl border border-borde px-3 py-2">
            <dt className="text-xs text-suave">{k}</dt>
            <dd className="font-semibold capitalize">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="-mr-10 mt-4 grid grid-cols-1">
        <Accion href={urlComoLlegar(inicio[1], inicio[0])} icono="🧭">Cómo llegar al inicio</Accion>
      </div>
    </article>
  )
}
