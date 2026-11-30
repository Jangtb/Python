# Ecosistema Datos con Datos

Web unificada que conecta tres iniciativas:

- **Datos con Datos (DCD)**: divulgación tecnológica. *Explica*.
- **Consultoría**: estrategia, arquitectura y gobierno de datos. *Asesora*.
- **Comunidad de Datos**: desafíos, propuestas y eventos entre profesionales. *Conecta*.

Next.js 16 (App Router) compilado con **vinext** para **Cloudflare Workers**, base de datos **Cloudflare D1**, TypeScript estricto, CSS con tokens y Zod. Se publica en el **plan gratuito de Cloudflare**. Sin credenciales funciona completo en **modo demostración**.

## Ejecutar localmente

Requiere Node.js 22.13 o superior.

```bash
cd ecosistema
npm install
```

```bash
cp .dev.vars.example .dev.vars
```

En `.dev.vars`, pon tu correo en `ADMIN_EMAILS=` para tener acceso a `/admin`.

```bash
npm run dev
```

Abre <http://localhost:3000>. El sitio corre dentro del runtime real de Cloudflare (workerd) con una base D1 local, que se crea sola con contenido de ejemplo **marcado como «Ejemplo»**.

**Acceso sin contraseña:** te registras con tu correo y entras con un enlace de un solo uso. Sin proveedor de correo, en local ese enlace se muestra en pantalla.

## Administrar el contenido

Artículos, imágenes y perfil profesional se administran desde el navegador en **`/admin`**, sin tocar código; los cambios se ven al instante. Guía: [`docs/ADMINISTRAR-CONTENIDO.md`](docs/ADMINISTRAR-CONTENIDO.md).

## Publicar en Cloudflare

Sigue [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md). En resumen: cuenta gratuita de Cloudflare, dos secretos en GitHub (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) y ejecutar el flujo **"Ecosistema · Publicar en Cloudflare"**. La base D1 se crea automáticamente.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo en el runtime de Cloudflare, con D1 local |
| `npm run build` | Build de producción del Worker |
| `npm run build:local` + `npm run preview` | Build con configuración local (`.dev.vars`) y vista previa del Worker compilado |
| `npm run deploy` | Compila y publica en Cloudflare (requiere `npx cf auth login` o `CLOUDFLARE_API_TOKEN`) |
| `npm run typecheck` | Verificación de tipos |
| `npm test` | Pruebas unitarias de servicios sobre SQLite (mismo esquema que D1) |
| `npm run test:e2e` | Flujos end-to-end + auditoría WCAG con axe (requiere `build:local` + `preview` en marcha; ver `tests/e2e/smoke.mjs`) |

## Rutas

| Ruta | Contenido |
|---|---|
| `/` | Inicio del ecosistema |
| `/datos-con-datos` · `/articulos` · `/articulos/[slug]` · `/recursos` · `/sobre-nosotros` | Portal editorial |
| `/consultoria` · `/servicios` · `/talleres` · `/talleres/[slug]` · `/experiencia` | Marca personal y servicios |
| `/comunidad` · `/discusiones` · `/propuestas` · `/eventos` · `/recursos` · `/miembros/[handle]` · `/normas` | Comunidad |
| `/contacto` | Solicitudes de consultoría, diagnóstico, taller, asesoría o colaboración |
| `/cuenta/registro` · `/cuenta/ingresar` · `/cuenta/acceder` · `/cuenta/perfil` | Registro, enlace de acceso y perfil |
| `/admin/*` | Resumen, moderación, eventos, solicitudes, miembros y contenido (por rol) |

## Qué funciona y qué está pendiente

**Operativo (probado end-to-end en el runtime de Cloudflare con D1):**
- Navegación y mega menú; búsqueda y filtros de artículos; lectura con índice, fuentes, relacionados y compartir.
- Registro y acceso por enlace al correo, cierre de sesión y perfil.
- Comunidad: publicar consultas y propuestas con revisión de cuentas nuevas; comentar, votar, marcar solución, reportar y ocultamiento preventivo.
- Eventos: inscripción y cancelación con control atómico de cupos, y archivo `.ics`.
- Contacto y boletín con doble confirmación y baja.
- Panel de administración y moderación con control por roles.
- Editor de contenido en `/admin`: artículos con borradores, vista previa y publicación; biblioteca de imágenes optimizadas en el navegador; perfil profesional editable.
- SEO: metadata, Open Graph, sitemap, robots y datos estructurados.

**Implementado, a la espera de credenciales (no verificado contra los servicios reales):** correo con Resend (necesario en producción para entrar), Brevo, Turnstile, Plausible, agenda en línea, WhatsApp y redes.

**Pendiente:**
- Edición desde el panel de servicios, talleres y glosario (hoy en `src/content/`).
- Contenido real de la marca personal: se completa en `/admin/perfil` (mientras tanto, marcado como provisional).
- Mensajería privada, reputación y notificaciones (fuera del MVP por diseño).

Documentación: [`docs/ADMINISTRAR-CONTENIDO.md`](docs/ADMINISTRAR-CONTENIDO.md) · [`docs/DIAGNOSTICO.md`](docs/DIAGNOSTICO.md) · [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) · [`docs/MODELO-DE-DATOS.md`](docs/MODELO-DE-DATOS.md) · [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md). Variables: [`.env.example`](.env.example) (públicas, de compilación) y [`.dev.vars.example`](.dev.vars.example) (privadas, del Worker).
