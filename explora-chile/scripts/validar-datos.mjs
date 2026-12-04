// Revisa los datos de lugares (explorapucon.cl) y los mock: npm run validar-datos
import { readFileSync } from 'node:fs'

const leer = (f) => JSON.parse(readFileSync(new URL(`../src/data/${f}`, import.meta.url), 'utf8'))
const lugares = leer('explorapucon/places.json')
const eventos = leer('mock/events.json')
const rutas = leer('mock/routes.geojson')
const GRUPOS = ['que-hacer', 'comer-beber', 'servicios-compras', 'bienestar-cultura']
const enZona = (lat, lng) => lat > -39.75 && lat < -38.85 && lng > -72.75 && lng < -71.25
const errores = []

const slugs = new Set()
for (const p of lugares) {
  if (!GRUPOS.includes(p.categoria_principal)) errores.push(`${p.id}: categoría inválida`)
  if (!enZona(p.lat, p.lng)) errores.push(`${p.id}: fuera de la zona lacustre`)
  if (slugs.has(p.slug)) errores.push(`${p.id}: slug repetido`)
  slugs.add(p.slug)
  if (!['exacta', 'calle', 'sector', 'aproximada'].includes(p.ubicacion)) errores.push(`${p.id}: ubicación inválida`)
  if (!p.nombre?.trim()) errores.push(`${p.id}: sin nombre`)
}
for (const e of eventos) if (!enZona(e.lat, e.lng)) errores.push(`${e.id}: evento fuera de la zona`)
for (const f of rutas.features)
  if (f.geometry.type !== 'LineString' || !f.geometry.coordinates.every(([lng, lat]) => enZona(lat, lng)))
    errores.push(`${f.properties.id}: ruta inválida`)

errores.forEach((e) => console.error('ERROR', e))
console.log(`${lugares.length} lugares, ${eventos.length} eventos, ${rutas.features.length} rutas · ${errores.length} errores`)
process.exit(errores.length ? 1 : 0)
