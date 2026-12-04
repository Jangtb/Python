import type { AddLayerObject, Map as MlMap } from 'maplibre-gl'
import { COLORES_CAPAS, GRUPOS } from '../../config/categories'
import { FUENTE_ETIQUETAS, TINTE_NOCHE, type Tema } from '../../config/map'

export const SRC = { lugares: 'app-lugares', seleccion: 'app-seleccion', eventos: 'app-eventos', rutas: 'app-rutas' } as const
export const CAPAS_INTERACTIVAS = { cluster: 'lugares-cluster-nucleo', lugar: 'lugares-nucleo', evento: 'eventos-nucleo', ruta: 'rutas-nucleo' }

const vacio = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection

// Cuenta por grupo dentro de cada cluster, para pintarlo con el color dominante.
const clusterProperties = Object.fromEntries(
  GRUPOS.map((g) => [`n_${g.id}`, ['+', ['case', ['==', ['get', 'grupo'], g.id], 1, 0]]]),
) as Record<string, [unknown, unknown]>

function colorPorGrupo(tema: Tema): unknown {
  return ['match', ['get', 'grupo'], ...GRUPOS.flatMap((g) => [g.id, g.color[tema]]), '#ffffff']
}

function colorDominante(tema: Tema): unknown {
  const conteos = GRUPOS.map((g) => ['get', `n_${g.id}`])
  return [
    'let', 'm', ['max', ...conteos],
    ['case', ...GRUPOS.flatMap((g, i) => [['==', conteos[i], ['var', 'm']], g.color[tema]]), '#ffffff'],
  ]
}

/**
 * Radio del halo de los pins. `t` avanza con el tiempo: cada pin "respira" con su propio
 * desfase (propiedad `fase`), así el mapa nunca se ve quieto.
 */
export function radioHalo(t: number): unknown {
  const base = ['case', ['==', ['get', 'destacado'], true], 30, 19]
  return ['*', base, ['+', 1, ['*', 0.16, ['sin', ['+', t, ['get', 'fase']]]]]]
}

