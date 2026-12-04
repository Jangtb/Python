import type { ButtonHTMLAttributes, ImgHTMLAttributes, ReactNode } from 'react'
import type { GrupoId } from '../config/categories'

/** Botón redondo flotante (área táctil de 48 px). */
export function BotonRedondo({ activo, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { activo?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`vidrio grid h-12 w-12 place-items-center rounded-full text-xl transition active:scale-95 ${
        activo ? 'ring-2 ring-acento' : ''
      } ${className}`}
    >
      {children}
    </button>
  )
}

export function Estrellas({ rating, n }: { rating: number | null; n?: number }) {
  if (rating === null) return <span className="text-sm text-suave">Sin reseñas aún</span>
  return (
    <span className="inline-flex items-center gap-1 text-sm" aria-label={`Evaluación ${rating.toLocaleString('es-CL')} de 5`}>
      <span className="text-amber-400" aria-hidden>★</span>
      <b>{rating.toLocaleString('es-CL', { minimumFractionDigits: 1 })}</b>
      {n !== undefined && <span className="text-suave">({n.toLocaleString('es-CL')})</span>}
    </span>
  )
}

/** Foto remota de la ficha; si falla, usa la ilustración del grupo. */
export function Foto({ src, grupo, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { grupo: GrupoId }) {
  return (
    <img
      {...rest}
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={(e) => {
        const img = e.currentTarget
        const reserva = `placeholders/${grupo}.svg`
        if (!img.src.endsWith(reserva)) img.src = reserva
      }}
    />
  )
}

export function Etiqueta({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
      style={{ color, background: `color-mix(in srgb, ${color} 16%, transparent)`, border: `1px solid color-mix(in srgb, ${color} 40%, transparent)` }}
    >
      <span className="h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
      {children}
    </span>
  )
}

export function Accion({ href, onClick, icono, children, pressed }: { href?: string; onClick?: () => void; icono: string; children: ReactNode; pressed?: boolean }) {
  const clase =
    'flex min-h-12 items-center justify-center gap-2 rounded-xl border border-borde px-3 text-sm font-semibold transition active:scale-[.98] hover:bg-white/5'
  if (href) {
    const externo = href.startsWith('http')
    return (
      <a href={href} className={clase} {...(externo ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        <span aria-hidden>{icono}</span>
        {children}
      </a>
    )
  }
  return (
    <button type="button" onClick={onClick} className={clase} aria-pressed={pressed}>
      <span aria-hidden>{icono}</span>
      {children}
    </button>
  )
}
