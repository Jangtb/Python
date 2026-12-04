// Configuración del mapa base. Cambia aquí el proveedor sin tocar los componentes.
// ⚠️ CARTO es gratuito para prototipos; para producción hay que revisar su licencia
// (o migrar a teselas propias, p. ej. Protomaps/OpenMapTiles).
export type Tema = 'noche' | 'dia'

export const MAP_PROVIDER = {
  nombre: 'CARTO',
  estilos: {
    noche: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    dia: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
  } satisfies Record<Tema, string>,
  // Se suma a la atribución que ya trae el estilo (OpenStreetMap + CARTO).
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

/** Colores del fondo nocturno aplicados sobre el estilo base para darle un tono azul noche. */
export const TINTE_NOCHE = { fondo: '#0b1020', agua: '#0c1a33', tierra: '#0d1326', parque: '#0e1a26' }
