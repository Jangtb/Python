import type { EventItem, Place, RouteCollection, WeatherReport } from './types'

/**
 * Único punto de acceso a datos de la app. Los componentes solo conocen esta interfaz.
 * Hoy: MockPlacesRepository (JSON locales). Mañana: WordPressPlacesRepository, que leerá
 * /wp-json/wp/v2/listing (+ listing-category y listing-location) y mapeará al mismo esquema.
 */
export interface PlacesRepository {
  getPlaces(): Promise<Place[]>
  getPlaceBySlug(slug: string): Promise<Place | undefined>
  getLocalidades(): Promise<string[]>
  getEvents(): Promise<EventItem[]>
  getRoutes(): Promise<RouteCollection>
  getWeather(): Promise<WeatherReport>
}
