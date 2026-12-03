import { useEffect, useState } from 'react'

export function useMediaQuery(query: string) {
  const [coincide, setCoincide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const fn = () => setCoincide(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [query])
  return coincide
}
