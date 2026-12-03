import type { GrupoId } from '../config/categories'

/** Mismo esquema que expondrá la REST API de WordPress (listing). */
export interface Place {
  id: string
  slug: string
  nombre: string
  descripcion_corta: string
  categoria_principal: GrupoId
  subcategoria: string
  localidad: string
  lat: number
  lng: number
  foto_url: string
  rating: number
  n_resenas: number
  horario: string
  telefono: string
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
