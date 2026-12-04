import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { WeatherReport } from '../data'

const COLOR_ALERTA = { Verde: '#22c55e', Amarilla: '#eab308', Naranja: '#f97316', Roja: '#ef4444' } as const

export function WeatherWidget({ clima }: { clima: WeatherReport | null }) {
  const [abierto, setAbierto] = useState(false)
  if (!clima) return <div className="vidrio h-12 w-[86px] shrink-0 animate-pulse rounded-full" aria-hidden />
  const pucon = clima.localidades[0]
  const alerta = clima.alerta_volcan
  const color = COLOR_ALERTA[alerta.nivel]

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="vidrio relative flex h-12 shrink-0 items-center gap-1.5 rounded-full pl-3 pr-3.5"
        aria-label={`Clima en ${pucon.localidad}: ${pucon.actual.temp} grados, ${pucon.actual.descripcion}. Alerta volcán ${alerta.volcan}: ${alerta.nivel}. Ver pronóstico`}
      >
        <span className="text-xl" aria-hidden>{pucon.actual.icono}</span>
        <span className="text-base font-bold">{pucon.actual.temp}°</span>
        <span className="absolute -right-0.5 -top-0.5 h-3.5 w-3.5 rounded-full border-2 border-panel-solido" style={{ background: color, boxShadow: `0 0 10px ${color}` }} aria-hidden />
      </button>

      {createPortal(
      <AnimatePresence>
        {abierto && (
          <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-3 pt-[calc(4.5rem+env(safe-area-inset-top))]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setAbierto(false)}>
            <motion.section
              role="dialog"
              aria-label="Clima y alerta volcánica"
              initial={{ y: -16, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -16, opacity: 0 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              className="vidrio max-h-[80vh] w-full max-w-md overflow-y-auto rounded-3xl p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-bold">Clima en la zona</h2>
                <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar" className="-mr-1 -mt-1 grid h-11 w-11 place-items-center rounded-full text-suave">✕</button>
              </div>

              <div className="mt-2 flex items-center gap-3 rounded-2xl p-3" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 45%, transparent)` }}>
                <span className="h-4 w-4 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 12px ${color}` }} aria-hidden />
                <div>
                  <p className="font-bold">Alerta volcán {alerta.volcan}: {alerta.nivel}</p>
                  <p className="text-sm text-suave">{alerta.descripcion} {alerta.fuente}.</p>
                </div>
              </div>

              <ul className="mt-3 flex flex-col gap-2">
                {clima.localidades.map((l) => (
                  <li key={l.localidad} className="rounded-2xl border border-borde p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{l.localidad}</span>
                      <span className="flex items-center gap-1.5"><span aria-hidden>{l.actual.icono}</span><b>{l.actual.temp}°</b><span className="text-sm text-suave">{l.actual.descripcion}</span></span>
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-center text-sm">
                      {l.pronostico.map((d) => (
                        <div key={d.dia} className="rounded-xl bg-white/5 py-1.5">
                          <div className="text-suave">{d.dia}</div>
                          <div className="text-lg" aria-hidden>{d.icono}</div>
                          <div><b>{d.max}°</b> <span className="text-suave">{d.min}°</span></div>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-suave">Datos de ejemplo. En producción se conectará a un servicio meteorológico y a SERNAGEOMIN.</p>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}
    </>
  )
}
