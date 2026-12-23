# Arquitectura

## Stack y decisiones

| Decisión | Elección | Por qué |
|---|---|---|
| Framework | **Next.js 16 (App Router) + React 19, compilado con vinext** | API de Next.js (Server Actions, metadata, sitemap) ejecutada sobre Vite. vinext es la vía recomendada por Cloudflare para Next.js en Workers (compatibilidad verificada con `vinext check`: 98 %). |
| Hosting | **Cloudflare Workers** (plan gratuito) | HTTPS y CDN global, sin servidores que mantener. Worker de 1,4 MB comprimido (límite gratuito: 3 MB). |
| Lenguaje | **TypeScript estricto** (`strict`, `noUncheckedIndexedAccess`) | El contenido y el modelo de datos se validan en compilación. |
| Estilos | **CSS con tokens** (sin framework de UI) | Identidad propia, cero dependencias de estilo, control total del sistema visual. |
| Validación | **Zod 4** | Un mismo esquema valida formularios y entradas de servicios. |
| Datos | **Cloudflare D1 (SQLite)** | Incluida en el plan gratuito, se crea sola al desplegar; el esquema se aplica automáticamente con migraciones versionadas en código. |
| Autenticación | **Sin contraseña: enlace de un solo uso al correo** + sesión opaca en cookie | Hashear contraseñas de forma segura excede el límite de CPU del plan gratuito de Workers; además evita almacenar contraseñas. Usar el enlace confirma el correo. |
| Contenido | **Editor propio en `/admin`** sobre D1 + contenido base en `src/content` | Sin servicios extra ni costos; los cambios se ven al instante. Ver sección Contenido editable. |
| Correo | **Resend** (API HTTP) con bandeja local de respaldo | Simple, sin SDK, buen soporte de dominios propios. |
| Boletín | **Doble opt-in propio** + sincronización con **Brevo** | El consentimiento queda registrado en la base del sitio; Brevo solo recibe confirmados. |
| Agenda | **URL configurable** (Cal.com u otro) | Sin incrustar scripts de terceros; enlace directo a horarios disponibles. |
| Analítica | **Cloudflare Web Analytics** (Plausible opcional para eventos) | Gratis, sin cookies ni datos personales: no requiere banner de consentimiento. |

## Estructura

```
ecosistema/
├─ src/
│  ├─ app/                 Rutas (páginas, layouts, route handlers, sitemap, robots, OG)
│  ├─ components/
│  │  ├─ layout/           Header + mega menú, navegación móvil, sub-navegación, footer, auth shell
│  │  ├─ ui/               Primitivas (breadcrumbs, hero, estados vacíos, avatar, iconos, JSON-LD)
│  │  ├─ editorial/        Tarjetas de artículo, cuerpo, texto enriquecido, YouTube diferido, compartir
│  │  ├─ consulting/       Retrato con estado provisional
│  │  ├─ community/        Filas de conversación, votos, comentarios, reportes, eventos, moderación
│  │  ├─ forms/            Campos accesibles, antispam, formularios de contacto/boletín/cuenta/eventos
│  │  └─ diagrams/         Diagramas editoriales SVG
│  ├─ content/             Contenido editorial tipado (artículos, servicios, talleres, categorías)
│  ├─ config/              site.ts (público), env.ts (servidor), navigation.ts (arquitectura de información)
│  ├─ lib/                 Utilidades puras: contenido, fechas, SEO, texto, analítica
│  ├─ validation/          Esquemas Zod
│  ├─ styles/              tokens.css · base.css · components.css
│  └─ server/              Solo servidor ("server-only")
│     ├─ auth/             Tokens (WebCrypto) y sesión
│     ├─ db/               Capa SQL (D1 / node:sqlite), esquema y migraciones, tipos, datos de ejemplo
│     ├─ services/         Reglas de negocio y autorización (cuentas, comunidad, eventos, captación)
│     ├─ integrations/     Resend, Brevo
│     ├─ actions/          Server Actions (capa delgada: valida → antispam → servicio)
│     └─ antispam.ts
├─ cloudflare.config.ts    Worker, binding D1 y configuración local
├─ vite.config.ts          vinext + plugin de Cloudflare
├─ tests/                  unit/ (Vitest) · e2e/ (Playwright + axe-core)
└─ docs/
```

### Flujo de una acción

```
Formulario (client, useActionState)
  → Server Action (src/server/actions)       valida con Zod, honeypot, tiempo mínimo, Turnstile, límites por IP
    → Servicio (src/server/services)          permisos, reglas de negocio, límites por usuario, moderación
      → Base (src/server/db)                  SQL sobre D1; operaciones atómicas (batch y sentencias condicionales)
  ← ActionState { status, message, fieldErrors, values }
```

Las integraciones nunca se llaman desde componentes visuales. La autorización se verifica **en los servicios**, no solo en la interfaz: un guard de layout no basta porque en App Router el layout y la página se renderizan en paralelo, por eso cada página privada llama también a su propio guard.

## Sistema de diseño

