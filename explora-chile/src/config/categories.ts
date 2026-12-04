import type { Tema } from './map'

export type GrupoId = 'que-hacer' | 'comer-beber' | 'servicios-compras' | 'bienestar-cultura'

export interface Grupo {
  id: GrupoId
  nombre: string
  corto: string
  icono: string
  color: Record<Tema, string>
  subcategorias: string[]
}

export const GRUPOS: Grupo[] = [
  {
    id: 'que-hacer', nombre: 'Qué hacer', corto: 'Qué hacer', icono: '🧗',
    color: { noche: '#22D3EE', dia: '#0E7490' },
    subcategorias: ['turismo', 'entretenimiento', 'alojamiento', 'educación'],
  },
  {
    id: 'comer-beber', nombre: 'Comer y beber', corto: 'Comer y beber', icono: '🍽️',
    color: { noche: '#FB923C', dia: '#C2410C' },
    subcategorias: ['comida'],
  },
  {
    id: 'servicios-compras', nombre: 'Servicios y compras', corto: 'Servicios', icono: '🛍️',
    color: { noche: '#A78BFA', dia: '#6D28D9' },
    subcategorias: ['compras', 'servicios'],
  },
  {
    id: 'bienestar-cultura', nombre: 'Bienestar, salud y cultura', corto: 'Bienestar y cultura', icono: '🌿',
    color: { noche: '#F472B6', dia: '#BE185D' },
    subcategorias: ['bienestar', 'salud', 'cultura'],
  },
]

export const GRUPO_POR_ID = Object.fromEntries(GRUPOS.map((g) => [g.id, g])) as Record<GrupoId, Grupo>

/** Colores de capas que no son categorías. */
export const COLORES_CAPAS: Record<'eventos' | 'rutas' | 'usuario' | 'volcan', Record<Tema, string>> = {
  eventos: { noche: '#FDE047', dia: '#A16207' },
  rutas: { noche: '#4ADE80', dia: '#15803D' },
  usuario: { noche: '#60A5FA', dia: '#1D4ED8' },
  volcan: { noche: '#F87171', dia: '#B91C1C' },
}
