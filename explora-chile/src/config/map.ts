// Configuración del mapa base. Cambia aquí el proveedor sin tocar los componentes.
// Mapa SATELITAL (Esri World Imagery, sin token) en dos versiones:
//   · día: la imagen satelital tal cual, con nombres y caminos encima.
//   · noche: la misma imagen oscurecida y teñida de azul, con caminos cálidos como luces de ciudad.
// ⚠️ Esri permite este uso para prototipos con atribución; para producción hay que revisar
// sus condiciones (o usar otro proveedor satelital, p. ej. MapTiler o Mapbox, con token).
import type { StyleSpecification } from 'maplibre-gl'

export type Tema = 'noche' | 'dia'

/** Colores del fondo nocturno aplicados sobre el estilo base para darle un tono azul noche. */
export const TINTE_NOCHE = { fondo: '#0b1020', agua: '#0c1a33', tierra: '#0d1326', parque: '#0e1a26' }

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services'
const ATRIB_ESRI = '© Esri, Maxar, Earthstar Geographics'

function estiloSatelital(tema: Tema): StyleSpecification {
  const noche = tema === 'noche'
  const raster = (ruta: string, attribution?: string) => ({
    type: 'raster' as const, tiles: [`${ESRI}/${ruta}/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: 19,
    ...(attribution ? { attribution } : {}),
  })
  return {
    version: 8,
    name: noche ? 'Satélite nocturno' : 'Satélite diurno',
    // Tipografías para las etiquetas propias (números de clusters, fechas de eventos).
    glyphs: 'https://tiles.basemaps.cartocdn.com/fonts/{fontstack}/{range}.pbf',
    sources: {
      satelite: raster('World_Imagery', ATRIB_ESRI),
      caminos: raster('Reference/World_Transportation'),
      nombres: raster('Reference/World_Boundaries_and_Places'),
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': noche ? TINTE_NOCHE.fondo : '#dfe6ee' } },
      {
        id: 'satelite', type: 'raster', source: 'satelite',
        paint: noche
          ? { 'raster-opacity': 0.82, 'raster-brightness-max': 0.5, 'raster-saturation': -0.55, 'raster-contrast': 0.12, 'raster-fade-duration': 200 }
          : { 'raster-saturation': 0.08, 'raster-contrast': 0.04, 'raster-fade-duration': 200 },
      },
      {
        id: 'caminos', type: 'raster', source: 'caminos', minzoom: 9,
        paint: noche
          // Caminos ámbar, como el brillo de la ciudad vista desde el aire.
          ? { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 14, 0.38], 'raster-hue-rotate': 25, 'raster-saturation': 0.5, 'raster-brightness-max': 0.85 }
          : { 'raster-opacity': 0.55 },
      },
      {
        id: 'nombres', type: 'raster', source: 'nombres',
        paint: noche ? { 'raster-opacity': 0.9, 'raster-brightness-min': 0.15 } : { 'raster-opacity': 0.95 },
      },
    ],
  }
}

export const MAP_PROVIDER = {
  nombre: 'Esri World Imagery',
  estilos: { noche: estiloSatelital('noche'), dia: estiloSatelital('dia') } satisfies Record<Tema, StyleSpecification>,
  // Se suma a la atribución de las fuentes del estilo.
  atribucionExtra: 'Comercios: <a href="https://explorapucon.cl" target="_blank" rel="noopener">explorapucon.cl</a>',
}

/** Tipografía disponible en el servidor de glifos de CARTO (para etiquetas propias). */
export const FUENTE_ETIQUETAS = ['Montserrat SemiBold', 'Open Sans Bold', 'Noto Sans Regular']

/** Pucón abajo y el volcán Villarrica arriba, ambos a la vista al abrir. */
export const VISTA_INICIAL = {
  center: [-71.952, -39.35] as [number, number],
  zoom: 10.95,
  pitch: 38,
  bearing: 0,
}

/** Zona lacustre: Villarrica – Pucón – Caburgua – Curarrehue. */
export const LIMITES: [[number, number], [number, number]] = [
  [-72.75, -39.75],
  [-71.25, -38.85],
]

export const VOLCAN = { nombre: 'Volcán Villarrica', altura_m: 2847, lng: -71.939, lat: -39.42 }

