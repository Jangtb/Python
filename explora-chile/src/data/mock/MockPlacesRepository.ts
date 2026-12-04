import type { PlacesRepository } from '../PlacesRepository'
import type { EventItem, Place, RouteCollection, WeatherReport } from '../types'
// Comercios reales copiados de las fichas de explorapucon.cl (ver README).
import places from '../explorapucon/places.json'
import events from './events.json'
import weather from './weather.json'
import routesRaw from './routes.geojson?raw'

const ORDEN_LOCALIDADES = ['Pucón', 'Villarrica', 'Caburgua', 'Liucura', 'Coilaco', 'Curarrehue']

export class MockPlacesRepository implements PlacesRepository {
  private readonly lugares = places as unknown as Place[]

  async getPlaces() { return this.lugares }
  async getPlaceBySlug(slug: string) { return this.lugares.find((p) => p.slug === slug) }
  async getLocalidades() {
    const presentes = new Set(this.lugares.map((p) => p.localidad))
    return ORDEN_LOCALIDADES.filter((l) => presentes.has(l))
  }
  async getEvents() { return events as EventItem[] }
  async getRoutes() { return JSON.parse(routesRaw) as RouteCollection }
  async getWeather() { return weather as WeatherReport }
}
