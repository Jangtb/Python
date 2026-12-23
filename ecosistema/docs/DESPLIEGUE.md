# Despliegue en Cloudflare (plan gratuito)

El sitio corre como un **Cloudflare Worker** (vinext) con una base **D1**. Ambos están incluidos en el plan gratuito de Cloudflare. La base D1 se crea sola en el primer despliegue y la aplicación aplica su esquema automáticamente: no hay que ejecutar comandos de base de datos.

> Los límites del plan gratuito (peticiones diarias, lecturas de D1, tiempo de CPU) cambian de vez en cuando: revísalos en la documentación de Cloudflare. Para un sitio que empieza, alcanzan de sobra.

## Opción A — Publicar desde GitHub (recomendada, sin instalar nada)

El flujo `.github/workflows/ecosistema-deploy.yml` compila, prueba y publica cada vez que hay cambios en `ecosistema/` en la rama `master`, o cuando lo ejecutas a mano.

1. **Crea una cuenta gratuita en Cloudflare** (<https://dash.cloudflare.com/sign-up>).
2. **Copia tu Account ID**: aparece en el panel, en la barra lateral de *Workers & Pages* o en la URL (`dash.cloudflare.com/<account-id>`).
3. **Crea un token de API**: *My Profile → API Tokens → Create Token*, plantilla **"Edit Cloudflare Workers"**. Agrégale el permiso **Account → D1 → Edit** y créalo. Copia el token (solo se muestra una vez).
4. **En GitHub**, en el repositorio: *Settings → Secrets and variables → Actions*:
   - Pestaña **Secrets**: `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
   - Pestaña **Variables**: `NEXT_PUBLIC_SITE_URL` con la URL final del sitio (sin `/` al final). La primera vez puedes usar `https://datoscondatos.<tu-subdominio>.workers.dev` (por ejemplo `https://datoscondatos.datagobhub.workers.dev`); Cloudflare te muestra el subdominio al crear la cuenta. Opcionales: las demás `NEXT_PUBLIC_*` de `.env.example`.
5. **Ejecuta el flujo**: *Actions → "Ecosistema · Publicar en Cloudflare" → Run workflow*. Al terminar, el sitio queda en la URL `*.workers.dev`.
6. **Configura el Worker** en Cloudflare: *Workers & Pages → datoscondatos → Settings → Variables and Secrets*. Agrega como **Secret** los valores de `.dev.vars.example` que necesites. Como mínimo:
   - `ADMIN_EMAILS`: tu correo, para tener acceso a `/admin`.
   - `RESEND_API_KEY`, `EMAIL_FROM` y `CONTACT_INBOX`: **sin correo configurado nadie puede entrar**, porque el acceso es por enlace al correo. Resend tiene un plan gratuito; debes verificar tu dominio allí.
   - `SEED_DEMO=false` si no quieres contenido de ejemplo. Debe estar definido **antes de la primera visita**, porque la siembra ocurre en la primera petición.
   Los secretos no requieren volver a desplegar.

## Opción B — Publicar desde tu computador

Requiere Node.js 22.13 o superior.

```bash
cd ecosistema
npm install
```

```bash
npx cf auth login
```

```bash
npm run deploy
```

Las variables `NEXT_PUBLIC_*` se toman de `.env.local` (o `.env.production`) al compilar.

## Modo previo al lanzamiento (sin dominio propio)

Sin dominio propio, Resend solo permite el remitente de prueba `onboarding@resend.dev`, que **solo entrega correos al dueño de la cuenta de Resend**. Con `EMAIL_FROM` en `@resend.dev`, el sitio entra solo en **modo previo al lanzamiento**:

- **Registro en la comunidad**: muestra "La comunidad abre pronto". Solo los correos de `ADMIN_EMAILS` pueden crear cuenta, desde `/cuenta/registro?admin=1`, y entrar.
- **Boletín**: muestra "El boletín abre próximamente".
- **Contacto**: funciona. El aviso llega a `CONTACT_INBOX` (tu correo) y la solicitud queda en *Admin → Solicitudes*. No se envía copia a quien escribe.
- **Panel de administración**: funciona con normalidad.

Al verificar un dominio en Resend y cambiar `EMAIL_FROM` a una dirección de ese dominio, todo se abre automáticamente, sin volver a publicar.

## Dominio propio

Con un dominio propio (por ejemplo `datoscondatos.cl`): agrégalo a Cloudflare (*Add a domain*) y cambia los DNS en tu registrador. Luego asígnalo en *Workers & Pages → datoscondatos → Settings → Domains & Routes → Add → Custom domain*. Después actualiza la variable `NEXT_PUBLIC_SITE_URL` y vuelve a publicar.

## Lista de verificación antes de anunciar el sitio

- [ ] `NEXT_PUBLIC_SITE_URL` apunta a la URL final (se incrusta al compilar: vuelve a publicar si cambia).
- [ ] `EXPOSE_DEV_LINKS` **no** está definido en producción.
- [ ] Resend configurado y dominio verificado. Prueba registrarte y entrar con el enlace.
- [ ] Entraste con un correo de `ADMIN_EMAILS` y tienes acceso a `/admin`.
- [ ] Reemplazaste el contenido provisional de `src/content/consulting.ts` (nombre, biografía, ubicación, trayectoria, tecnologías, foto) y quitaste sus claves de `provisional`.
- [ ] Revisaste y completaste `/privacidad` (identidad del responsable, legislación aplicable).
- [ ] Decidiste si mantener los datos de ejemplo (`SEED_DEMO`).

## Respaldos

D1 incluye *Time Travel*: permite restaurar la base a cualquier minuto de los últimos días desde el panel (*Storage & Databases → D1 → datoscondatos*). Para una copia descargable, exporta la base desde el panel o con `npx cf` (consulta la ayuda de `cf d1`).

## Analítica de visitas (Cloudflare Web Analytics)

Gratis y sin cookies: muestra visitas, páginas más vistas, sitios de origen, países y dispositivos. No identifica personas.

1. En Cloudflare: **Analytics & Logs → Web Analytics → Add a site**. Escribe el dominio del sitio (`datoscondatos.datagobhub.workers.dev`) y elige la instalación manual (*JS snippet*).
2. Del fragmento que muestra Cloudflare copia solo el valor de `"token"`. Es público: viaja en el HTML de cada página.
3. En GitHub: *Settings → Secrets and variables → Actions → Variables → New repository variable*: `NEXT_PUBLIC_CF_ANALYTICS_TOKEN` con ese valor.
4. Vuelve a publicar (*Actions → Ecosistema · Publicar en Cloudflare → Run workflow*, o con el próximo merge). Los datos aparecen en Web Analytics a los pocos minutos de recibir visitas.
