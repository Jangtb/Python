# Explora Pucón — maqueta del mapa (fase 1)

Maqueta navegable, mobile-first, del mapa de la futura app de **Explora Pucón**: mapa
**nocturno** con pins que brillan según la categoría, clusters luminosos, rutas de trekking con
brillo, eventos, clima y "Cerca de mí".

**Es solo el frontend.** No tiene backend, login ni pagos, y todos los datos son **ficticios** (mock).

🔗 Publicada en: https://jangtb.github.io/Python/

![Pantallas en celular: mapa, panel de lugar, lista, clima y modo día](docs/capturas-movil.png)

## Cómo correrla

Necesitas [Node.js 22](https://nodejs.org) o superior.

```bash
cd explora-chile
npm install
npm run dev
```

Abre la dirección que aparece (http://localhost:5173). Para verla como en el celular, usa las
herramientas de desarrollo del navegador (F12 → ícono de celular → 390 × 844).

En Windows también puedes hacer doble clic en **`INICIAR-WINDOWS.bat`**.

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Revisa tipos y compila en `dist/` |
| `npm run preview` | Sirve la versión compilada |
| `npm run validar-datos` | Revisa los JSON de ejemplo (zona, categorías, slugs) |

> El GPS del navegador ("Cerca de mí") solo funciona en `localhost` o con HTTPS.

## Qué incluye

1. Mapa centrado en Pucón con el volcán Villarrica a la vista; zoom y rotación suaves.
2. Chips de categorías con desplazamiento horizontal que filtran al instante, más el chip ♥ Favoritos.
3. Selector de localidad y buscador por nombre o etiqueta, con sugerencias (navegable con el teclado).
4. Clusters con número, pintados con el color del grupo que más se repite dentro. Los lugares destacados (plan pagado) tienen un anillo y más brillo.
5. Panel inferior deslizable con resorte: Cómo llegar (Google Maps), Llamar, Favorito y Ver ficha (`#/lugar/slug`).
6. "Cerca de mí": muestra tu posición con un pulso y ordena por distancia. Si niegas el permiso, aparece un aviso amable y la app sigue funcionando.
7. Vista Mapa / Lista, con orden por distancia o por evaluación.
8. Capas de Eventos (pins con fecha) y Rutas de trekking (líneas con brillo), que se activan y desactivan.
9. Clima mock de Pucón (arriba a la izquierda): al tocarlo muestra el pronóstico de 3 días por localidad y la alerta del volcán Villarrica.
10. Favoritos guardados en el dispositivo (`localStorage` protegido con try/catch).
11. Modo noche (predeterminado) y modo día.

En escritorio (≥ 1024 px) el mapa ocupa toda la pantalla, con un panel lateral para la lista y la ficha.

![Vista de escritorio con panel lateral](docs/captura-escritorio.png)

## Qué es mock (y qué lo reemplazará)

| Mock | Archivo | En producción |
|---|---|---|
| 40 lugares ficticios | `src/data/mock/places.json` | REST API de WordPress (`listing`, `listing-category`, `listing-location`) |
| 8 eventos | `src/data/mock/events.json` | Eventos de la web |
| 3 rutas de trekking | `src/data/mock/routes.geojson` | Rutas validadas (GPX/GeoJSON) |
| Clima y alerta del volcán | `src/data/mock/weather.json` | Servicio meteorológico + SERNAGEOMIN |
| Fotos | `public/placeholders/*.svg` | Imágenes destacadas de cada ficha |
| Teléfonos `+56 9 5555 …` | — | Datos reales de cada comercio |

Los nombres de lugares y eventos son **inventados**: no corresponden a comercios reales.

### Cambiar a datos reales

Todo el acceso a datos pasa por la interfaz `PlacesRepository` (`src/data/PlacesRepository.ts`).
Para conectar WordPress hay que crear `WordPressPlacesRepository` con los mismos métodos, mapear
cada `listing` al tipo `Place` (`src/data/types.ts`) y devolverlo en `src/data/index.ts`.
**Los componentes no se tocan.**

## Mapa base

El proveedor y las URL de los estilos están en `src/config/map.ts` (hoy: CARTO Dark Matter
y Positron, en vectores, sin token). La atribución © OpenStreetMap © CARTO se muestra siempre.
⚠️ Para producción hay que revisar la licencia de CARTO o migrar a teselas propias (Protomaps u OpenMapTiles).

## Estructura

```
src/
├── config/        map.ts (proveedor, vista inicial, límites) · categories.ts (grupos y colores)
├── data/          PlacesRepository (interfaz), types, index (elige la implementación), mock/
├── map/           MapView.tsx + layers/appLayers.ts (glow, clusters, rutas, eventos)
├── components/    CategoryChips, SearchBox, BottomSheet, PlaceSummary, ListView,
│                  MapControls, WeatherWidget, Toast, ui
├── screens/       PlaceDetail (ficha)
├── hooks/         useFavorites, useGeolocation, useMediaQuery, useHashRoute
└── lib/           geo (distancias, formatos), storage (localStorage seguro)
```

### Paleta por categoría

| Grupo | Noche | Día |
|---|---|---|
| Qué hacer | `#22D3EE` | `#0E7490` |
| Comer y beber | `#FB923C` | `#C2410C` |
| Servicios y compras | `#A78BFA` | `#6D28D9` |
| Bienestar, salud y cultura | `#F472B6` | `#BE185D` |
| Eventos | `#FDE047` | `#A16207` |
| Rutas de trekking | `#4ADE80` | `#15803D` |

## Lista para Capacitor (más adelante)

- `base: './'` en `vite.config.ts`: las rutas son relativas, así que funciona dentro de una app nativa.
- Ruteo por hash (`#/lugar/slug`), sin necesidad de un servidor.
- El worker de MapLibre se empaqueta como archivo propio (no depende de un CDN).
- Para agregarlo: `npm i @capacitor/core @capacitor/cli`, `npx cap init`, con `webDir: "dist"`.

## Fuera de alcance en esta fase

Backend, autenticación, pagos, Capacitor y SEO.
