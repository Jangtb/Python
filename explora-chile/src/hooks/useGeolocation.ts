import { useCallback, useState } from 'react'
import type { LngLat } from '../lib/geo'

type Estado = 'inactivo' | 'buscando' | 'ok' | 'error'

export function useGeolocation(onError: (mensaje: string) => void) {
  const [posicion, setPosicion] = useState<LngLat | null>(null)
  const [estado, setEstado] = useState<Estado>('inactivo')

  const localizar = useCallback(
    () =>
      new Promise<LngLat | null>((resolve) => {
        if (!('geolocation' in navigator)) {
          setEstado('error')
          onError('Tu navegador no permite usar la ubicación. Puedes seguir explorando el mapa igual.')
          return resolve(null)
        }
        setEstado('buscando')
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const pos = { lat: p.coords.latitude, lng: p.coords.longitude }
            setPosicion(pos)
            setEstado('ok')
            resolve(pos)
          },
          (e) => {
            setEstado('error')
            onError(
              e.code === e.PERMISSION_DENIED
                ? 'No tenemos permiso para ver tu ubicación. Puedes seguir explorando; si quieres usar “Cerca de mí”, actívala en los ajustes del navegador.'
                : 'No pudimos encontrar tu ubicación ahora. Inténtalo de nuevo en un momento.',
            )
            resolve(null)
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
        )
      }),
    [onError],
  )

  return { posicion, estado, localizar }
}
