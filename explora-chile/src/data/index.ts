import type { PlacesRepository } from './PlacesRepository'
import { MockPlacesRepository } from './mock/MockPlacesRepository'

export type { PlacesRepository } from './PlacesRepository'
export * from './types'

// Para conectar WordPress: crear WordPressPlacesRepository y devolverlo aquí.
export const repo: PlacesRepository = new MockPlacesRepository()
