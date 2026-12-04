import { useEffect, useRef } from 'react'
import { AttributionControl, Map as MlMap, Marker, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// El worker de MapLibre 6 es un archivo autónomo: Vite lo copia y aquí se le indica la URL
// (funciona en desarrollo, en GitHub Pages y dentro de Capacitor).
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { COLORES_CAPAS } from '../config/categories'
import { LIMITES, MAP_PROVIDER, VISTA_INICIAL, VOLCAN, type Tema } from '../config/map'
import type { EventItem, Place, RouteCollection } from '../data'
import { formatoFecha, type LngLat } from '../lib/geo'
import type { Fase } from '../lib/sol'
import { CAPAS_INTERACTIVAS, SRC, agregarCapas, radioHalo, visibilidad } from './layers/appLayers'

export interface Enfoque { lng: number; lat: number; zoom?: number; clave: number }
export interface Relleno { top: number; bottom: number; left: number; right: number }

interface Props {
  tema: Tema
  /** Amanecer y atardecer tiñen el mapa con luz cálida. */
  fase: Fase
  lugares: Place[]
  eventos: EventItem[]
  rutas: RouteCollection | null
  capas: { eventos: boolean; rutas: boolean }
  seleccionado: Place | null
  posicionUsuario: LngLat | null
  enfoque: Enfoque | null
  relleno: Relleno
  onLugar: (id: string) => void
  onEvento: (id: string) => void
  onRuta: (id: string) => void
  onFondo: () => void
}

const INTERACTIVAS = Object.values(CAPAS_INTERACTIVAS)
setWorkerUrl(urlWorker)

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
/** Desfase estable por id, para que los pins no "respiren" todos a la vez. */
const desfase = (id: string) => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0; return (Math.abs(h) % 628) / 100 }

