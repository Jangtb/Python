import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'

export function Toast({ mensaje, onCerrar }: { mensaje: string | null; onCerrar: () => void }) {
  useEffect(() => {
    if (!mensaje) return
    const t = setTimeout(onCerrar, 6000)
    return () => clearTimeout(t)
  }, [mensaje, onCerrar])
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4" role="status" aria-live="polite">
      <AnimatePresence>
        {mensaje && (
          <motion.button
            type="button"
            onClick={onCerrar}
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
            className="vidrio pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-left text-sm font-medium"
          >
            {mensaje}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  )
}
