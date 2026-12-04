# Explora Pucón — maqueta del mapa (fase 1)

Maqueta navegable, mobile-first, del mapa de la futura app de **Explora Pucón**. El mapa
**sigue al sol de Pucón**: es claro de día y nocturno de noche, con luz rosada al amanecer y naranja
al atardecer. Los pins brillan y "respiran" según la categoría. Incluye clusters luminosos,
rutas de trekking con brillo, eventos, clima, "Cerca de mí" y 🎲 Sorpréndeme.

**Es solo el frontend.** No tiene backend, login ni pagos. Los **92 comercios y servicios son los
de [explorapucon.cl](https://explorapucon.cl)**. Eventos, rutas y clima siguen siendo de ejemplo.

🔗 Publicada en: https://jangtb.github.io/Python/

![El mapa al amanecer, de día, al atardecer y de noche, y el panel de un comercio](docs/capturas-movil.png)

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
| `npm run validar-datos` | Revisa los datos (zona, categorías, slugs, ubicación) |

> El GPS del navegador ("Cerca de mí") solo funciona en `localhost` o con HTTPS.

## Qué incluye

1. Mapa centrado en Pucón con el volcán Villarrica a la vista; zoom y rotación suaves.
2. Chips de categorías con desplazamiento horizontal que filtran al instante, más el chip ♥ Favoritos.
3. Selector de localidad y buscador por nombre o etiqueta, con sugerencias (navegable con el teclado).
4. Clusters con número, pintados con el color del grupo que más se repite dentro. Los pins "respiran" (cada uno a su ritmo); los destacados (plan pagado) tienen un anillo y más brillo.
5. Panel inferior deslizable con resorte: Cómo llegar (Google Maps), Llamar (o Instagram / sitio web si no hay teléfono), Favorito y Ver ficha (`#/lugar/slug`), con dirección, horario y enlace a la ficha original.
6. "Cerca de mí": muestra tu posición con un pulso y ordena por distancia. Si niegas el permiso, aparece un aviso amable y la app sigue funcionando.
7. Vista Mapa / Lista, con orden A–Z o por distancia.
8. Capas de Eventos (pins con fecha) y Rutas de trekking (líneas con brillo), que se activan y desactivan.
9. Clima mock de Pucón (arriba a la izquierda): al tocarlo muestra el pronóstico de 3 días por localidad y la alerta del volcán Villarrica.
10. Favoritos guardados en el dispositivo (`localStorage` protegido con try/catch).
11. **Luz según la hora** (botón 🌙/☀️): en *AUTO* el mapa usa el estilo claro entre la salida y la puesta del sol de Pucón (calculadas en el dispositivo, sin internet) y el nocturno el resto del tiempo; el amanecer y el atardecer tiñen el mapa. Al tocar el botón pasa a día fijo → noche fijo → automático.
12. Entrada de película (el mapa "aterriza" sobre Pucón y el volcán), cráter del volcán que brilla de noche y onda expansiva en el lugar elegido.
13. 🎲 **Sorpréndeme**: vuela a un comercio al azar (respeta los filtros activos).

Las animaciones se desactivan si el sistema pide *reducir movimiento*.

En escritorio (≥ 1024 px) el mapa ocupa toda la pantalla, con un panel lateral para la lista y la ficha.

![Vista de escritorio con panel lateral](docs/captura-escritorio.png)

## Qué es mock (y qué lo reemplazará)

| Datos | Archivo | En producción |
|---|---|---|
| **92 comercios reales** (copia del 4-dic-2026) | `src/data/explorapucon/places.json` | REST API de WordPress (ver abajo) |
| 8 eventos | `src/data/mock/events.json` | Eventos de la web |
| 3 rutas de trekking | `src/data/mock/routes.geojson` | Rutas validadas (GPX/GeoJSON) |
| Clima y alerta del volcán | `src/data/mock/weather.json` | Servicio meteorológico + SERNAGEOMIN |

Los eventos son **inventados**. Las fotos de los comercios se cargan desde explorapucon.cl; si alguna
falla, se usa la ilustración de su grupo (`public/placeholders/`).

### De dónde salen los comercios

Se leyeron las 92 fichas públicas de `explorapucon.cl/explorando/…` (nombre, descripción, categorías,
dirección, teléfono, horario, web, Instagram y foto). Las categorías de la web se agrupan así:

| Grupo en el mapa | Categorías de la web |
|---|---|
| Qué hacer | turismo, entretenimiento, alojamiento, educación |
| Comer y beber | comida |
| Servicios y compras | compras, servicios |
| Bienestar, salud y cultura | bienestar, salud, cultura |

**Coordenadas:** la web casi nunca las guarda (solo 1 de 92), así que se geocodificaron las
direcciones con OpenStreetMap (Nominatim). El campo `ubicacion` indica qué tan confiable es el pin:

| `ubicacion` | Cuántos | Significado |
|---|---|---|
| `exacta` | 33 | Calle y número encontrados |
| `calle` | 20 | Se encontró la calle, no el número |
| `sector` | 12 | Solo el sector (Liucura, Palguín, Caburgua…) |
| `aproximada` | 27 | La web no tiene dirección útil: pin tenue cerca del centro |

👉 Para producción conviene que cada negocio marque su punto en el mapa al editar su ficha
(el tema UrbanGo ya tiene campos de latitud/longitud que hoy están vacíos).

### Cambiar a datos reales

Todo el acceso a datos pasa por la interfaz `PlacesRepository` (`src/data/PlacesRepository.ts`).
Para leer la web en vivo hay que crear `WordPressPlacesRepository` con los mismos métodos, mapear
cada ficha al tipo `Place` (`src/data/types.ts`) y devolverlo en `src/data/index.ts`.
⚠️ Hoy el tipo de contenido de las fichas (`listing-item`) **no está expuesto en la REST API** de
WordPress: hay que activarlo (`show_in_rest`) o crear un endpoint propio.
**Los componentes no se tocan.**

## Mapa base

Mapa **satelital** (Esri World Imagery, sin token), definido en `src/config/map.ts` en dos versiones:

- **Día:** la imagen satelital con nombres y caminos encima.
- **Noche:** la misma imagen oscurecida y teñida de azul, con los caminos en tono ámbar, como luces de ciudad.

Las tipografías de los números y las fechas vienen de CARTO. La atribución (© Esri, Maxar, Earthstar Geographics) se muestra siempre.
⚠️ Para producción hay que revisar las condiciones de Esri o usar otro proveedor satelital con token (MapTiler, Mapbox).

## Estructura

```
src/
├── config/        map.ts (proveedor, vista inicial, límites) · categories.ts (grupos y colores)
├── data/          PlacesRepository (interfaz), types, index, explorapucon/ (comercios), mock/ (eventos, rutas, clima)
├── map/           MapView.tsx + layers/appLayers.ts (glow, clusters, rutas, eventos)
├── components/    CategoryChips, SearchBox, BottomSheet, PlaceSummary, ListView,
│                  MapControls, WeatherWidget, Toast, ui
├── screens/       PlaceDetail (ficha)
├── hooks/         useFavorites, useGeolocation, useMediaQuery, useHashRoute, useTemaSolar
└── lib/           geo (distancias, formatos), sol (salida/puesta del sol), storage (localStorage seguro)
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
