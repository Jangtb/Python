import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BottomSheet } from './components/BottomSheet'
import { CategoryChips } from './components/CategoryChips'
import { ListView, type Orden } from './components/ListView'
import { MapControls } from './components/MapControls'
import { EventSummary, RouteSummary } from './components/OtherSummaries'
import { PlaceSummary } from './components/PlaceSummary'
import { SearchBox, coincide } from './components/SearchBox'
import { Toast } from './components/Toast'
import { WeatherWidget } from './components/WeatherWidget'
import type { GrupoId } from './config/categories'
import { repo, type EventItem, type Place, type RouteCollection, type WeatherReport } from './data'
import { useFavorites } from './hooks/useFavorites'
import { useGeolocation } from './hooks/useGeolocation'
import { abrirFicha, cerrarFicha, useHashRoute } from './hooks/useHashRoute'
import { useMediaQuery } from './hooks/useMediaQuery'
import { useTemaSolar, type ModoTema } from './hooks/useTemaSolar'
import { distanciaKm } from './lib/geo'
import { horaChile } from './lib/sol'
import { MapView, type Enfoque, type Relleno } from './map/MapView'
import { PlaceDetail } from './screens/PlaceDetail'

type Seleccion = { tipo: 'lugar' | 'evento' | 'ruta'; id: string } | null
const PUCON = { lat: -39.272, lng: -71.977 }

