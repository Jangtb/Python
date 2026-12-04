import { useCallback, useState } from 'react'
import { guardar, leer } from '../lib/storage'

const CLAVE = 'explora:favoritos'

export function useFavorites() {
  const [ids, setIds] = useState<string[]>(() => leer<string[]>(CLAVE, []))
  const toggle = useCallback((id: string) => {
    setIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      guardar(CLAVE, next)
      return next
    })
  }, [])
  return { favoritos: ids, esFavorito: (id: string) => ids.includes(id), toggle }
}
