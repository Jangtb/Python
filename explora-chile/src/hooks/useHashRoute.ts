import { useEffect, useState } from 'react'

/** Ruteo mínimo por hash (#/lugar/slug): funciona en GitHub Pages y dentro de Capacitor. */
export function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const fn = () => setHash(window.location.hash)
    window.addEventListener('hashchange', fn)
    return () => window.removeEventListener('hashchange', fn)
  }, [])
  const m = hash.match(/^#\/lugar\/([\w-]+)/)
  return { slugFicha: m ? m[1] : null }
}

export const abrirFicha = (slug: string) => { window.location.hash = `/lugar/${slug}` }
export const cerrarFicha = () => {
  if (window.history.length > 1 && window.location.hash.startsWith('#/lugar/')) window.history.back()
  else window.location.hash = ''
}