/** Agrega fuentes y capas propias. Se llama en cada 'style.load' (también al cambiar noche/día). */
export function agregarCapas(map: MlMap, tema: Tema) {
  const noche = tema === 'noche'
  const fondo = noche ? TINTE_NOCHE.fondo : '#ffffff'

  if (noche) tintarEstiloNocturno(map) // solo actúa si el mapa base es vectorial

  for (const id of Object.values(SRC)) {
    if (map.getSource(id)) continue
    if (id === SRC.lugares) {
      map.addSource(id, { type: 'geojson', data: vacio, cluster: true, clusterRadius: 48, clusterMaxZoom: 14, clusterProperties })
    } else {
      map.addSource(id, { type: 'geojson', data: vacio })
    }
  }

  const ruta = COLORES_CAPAS.rutas[tema]
  const evento = COLORES_CAPAS.eventos[tema]
  const esCluster: unknown = ['has', 'point_count']
  const noCluster: unknown = ['!', ['has', 'point_count']]
  const dest: unknown = ['==', ['get', 'destacado'], true]
  // Pins sin dirección en la web: más tenues, para no aparentar una precisión que no tienen.
  const aprox: unknown = ['==', ['get', 'aprox'], true]

  const capas = [
    // Rutas de trekking: tres trazos superpuestos = línea que brilla.
    { id: 'rutas-halo', type: 'line', source: SRC.rutas, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ruta, 'line-width': 14, 'line-blur': 10, 'line-opacity': noche ? 0.35 : 0.18 } },
    { id: 'rutas-brillo', type: 'line', source: SRC.rutas, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ruta, 'line-width': 6, 'line-blur': 3, 'line-opacity': noche ? 0.6 : 0.35 } },
    { id: CAPAS_INTERACTIVAS.ruta, type: 'line', source: SRC.rutas, layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': noche ? '#d9fbe5' : ruta, 'line-width': 2.2 } },

    // Clusters luminosos con el color del grupo dominante.
    { id: 'lugares-cluster-halo', type: 'circle', source: SRC.lugares, filter: esCluster,
      paint: { 'circle-color': colorDominante(tema), 'circle-blur': 1,
        'circle-radius': ['step', ['get', 'point_count'], 36, 6, 44, 12, 54], 'circle-opacity': noche ? 0.75 : 0.35 } },
    { id: CAPAS_INTERACTIVAS.cluster, type: 'circle', source: SRC.lugares, filter: esCluster,
      paint: { 'circle-color': fondo, 'circle-opacity': noche ? 0.85 : 0.95,
        'circle-radius': ['step', ['get', 'point_count'], 17, 6, 21, 12, 25],
        'circle-stroke-color': colorDominante(tema), 'circle-stroke-width': 2.5 } },
    { id: 'lugares-cluster-numero', type: 'symbol', source: SRC.lugares, filter: esCluster,
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FUENTE_ETIQUETAS, 'text-size': 14, 'text-allow-overlap': true },
      paint: { 'text-color': noche ? '#ffffff' : '#0f172a' } },

    // Lugares individuales: halo difuso + núcleo nítido. Destacados con más brillo y anillo.
    { id: 'lugares-halo', type: 'circle', source: SRC.lugares, filter: noCluster,
      paint: { 'circle-color': colorPorGrupo(tema), 'circle-blur': 1,
        'circle-radius': radioHalo(0), 'circle-opacity': ['case', dest, noche ? 0.95 : 0.5, aprox, noche ? 0.3 : 0.15, noche ? 0.7 : 0.32] } },
    { id: 'lugares-anillo', type: 'circle', source: SRC.lugares, filter: ['all', noCluster, dest],
      paint: { 'circle-radius': 12, 'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-color': noche ? '#ffffff' : '#0f172a', 'circle-stroke-width': 1.6, 'circle-stroke-opacity': 0.9 } },
    { id: CAPAS_INTERACTIVAS.lugar, type: 'circle', source: SRC.lugares, filter: noCluster,
      paint: { 'circle-color': colorPorGrupo(tema), 'circle-radius': ['case', dest, 7.5, aprox, 5, 6],
        'circle-opacity': ['case', aprox, 0.6, 1], 'circle-stroke-color': fondo, 'circle-stroke-width': 2,
        'circle-stroke-opacity': ['case', aprox, 0.6, 1] } },

    // Lugar seleccionado.
    { id: 'seleccion-onda', type: 'circle', source: SRC.seleccion,
      paint: { 'circle-radius': 19, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 2,
        'circle-stroke-color': noche ? '#ffffff' : '#0f172a', 'circle-stroke-opacity': 0 } },
    { id: 'seleccion-anillo', type: 'circle', source: SRC.seleccion,
      paint: { 'circle-radius': 19, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 3,
        'circle-stroke-color': noche ? '#ffffff' : '#0f172a' } },

    // Eventos: pin con fecha.
    { id: 'eventos-halo', type: 'circle', source: SRC.eventos,
      paint: { 'circle-color': evento, 'circle-blur': 1, 'circle-radius': 18, 'circle-opacity': noche ? 0.6 : 0.3 } },
    { id: CAPAS_INTERACTIVAS.evento, type: 'circle', source: SRC.eventos,
      paint: { 'circle-color': evento, 'circle-radius': 6, 'circle-stroke-color': fondo, 'circle-stroke-width': 2 } },
    { id: 'eventos-fecha', type: 'symbol', source: SRC.eventos,
      layout: { 'text-field': ['get', 'fechaCorta'], 'text-font': FUENTE_ETIQUETAS, 'text-size': 12,
        'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-allow-overlap': false },
      paint: { 'text-color': evento, 'text-halo-color': fondo, 'text-halo-width': 1.6 } },
  ] as unknown as AddLayerObject[]

  for (const capa of capas) if (!map.getLayer(capa.id)) map.addLayer(capa)
}

/** Lleva el estilo oscuro a un azul noche más profundo. */
function tintarEstiloNocturno(map: MlMap) {
  for (const capa of map.getStyle().layers ?? []) {
    try {
      if (capa.type === 'background') map.setPaintProperty(capa.id, 'background-color', TINTE_NOCHE.fondo)
      else if (capa.type === 'fill' && /water|ocean|lake/i.test(capa.id)) map.setPaintProperty(capa.id, 'fill-color', TINTE_NOCHE.agua)
      else if (capa.type === 'fill' && /^park/i.test(capa.id)) map.setPaintProperty(capa.id, 'fill-color', TINTE_NOCHE.parque)
      else if (capa.type === 'fill' && /^(earth|landcover|landuse$)/i.test(capa.id)) map.setPaintProperty(capa.id, 'fill-color', TINTE_NOCHE.tierra)
    } catch {
      /* capa sin esa propiedad: se ignora */
    }
  }
}

export function visibilidad(map: MlMap, prefijo: 'rutas' | 'eventos', visible: boolean) {
  for (const capa of map.getStyle().layers ?? []) {
    if (capa.id.startsWith(prefijo + '-')) map.setLayoutProperty(capa.id, 'visibility', visible ? 'visible' : 'none')
  }
}