export function App() {
  // ---------------- datos (vía PlacesRepository)
  const [lugares, setLugares] = useState<Place[]>([])
  const [eventos, setEventos] = useState<EventItem[]>([])
  const [rutas, setRutas] = useState<RouteCollection | null>(null)
  const [clima, setClima] = useState<WeatherReport | null>(null)
  const [localidades, setLocalidades] = useState<string[]>([])
  useEffect(() => {
    Promise.all([repo.getPlaces(), repo.getEvents(), repo.getRoutes(), repo.getWeather(), repo.getLocalidades()]).then(
      ([l, e, r, w, loc]) => { setLugares(l); setEventos(e); setRutas(r); setClima(w); setLocalidades(loc) },
    )
  }, [])

  // ---------------- estado de la interfaz
  const { modo: modoTema, tema, fase, sol, siguienteCambio, ciclarModo } = useTemaSolar()
  const [grupos, setGrupos] = useState<GrupoId[]>([])
  const [localidad, setLocalidad] = useState('')
  const [consulta, setConsulta] = useState('')
  const [soloFavoritos, setSoloFavoritos] = useState(false)
  const [vista, setVista] = useState<'mapa' | 'lista'>('mapa')
  const [orden, setOrden] = useState<Orden>('nombre')
  const [capas, setCapas] = useState({ eventos: true, rutas: true })
  const [sel, setSel] = useState<Seleccion>(null)
  const [enfoque, setEnfoque] = useState<Enfoque | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const cerrarToast = useCallback(() => setToast(null), [])

  const escritorio = useMediaQuery('(min-width: 1024px)')
  const { favoritos, esFavorito, toggle: alternarFavorito } = useFavorites()
  const { posicion, estado: estadoGps, localizar } = useGeolocation(setToast)
  const { slugFicha } = useHashRoute()

  useEffect(() => {
    document.documentElement.classList.toggle('tema-noche', tema === 'noche')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tema === 'noche' ? '#0b1020' : '#eef2f7')
  }, [tema])

  const ciclarTema = () => {
    const sig: Record<ModoTema, string> = {
      auto: 'Modo día fijo.',
      dia: 'Modo noche fijo.',
      noche: `Automático: el mapa sigue al sol de Pucón (sale ${horaChile(sol.salida)}, se pone ${horaChile(sol.puesta)}).`,
    }
    setToast(sig[modoTema])
    ciclarModo()
  }

  // Al abrir, en automático: cuenta cuándo cambia la luz.
  useEffect(() => {
    if (modoTema !== 'auto') return
    const t = window.setTimeout(() => setToast(
      tema === 'noche'
        ? `🌙 Mapa nocturno: es de noche en Pucón. Amanece a las ${horaChile(siguienteCambio)}.`
        : `☀️ Mapa de día: el sol se pone a las ${horaChile(siguienteCambio)} y el mapa pasará a modo noche.`,
    ), 1800)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ---------------- sorpréndeme: un lugar al azar de lo que está filtrado
  const sorprender = () => {
    const pool = filtradosRef.current.length ? filtradosRef.current : lugares
    if (!pool.length) return
    const p = pool[Math.floor(Math.random() * pool.length)]
    elegirLugar(p)
    setToast(`🎲 ¿Conocías ${p.nombre}?`)
  }

  // ---------------- filtros (instantáneos)
  const filtrados = useMemo(
    () =>
      lugares.filter(
        (p) =>
          (grupos.length === 0 || grupos.includes(p.categoria_principal)) &&
          (!localidad || p.localidad === localidad) &&
          (!soloFavoritos || favoritos.includes(p.id)) &&
          coincide(p, consulta),
      ),
    [lugares, grupos, localidad, soloFavoritos, favoritos, consulta],
  )
  const filtradosRef = useRef(filtrados)
  filtradosRef.current = filtrados
  const eventosVisibles = useMemo(() => eventos.filter((e) => !localidad || e.localidad === localidad), [eventos, localidad])

  const distancias = useMemo(
    () => (posicion ? new Map(lugares.map((p) => [p.id, distanciaKm(posicion, p)])) : null),
    [lugares, posicion],
  )
  const ordenados = useMemo(() => {
    const arr = [...filtrados]
    if (orden === 'distancia' && distancias) arr.sort((a, b) => distancias.get(a.id)! - distancias.get(b.id)!)
    else arr.sort((a, b) => Number(b.destacado) - Number(a.destacado) || a.nombre.localeCompare(b.nombre, 'es'))
    return arr
  }, [filtrados, orden, distancias])

  const limpiarFiltros = () => { setGrupos([]); setLocalidad(''); setConsulta(''); setSoloFavoritos(false) }

  // ---------------- selección
  const lugarSel = sel?.tipo === 'lugar' ? lugares.find((p) => p.id === sel.id) ?? null : null
  const eventoSel = sel?.tipo === 'evento' ? eventos.find((e) => e.id === sel.id) ?? null : null
  const rutaSel = sel?.tipo === 'ruta' ? rutas?.features.find((f) => f.properties.id === sel.id) ?? null : null

  const enfocar = (lng: number, lat: number, zoom?: number) => setEnfoque({ lng, lat, zoom, clave: Date.now() })
  const elegirLugar = (p: Place) => { setSel({ tipo: 'lugar', id: p.id }); setVista('mapa'); enfocar(p.lng, p.lat, 14.5) }

  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if (e.key === 'Escape' && !slugFicha) setSel(null) }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [slugFicha])

  // ---------------- cerca de mí
  const cercaDeMi = async () => {
    const pos = await localizar()
    if (!pos) return
    setOrden('distancia')
    if (distanciaKm(pos, PUCON) > 80) {
      setToast('Estás fuera de la zona lacustre. Ordenamos la lista por distancia, pero el mapa se queda en Pucón.')
    } else {
      enfocar(pos.lng, pos.lat, 13.5)
      setToast('Te mostramos primero lo que está más cerca de ti.')
    }
  }
  const cambiarOrden = (o: Orden) => {
    setOrden(o)
    if (o === 'distancia' && !posicion) void cercaDeMi()
  }

  // ---------------- ficha (#/lugar/slug)
  const lugarFicha = slugFicha ? lugares.find((p) => p.slug === slugFicha) ?? null : null

  const relleno: Relleno = escritorio
    ? { top: 40, bottom: 40, left: 450, right: 80 }
    : { top: 150, bottom: sel ? 330 : 90, left: 20, right: 70 }

  const resumen = (
    <>
      {lugarSel && (
        <PlaceSummary
          lugar={lugarSel}
          tema={tema}
          distanciaKm={distancias?.get(lugarSel.id)}
          favorito={esFavorito(lugarSel.id)}
          onFavorito={() => alternarFavorito(lugarSel.id)}
          onFicha={() => abrirFicha(lugarSel.slug)}
        />
      )}
      {eventoSel && <EventSummary evento={eventoSel} tema={tema} />}
      {rutaSel && <RouteSummary ruta={rutaSel.properties} inicio={rutaSel.geometry.coordinates[0]} tema={tema} />}
    </>
  )
  const tituloSel = lugarSel?.nombre ?? eventoSel?.titulo ?? rutaSel?.properties.nombre ?? ''

  const lista = (
    <ListView
      tema={tema}
      lugares={ordenados}
      distancias={distancias}
      orden={orden}
      onOrden={cambiarOrden}
      esFavorito={esFavorito}
      onFavorito={alternarFavorito}
      onElegir={elegirLugar}
      onLimpiar={limpiarFiltros}
    />
  )

  const buscador = (
    <div className="flex items-center gap-2">
      <WeatherWidget clima={clima} />
      <SearchBox tema={tema} lugares={lugares} valor={consulta} onValor={setConsulta} onElegir={elegirLugar} />
    </div>
  )
  const chips = (
    <CategoryChips
      tema={tema}
      grupos={grupos}
      onGrupos={setGrupos}
      localidades={localidades}
      localidad={localidad}
      onLocalidad={setLocalidad}
      soloFavoritos={soloFavoritos}
      onSoloFavoritos={setSoloFavoritos}
      nFavoritos={favoritos.length}
    />
  )

  return (
    <div className="fixed inset-0 overflow-hidden">
      <MapView
        tema={tema}
        fase={fase}
        lugares={filtrados}
        eventos={eventosVisibles}
        rutas={rutas}
        capas={capas}
        seleccionado={lugarSel}
        posicionUsuario={posicion}
        enfoque={enfoque}
        relleno={relleno}
        onLugar={(id) => { setSel({ tipo: 'lugar', id }); const p = lugares.find((x) => x.id === id); if (p) enfocar(p.lng, p.lat) }}
        onEvento={(id) => setSel({ tipo: 'evento', id })}
        onRuta={(id) => setSel({ tipo: 'ruta', id })}
        onFondo={() => setSel(null)}
      />

      {escritorio ? (
        // ---------------- escritorio: panel lateral + mapa a pantalla completa
        <aside className="vidrio absolute bottom-4 left-4 top-4 z-20 flex w-[410px] flex-col overflow-hidden rounded-3xl">
          <div className="flex flex-col gap-3 border-b border-borde p-4">
            <div className="flex items-baseline justify-between">
              <h1 className="text-xl font-bold">Explora <span className="text-acento">Pucón</span></h1>
              <span className="text-xs text-suave">Zona lacustre · La Araucanía</span>
            </div>
            {buscador}
            {chips}
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            {sel ? (
              <>
                <button type="button" onClick={() => setSel(null)} className="mb-3 flex min-h-11 items-center gap-2 text-sm font-semibold text-acento">
                  ← Volver a la lista
                </button>
                {resumen}
              </>
            ) : (
              lista
            )}
          </div>
        </aside>
      ) : (
        // ---------------- móvil
        <>
          <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <div className="pointer-events-auto">{buscador}</div>
            <div className="pointer-events-auto">{chips}</div>
          </header>
          {vista === 'lista' && (
            <main className="absolute inset-0 z-10 overflow-y-auto bg-fondo/95 px-3 pb-28 pt-[calc(8.5rem+env(safe-area-inset-top))] backdrop-blur">
              {lista}
            </main>
          )}
          <nav className="vidrio absolute bottom-[calc(1.75rem+env(safe-area-inset-bottom))] left-1/2 z-30 flex -translate-x-1/2 rounded-full p-1" aria-label="Cambiar vista">
            {(['mapa', 'lista'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vista === v}
                onClick={() => { setVista(v); if (v === 'lista') setSel(null) }}
                className={`min-h-11 min-w-24 whitespace-nowrap rounded-full px-5 text-sm font-bold transition ${
                  vista === v ? 'bg-acento text-white noche:text-[#0b1020]' : 'text-suave'
                }`}
              >
                {v === 'mapa' ? '🗺️ Mapa' : '☰ Lista'}
              </button>
            ))}
          </nav>
          <BottomSheet abierto={!!sel && vista === 'mapa'} onCerrar={() => setSel(null)} titulo={tituloSel}>
            {resumen}
          </BottomSheet>
        </>
      )}

      <div className={`absolute right-3 z-20 ${escritorio ? 'top-4' : 'top-[calc(8.75rem+env(safe-area-inset-top))]'} ${!escritorio && vista === 'lista' ? 'hidden' : ''}`}>
        <MapControls
          tema={tema}
          modoTema={modoTema}
          onTema={ciclarTema}
          onSorpresa={sorprender}
          capas={capas}
          onCapas={setCapas}
          buscando={estadoGps === 'buscando'}
          onCercaDeMi={cercaDeMi}
        />
      </div>

      <Toast mensaje={toast} onCerrar={cerrarToast} arriba={!escritorio && !!sel && vista === 'mapa'} />

      <AnimatePresence>
        {lugarFicha && (
          <PlaceDetail
            key={lugarFicha.id}
            lugar={lugarFicha}
            tema={tema}
            distanciaKm={distancias?.get(lugarFicha.id)}
            favorito={esFavorito(lugarFicha.id)}
            onFavorito={() => alternarFavorito(lugarFicha.id)}
            onVolver={cerrarFicha}
            onVerEnMapa={() => { cerrarFicha(); elegirLugar(lugarFicha) }}
          />
        )}
      </AnimatePresence>

      <span className="sr-only" aria-live="polite">{filtrados.length} lugares en el mapa</span>
    </div>
  )
}
