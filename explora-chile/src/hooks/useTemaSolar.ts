import { useEffect, useMemo, useState } from 'react'
import type { Tema } from '../config/map'
import { calcularSol, faseDelDia, temaSolar, type Fase } from '../lib/sol'
import { guardar, leer } from '../lib/storage'

export type ModoTema = 'auto' | Tema
const SIGUIENTE: Record<ModoTema, ModoTema> = { auto: 'dia', dia: 'noche', noche: 'auto' }
const PUCON = { lat: -39.272, lng: -71.977 }

/**
 * Tema del mapa según el sol de Pucón: claro de día y nocturno de noche.
 * El modo manual (día o noche fijo) se recuerda en el dispositivo.
 */
export function useTemaSolar() {
  const [modo, setModo] = useState<ModoTema>(() => leer<ModoTema>('explora:modo-tema', 'auto'))
  const [ahora, setAhora] = useState(() => new Date())

  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 60_000)
    const alVolver = () => { if (document.visibilityState === 'visible') setAhora(new Date()) }
    document.addEventListener('visibilitychange', alVolver)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', alVolver) }
  }, [])

  useEffect(() => { guardar('explora:modo-tema', modo) }, [modo])

  const diaClave = ahora.toDateString()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sol = useMemo(() => calcularSol(ahora, PUCON.lat, PUCON.lng), [diaClave])
  const solar = temaSolar(ahora, sol)
  const tema: Tema = modo === 'auto' ? solar : modo
  // La luz del amanecer o del atardecer solo se muestra en automático.
  const fase: Fase = modo === 'auto' ? faseDelDia(ahora, sol) : tema
  const siguienteCambio = ahora < sol.salida ? sol.salida : ahora < sol.puesta ? sol.puesta : calcularSol(new Date(ahora.getTime() + 86_400_000), PUCON.lat, PUCON.lng).salida

  return { modo, tema, fase, sol, siguienteCambio, ciclarModo: () => setModo((m) => SIGUIENTE[m]) }
}