export function MapView(props: Props) {
  const contenedor = useRef<HTMLDivElement>(null)
  const mapa = useRef<MlMap | null>(null)
  const ultimo = useRef(props)
  ultimo.current = props
  const temaCargado = useRef<Tema>(props.tema)
  const marcadorUsuario = useRef<Marker | null>(null)
  const marcadorVolcan = useRef<Marker | null>(null)

  // ---- sincroniza las fuentes GeoJSON con el estado de React
  const sincronizar = () => {
    const map = mapa.current
    if (!map || !map.getSource(SRC.lugares)) return
    const p = ultimo.current
    const fuente = (id: string) => map.getSource(id) as GeoJSONSource
    fuente(SRC.lugares).setData({
      type: 'FeatureCollection',
      features: p.lugares.map((l) => ({
        type: 'Feature', id: l.id,
        geometry: { type: 'Point', coordinates: [l.lng, l.lat] },
        properties: { id: l.id, grupo: l.categoria_principal, destacado: l.destacado, aprox: l.ubicacion === 'aproximada', fase: desfase(l.id) },
      })),
    })
    fuente(SRC.seleccion).setData({
      type: 'FeatureCollection',
      features: p.seleccionado
        ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [p.seleccionado.lng, p.seleccionado.lat] }, properties: {} }]
        : [],
    })
    fuente(SRC.eventos).setData({
      type: 'FeatureCollection',
      features: p.eventos.map((e) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [e.lng, e.lat] },
        properties: { id: e.id, fechaCorta: formatoFecha(e.fecha) },
      })),
    })
    if (p.rutas) fuente(SRC.rutas).setData(p.rutas as unknown as GeoJSON.FeatureCollection)
    visibilidad(map, 'eventos', p.capas.eventos)
    visibilidad(map, 'rutas', p.capas.rutas)
  }

  // ---- inicialización (una sola vez)
  useEffect(() => {
    if (!contenedor.current) return
    // Entrada de película: parte alejado y girado, y "aterriza" sobre Pucón y el volcán.
    const intro = !sinMovimiento()
    const map = new MlMap({
      container: contenedor.current,
      style: MAP_PROVIDER.estilos[props.tema],
      center: VISTA_INICIAL.center,
      zoom: intro ? VISTA_INICIAL.zoom - 1.6 : VISTA_INICIAL.zoom,
      pitch: intro ? 0 : VISTA_INICIAL.pitch,
      bearing: intro ? -35 : VISTA_INICIAL.bearing,
      maxBounds: LIMITES,
      maxPitch: 60,
      attributionControl: false,
      fadeDuration: 250,
    })
    mapa.current = map
    // En escritorio el panel lateral tapa la izquierda: el centro visual se corre a la derecha.
    if (props.relleno.left > 100) map.setPadding({ top: 0, bottom: 0, right: 0, left: props.relleno.left })
    map.addControl(new AttributionControl({ compact: false, customAttribution: MAP_PROVIDER.atribucionExtra }), 'bottom-right')

    map.on('style.load', () => {
      agregarCapas(map, temaCargado.current)
      sincronizar()
      animarAparicion(map)
    })
    if (intro) map.once('load', () => map.easeTo({ ...VISTA_INICIAL, duration: 2800, easing: (k) => 1 - (1 - k) ** 3 }))

    // Pins que respiran y onda expansiva en el lugar elegido (~25 fps, se pausa si la pestaña no está visible).
    let raf = 0
    let ultimoCuadro = 0
    const animar = (t: number) => {
      raf = requestAnimationFrame(animar)
      if (t - ultimoCuadro < 40 || document.hidden || !map.getLayer('lugares-halo')) return
      ultimoCuadro = t
      const s = t / 1000
      map.setPaintProperty('lugares-halo', 'circle-radius', radioHalo(s * 1.6) as never)
      const k = (s % 1.8) / 1.8
      map.setPaintProperty('seleccion-onda', 'circle-radius', 19 + k * 34)
      map.setPaintProperty('seleccion-onda', 'circle-stroke-opacity', 0.85 * (1 - k))
    }
    if (!sinMovimiento()) raf = requestAnimationFrame(animar)

    // Clicks
    map.on('click', CAPAS_INTERACTIVAS.cluster, async (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (!f) return
      const zoom = await (map.getSource(SRC.lugares) as GeoJSONSource).getClusterExpansionZoom(f.properties.cluster_id as number)
      const [lng, lat] = (f.geometry as GeoJSON.Point).coordinates
      map.easeTo({ center: [lng, lat], zoom: zoom + 0.3, duration: 600 })
    })
    map.on('click', CAPAS_INTERACTIVAS.lugar, (e) => { const id = e.features?.[0]?.properties.id; if (id) ultimo.current.onLugar(id) })
    map.on('click', CAPAS_INTERACTIVAS.evento, (e) => { const id = e.features?.[0]?.properties.id; if (id) ultimo.current.onEvento(id) })
    map.on('click', CAPAS_INTERACTIVAS.ruta, (e) => { const id = e.features?.[0]?.properties.id; if (id) ultimo.current.onRuta(id) })
    map.on('click', (e) => {
      const capas = INTERACTIVAS.filter((c) => map.getLayer(c))
      if (!map.queryRenderedFeatures(e.point, { layers: capas }).length) ultimo.current.onFondo()
    })
    for (const c of INTERACTIVAS) {
      map.on('mouseenter', c, () => { map.getCanvas().style.cursor = 'pointer' })
      map.on('mouseleave', c, () => { map.getCanvas().style.cursor = '' })
    }

    // Volcán como referencia visual permanente.
    const el = document.createElement('div')
    el.className = 'marcador-volcan'
    el.style.setProperty('--c', COLORES_CAPAS.volcan[props.tema])
    el.setAttribute('aria-label', `${VOLCAN.nombre}, ${VOLCAN.altura_m} metros`)
    el.innerHTML = `<span class="brasa"></span><span class="triangulo"></span><span class="etiqueta">${VOLCAN.nombre} · ${VOLCAN.altura_m.toLocaleString('es-CL')} m</span>`
    marcadorVolcan.current = new Marker({ element: el, anchor: 'bottom' }).setLngLat([VOLCAN.lng, VOLCAN.lat]).addTo(map)

    const ro = new ResizeObserver(() => map.resize())
    ro.observe(contenedor.current)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); map.remove(); mapa.current = null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---- datos y capas
  useEffect(sincronizar, [props.lugares, props.eventos, props.rutas, props.seleccionado, props.capas])

  // ---- cambio noche/día: nuevo estilo base y se vuelven a agregar las capas en 'style.load'
  useEffect(() => {
    const map = mapa.current
    if (!map || temaCargado.current === props.tema) return
    temaCargado.current = props.tema
    map.setStyle(MAP_PROVIDER.estilos[props.tema], { diff: false })
    marcadorVolcan.current?.getElement().style.setProperty('--c', COLORES_CAPAS.volcan[props.tema])
  }, [props.tema])

  // ---- mi posición con pulso
  useEffect(() => {
    const map = mapa.current
    if (!map || !props.posicionUsuario) return
    if (!marcadorUsuario.current) {
      const el = document.createElement('div')
      el.className = 'marcador-usuario'
      el.setAttribute('aria-label', 'Tu ubicación')
      el.innerHTML = '<span class="pulso"></span><span class="punto"></span>'
      marcadorUsuario.current = new Marker({ element: el }).setLngLat(props.posicionUsuario).addTo(map)
    } else {
      marcadorUsuario.current.setLngLat(props.posicionUsuario)
    }
  }, [props.posicionUsuario])

  // ---- volar a un punto
  useEffect(() => {
    const map = mapa.current
    const e = props.enfoque
    if (!map || !e) return
    map.flyTo({
      center: [e.lng, e.lat],
      zoom: Math.max(map.getZoom(), e.zoom ?? 14),
      padding: ultimo.current.relleno,
      speed: 1.4,
      curve: 1.4,
      essential: true,
    })
  }, [props.enfoque])

  // Envoltorio absoluto: maplibre-gl.css fija `position: relative` en el contenedor del mapa.
  return (
    <div className="absolute inset-0">
      <div ref={contenedor} className="h-full w-full" role="application" aria-label="Mapa de Pucón y la zona lacustre" />
      <div className={`luz-mapa luz-${props.fase}`} aria-hidden />
    </div>
  )
}

/** Los pins aparecen con un fundido suave al cargar el estilo. */
function animarAparicion(map: MlMap) {
  const capas = ['lugares-halo', 'lugares-nucleo', 'lugares-anillo', 'lugares-cluster-halo', 'lugares-cluster-nucleo', 'lugares-cluster-numero']
  const base = new Map<string, unknown>()
  for (const c of capas) {
    const prop = c.endsWith('numero') ? 'text-opacity' : 'circle-opacity'
    base.set(c, map.getPaintProperty(c, prop) ?? 1)
  }
  const inicio = performance.now()
  const duracion = 650
  const paso = (t: number) => {
    if (!map.getStyle()) return
    const k = Math.min(1, (t - inicio) / duracion)
    const f = 1 - (1 - k) ** 3
    for (const c of capas) {
      if (!map.getLayer(c)) continue
      const prop = c.endsWith('numero') ? 'text-opacity' : 'circle-opacity'
      map.setPaintProperty(c, prop, (k >= 1 ? base.get(c) : ['*', f, base.get(c)]) as never)
    }
    if (k < 1) requestAnimationFrame(paso)
  }
  requestAnimationFrame(paso)
}