**Tokens** (`src/styles/tokens.css`): paleta base, derivados accesibles, semánticos, escala tipográfica fluida, espaciado de base 4 px, radios, sombras, movimiento y breakpoints de referencia (640 / 880 / 1120 / 1360 px).

- **Color.** Predominan blanco editorial, gris muy claro y grafito; el azul es acento. Se agregaron dos derivados para cumplir AA: `#55626F` (texto secundario, ≥5,6:1 sobre `#F7F8FA`) y `#2E6890` (enlaces). `#697786` se reserva para texto grande o decorativo porque sobre el fondo editorial no alcanza 4,5:1.
- **Matices por iniciativa** con `data-brand`: DCD usa fondo cálido (`Warm Neutral`) y azul tecnológico; Consultoría, Deep Navy y secciones oscuras; Comunidad, tintes de Soft Blue.
- **Tipografía.** Space Grotesk (titulares con personalidad), Manrope (títulos de componentes y navegación), Inter (lectura), IBM Plex Mono (etiquetas y metadatos). Escala con `clamp()` para móvil.
- **Firma visual.** Grilla fina de fondo, índices monoespaciados ("01", "Paso 2") y **diagramas que explican** (secuencia de una petición web, capas de nube, probabilidades de tokens, DIKW, medallion, ciclo de gobierno, ciclo del ecosistema) en lugar de ilustraciones genéricas.

**Componentes**: header con mega menú (disclosure accesible, Escape, clic externo), navegación móvil sobre `<dialog>`, sub-navegación por iniciativa, heroes, tarjetas editoriales (destacada, estándar, fila), tarjetas de servicio/taller, filas de conversación, botón de voto optimista, comentarios con solución, tarjetas de evento con bloque de fecha, barra de cupos, métricas, formularios, CTA, footer, estados vacíos, error, carga y modo demostración.

## Contenido editable

- **Fuente única** (`src/server/content.ts`): combina los artículos del código (`src/content/dcd.ts`) con los publicados desde `/admin` (tabla `articles`). Si comparten slug, manda el del panel; si la copia del panel se despublica, la original tampoco se muestra.
- **Formato de escritura** (`src/lib/markdown.ts`): subconjunto seguro de Markdown que se convierte en los mismos `ArticleBlock` que usan los artículos del código. No interpreta HTML; las imágenes solo pueden venir de `/media/…` o `https://`.
- **Imágenes** (tabla `media`): el navegador las redimensiona y comprime (WebP/JPEG, máx. 1.600 px y <1 MB) antes de subirlas por `POST /api/admin/media` (solo admin, exige mismo origen). El servidor valida la firma real del archivo. Se sirven en `/media/<id>` con caché inmutable. Se guardan en base64 en D1 para no depender de R2, que exige registrar un medio de pago. Si el volumen crece, migrar a R2 implica cambiar solo `services/media.ts` y la ruta `/media/[id]`.
- **Perfil profesional** (tabla `site_settings`, clave `profile`): sobrescribe los valores por defecto de `src/content/consulting.ts`; cada campo guardado deja de marcarse como provisional.
- **Permisos**: todo el contenido editable es solo para el rol `admin`, verificado en los servicios.

## Base de datos (D1)

- **Capa SQL mínima** (`src/server/db/sql.ts`): `all`, `first`, `run` y `batch` (atómico). En el Worker la implementa D1; en las pruebas unitarias, `node:sqlite`. Ambos son SQLite, así que se prueba exactamente el mismo SQL.
- **Migraciones en código** (`src/server/db/schema.ts`): la primera petición de cada instancia aplica las pendientes y registra la versión en la tabla `meta`. Para cambiar el esquema se **agrega** una migración, nunca se edita una publicada.
- **Datos de ejemplo**: se siembran una sola vez (un `INSERT OR IGNORE` en `meta` actúa como candado entre instancias). `SEED_DEMO=false` los desactiva.
- **Sin carreras**: D1 no tiene transacciones interactivas, así que las reglas críticas son sentencias atómicas. Por ejemplo, la inscripción es un `INSERT … SELECT … WHERE cupos < capacidad`, el consumo de un enlace es un `UPDATE … WHERE usedAt IS NULL`, los reportes duplicados se evitan con un índice único parcial y el ocultamiento preventivo es un `UPDATE` condicionado al conteo de reportes.
- **Límites de frecuencia** persistentes en la tabla `rate_limits`, compartidos entre todas las instancias del Worker.

## Configuración en Cloudflare

- **Variables públicas** (`NEXT_PUBLIC_*`): se incrustan al compilar (`.env.example`).
- **Configuración privada** (correo, administradores, claves): son secretos del Worker en el panel de Cloudflare. En local se leen de `.dev.vars`, y `cloudflare.config.ts` los declara solo en los modos locales. En producción no se declaran, para que un secreto faltante nunca bloquee un despliegue.
- La app lee la configuración del `env` del Worker (`cloudflare:workers`), con `process.env` como respaldo para las pruebas en Node.
