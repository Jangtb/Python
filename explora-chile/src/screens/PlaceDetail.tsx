import { motion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { GRUPO_POR_ID } from '../config/categories'
import type { Tema } from '../config/map'
import type { Place } from '../data'
import { formatoDistancia, urlComoLlegar } from '../lib/geo'
import { Accion, Estrellas, Etiqueta, Foto } from '../components/ui'

interface Props {
  lugar: Place
  tema: Tema
  distanciaKm?: number
  favorito: boolean
  onFavorito: () => void
  onVolver: () => void
  onVerEnMapa: () => void
}

const TEXTO_UBICACION = {
  exacta: '',
  calle: 'El pin marca la calle; el número puede variar.',
  sector: 'El pin marca el sector, no la dirección exacta.',
  aproximada: 'La web no indica dirección: el pin es solo una referencia en el centro.',
} as const

export function PlaceDetail({ lugar, tema, distanciaKm, favorito, onFavorito, onVolver, onVerEnMapa }: Props) {
  const g = GRUPO_POR_ID[lugar.categoria_principal]
  const c = g.color[tema]
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => { titulo.current?.focus() }, [lugar.id])

  return (
    <motion.div
      className="fixed inset-0 z-[60] overflow-y-auto bg-fondo"
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
      transition={{ type: 'spring', damping: 30, stiffness: 320 }}
      role="dialog" aria-modal="true" aria-label={`Ficha de ${lugar.nombre}`}
    >
      <div className="relative mx-auto max-w-2xl">
        <div className="relative h-60 overflow-hidden">
          <Foto src={lugar.foto_url} grupo={lugar.categoria_principal} className="h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-fondo via-transparent to-transparent" />
          <button type="button" onClick={onVolver} className="vidrio absolute left-3 top-[calc(0.75rem+env(safe-area-inset-top))] flex h-12 items-center gap-2 rounded-full px-4 font-semibold">
            <span aria-hidden>←</span> Volver
          </button>
        </div>
        <div className="relative -mt-8 px-4 pb-10">
          <div className="flex flex-wrap items-center gap-2">
            <Etiqueta color={c}>{g.nombre}</Etiqueta>
            {lugar.destacado && <span className="rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-600 noche:text-amber-300">Destacado</span>}
          </div>
          <h1 ref={titulo} tabIndex={-1} className="mt-2 text-2xl font-bold outline-none">{lugar.nombre}</h1>
          <p className="mt-1 text-suave">{lugar.subcategoria} · {lugar.localidad}{distanciaKm !== undefined ? ` · a ${formatoDistancia(distanciaKm)}` : ''}</p>
          <div className="mt-2"><Estrellas rating={lugar.rating} n={lugar.n_resenas} /></div>
          <p className="mt-4 leading-relaxed">{lugar.descripcion || lugar.descripcion_corta}</p>

          <dl className="mt-5 grid gap-2 sm:grid-cols-2">
            {lugar.direccion && (
              <div className="vidrio rounded-2xl p-3 sm:col-span-2">
                <dt className="text-xs text-suave">Dirección</dt>
                <dd className="font-semibold">{lugar.direccion}</dd>
                {lugar.ubicacion !== 'exacta' && <dd className="mt-1 text-xs text-suave">{TEXTO_UBICACION[lugar.ubicacion]}</dd>}
              </div>
            )}
            {lugar.horario && <div className="vidrio rounded-2xl p-3"><dt className="text-xs text-suave">Horario</dt><dd className="font-semibold">{lugar.horario}</dd></div>}
            {lugar.telefono && <div className="vidrio rounded-2xl p-3"><dt className="text-xs text-suave">Teléfono</dt><dd className="font-semibold">{lugar.telefono}</dd></div>}
          </dl>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <Accion href={urlComoLlegar(lugar.lat, lugar.lng)} icono="🧭">Cómo llegar</Accion>
            {lugar.telefono && <Accion href={`tel:${lugar.telefono.replace(/\s/g, '')}`} icono="📞">Llamar</Accion>}
            {lugar.web && <Accion href={lugar.web} icono="🌐">Sitio web</Accion>}
            {lugar.instagram && <Accion href={lugar.instagram} icono="📸">Instagram</Accion>}
            <Accion onClick={onFavorito} icono={favorito ? '♥' : '♡'} pressed={favorito}>{favorito ? 'En favoritos' : 'Favorito'}</Accion>
            <Accion onClick={onVerEnMapa} icono="🗺️">Ver en el mapa</Accion>
          </div>

          <ul className="mt-5 flex flex-wrap gap-2" aria-label="Etiquetas">
            {lugar.tags.map((t) => (
              <li key={t} className="rounded-full border border-borde px-3 py-1 text-sm text-suave">#{t}</li>
            ))}
          </ul>
          <p className="mt-8 text-xs text-suave">
            Datos copiados de la{' '}
            <a href={lugar.url_fuente} target="_blank" rel="noopener noreferrer" className="underline">ficha en explorapucon.cl</a>.
            Más adelante se leerán directo desde la web.
          </p>
        </div>
      </div>
    </motion.div>
  )
}
