import type { GrupoId } from '../config/categories'

/** Precisión de las coordenadas (la web casi nunca trae coordenadas: se geocodificó la dirección). */
export type Ubicacion = 'exacta' | 'calle' | 'sector' | 'aproximada'

/** Ficha de un comercio o servicio (hoy: copia de las fichas de explorapucon.cl). */
export interface Place {
  id: string
  slug: string
  nombre: string
  descripcion_corta: string
  descripcion: string
  categoria_principal: GrupoId
  subcategoria: string
  localidad: string
  lat: number
  lng: number
  direccion: string
  ubicacion: Ubicacion
  foto_url: string
  /** null = todavía sin reseñas. */
  rating: number | null
  n_resenas: number
  /** Vacío si la web no lo informa. */
  horario: string
  telefono: string
  web: string
  instagram: string
  /** Ficha original en la web. */
  url_fuente: string
  /** Plan pagado: pin con anillo y brillo más fuerte. */
  destacado: boolean
  tags: string[]
}

export interface EventItem {
  id: string
  titulo: string
  fecha: string // YYYY-MM-DD
  hora: string
  lugar: string
  localidad: string
  lat: number
  lng: number
  descripcion: string
}

export interface RouteProps {
  id: string
  nombre: string
  dificultad: 'baja' | 'media' | 'alta'
  distancia_km: number
  duracion: string
  desnivel_m: number
}

export interface RouteCollection {
  type: 'FeatureCollection'
  features: { type: 'Feature'; geometry: { type: 'LineString'; coordinates: [number, number][] }; properties: RouteProps }[]
}

export interface WeatherDay { dia: string; min: number; max: number; icono: string }
export interface WeatherLocalidad {
  localidad: string
  actual: { temp: number; icono: string; descripcion: string }
  pronostico: WeatherDay[]
}
export interface WeatherReport {
  actualizado: string
  alerta_volcan: { volcan: string; nivel: 'Verde' | 'Amarilla' | 'Naranja' | 'Roja'; descripcion: string; fuente: string }
  localidades: WeatherLocalidad[]
}
