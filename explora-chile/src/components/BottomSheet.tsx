import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'

interface Props {
  abierto: boolean
  onCerrar: () => void
  titulo: string
  children: ReactNode
}

/** Panel inferior con resorte: se arrastra hacia abajo para cerrarlo. */
export function BottomSheet({ abierto, onCerrar, titulo, children }: Props) {
  return (
    <AnimatePresence>
      {abierto && (
        <motion.section
          key="hoja"
          role="dialog"
          aria-label={titulo}
          initial={{ y: '105%' }}
          animate={{ y: 0 }}
          exit={{ y: '105%' }}
          transition={{ type: 'spring', damping: 28, stiffness: 300, mass: 0.8 }}
          drag="y"
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.04, bottom: 0.7 }}
          onDragEnd={(_, info) => { if (info.offset.y > 90 || info.velocity.y > 600) onCerrar() }}
          className="vidrio fixed inset-x-0 bottom-0 z-40 max-h-[72vh] overflow-y-auto rounded-t-3xl px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2"
        >
          <div className="sticky top-0 -mx-4 mb-1 flex justify-center bg-transparent pb-2 pt-1">
            <span className="h-1.5 w-12 rounded-full bg-suave/50" aria-hidden />
          </div>
          <button
            type="button"
            onClick={onCerrar}
            aria-label="Cerrar"
            className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full text-suave hover:bg-white/10"
          >
            ✕
          </button>
          {children}
        </motion.section>
      )}
    </AnimatePresence>
  )
}
