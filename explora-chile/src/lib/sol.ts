// Salida y puesta de sol (ecuación de salida del sol, precisión de ~1 minuto).
// Sin dependencias y sin red: sirve igual dentro de Capacitor.

export type Fase = 'noche' | 'amanecer' | 'dia' | 'atardecer'

export interface Sol { salida: Date; puesta: Date }

const RAD = Math.PI / 180
const DIA_MS = 86_400_000

/** Hora de salida y puesta del sol del día de `fecha` en (lat, lng). */
export function calcularSol(fecha: Date, lat: number, lng: number): Sol {
  // Se calcula desde el mediodía local: así, a las 23:00, sigue siendo "hoy" y no el día siguiente.
  const mediodia = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), 12)
  const jd = mediodia.getTime() / DIA_MS + 2440587.5
  const n = Math.round(jd - 2451545 + 0.0008 - lng / 360)
  const jEstrella = n - lng / 360
  const m = (357.5291 + 0.98560028 * jEstrella) % 360
  const c = 1.9148 * Math.sin(m * RAD) + 0.02 * Math.sin(2 * m * RAD) + 0.0003 * Math.sin(3 * m * RAD)
  const lambda = (m + c + 180 + 102.9372) % 360
  const jTransito = 2451545 + jEstrella + 0.0053 * Math.sin(m * RAD) - 0.0069 * Math.sin(2 * lambda * RAD)
  const sinDecl = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD)
  const cosDecl = Math.cos(Math.asin(sinDecl))
  const cosOmega = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDecl) / (Math.cos(lat * RAD) * cosDecl)
  const omega = Math.acos(Math.max(-1, Math.min(1, cosOmega))) / RAD
  const aFecha = (j: number) => new Date((j - 2440587.5) * DIA_MS)
  return { salida: aFecha(jTransito - omega / 360), puesta: aFecha(jTransito + omega / 360) }
}

const MIN = 60_000

/** Fase del día: el amanecer y el atardecer tiñen el mapa con luz cálida. */
export function faseDelDia(ahora: Date, sol: Sol): Fase {
  const t = ahora.getTime()
  const s = sol.salida.getTime()
  const p = sol.puesta.getTime()
  if (t >= s - 30 * MIN && t < s + 40 * MIN) return 'amanecer'
  if (t >= p - 60 * MIN && t < p + 25 * MIN) return 'atardecer'
  return t >= s && t < p ? 'dia' : 'noche'
}

/** Día entre la salida y la puesta del sol; noche el resto del tiempo. */
export const temaSolar = (ahora: Date, sol: Sol) => (ahora >= sol.salida && ahora < sol.puesta ? 'dia' : 'noche')

export const horaChile = (d: Date) =>
  d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' })
