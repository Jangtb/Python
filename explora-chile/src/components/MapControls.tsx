import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import type { Tema } from '../config/map'
import { BotonRedondo } from './ui'

interface Props {
  tema: Tema
  onTema: () => void
  capas: { eventos: boolean; rutas: boolean }
  onCapas: (c: { eventos: boolean; rutas: boolean }) => void
  buscando: boolean
  onCercaDeMi: () => void
}

export function MapControls({ tema, onTema, capas, onCapas, buscando, onCercaDeMi }: Props) {
  const [menuCapas, setMenuCapas] = useState(false)
  return (
    <div className="flex flex-col items-end gap-2.5">
      <div className="relative">
        <BotonRedondo onClick={() => setMenuCapas((v) => !v)} aria-expanded={menuCapas} aria-label="Capas del mapa" activo={menuCapas}>
          <span aria-hidden>🗂️</span>
        </BotonRedondo>
        <AnimatePresence>
          {menuCapas && (
            <motion.div
              initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }}
              className="vidrio absolute right-14 top-0 w-56 rounded-2xl p-2"
              role="group" aria-label="Capas"
            >
              {([['eventos', '📅', 'Eventos'], ['rutas', '🥾', 'Rutas de trekking']] as const).map(([k, ico, nombre]) => (
                <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2">
                  <span aria-hidden>{ico}</span>
                  <span className="flex-1 text-sm font-semibold">{nombre}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={capas[k]}
                    onChange={(e) => onCapas({ ...capas, [k]: e.target.checked })}
                    className="h-5 w-9 cursor-pointer appearance-none rounded-full bg-suave/40 transition before:block before:h-4 before:w-4 before:translate-x-0.5 before:rounded-full before:bg-white before:transition checked:bg-acento checked:before:translate-x-4"
                  />
                </label>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <BotonRedondo onClick={onTema} aria-label={tema === 'noche' ? 'Cambiar a modo día' : 'Cambiar a modo noche'}>
        <span aria-hidden>{tema === 'noche' ? '☀️' : '🌙'}</span>
      </BotonRedondo>
      <BotonRedondo onClick={onCercaDeMi} aria-label="Cerca de mí" aria-busy={buscando}>
        <span aria-hidden className={buscando ? 'animate-spin' : ''}>{buscando ? '⏳' : '📍'}</span>
      </BotonRedondo>
    </div>
  )
}
