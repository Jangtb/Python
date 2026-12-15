# Cómo administrar el contenido del sitio

Todo se hace desde el navegador, en **`/admin`**, sin tocar código. Los cambios se ven al instante en el sitio, sin volver a publicar.

## Entrar al panel

1. Tu correo debe estar en el secreto `ADMIN_EMAILS` del Worker en Cloudflare (*Workers & Pages → datoscondatos → Settings → Variables and Secrets*).
2. Regístrate o ingresa en `/cuenta/ingresar` con ese correo. Te llegará un enlace de acceso, así que el correo con Resend debe estar configurado.
3. Arriba a la derecha aparecerá **Admin**.

| Sección | Para qué sirve |
|---|---|
| **Artículos** | Escribir, editar, publicar y despublicar artículos de Datos con Datos |
| **Imágenes** | Subir fotos y reutilizarlas en artículos y en tu perfil |
| **Perfil profesional** | Tu nombre, foto, presentación, cifras, años por especialidad, proyectos, metodologías, herramientas y trayectoria (sección Consultoría) |
| Moderación, Eventos, Solicitudes, Miembros | Gestión de la comunidad y de los contactos |

## Escribir un artículo

1. **Artículos → Escribir artículo.**
2. Completa el **título** y el **pilar editorial**. La dirección (URL) se arma sola a partir del título; puedes ajustarla.
3. **Portada**: *Subir nueva portada* o *Elegir de la biblioteca*. Escribe una **descripción de la imagen**: sirve a personas que usan lectores de pantalla y a los buscadores.
4. Escribe el **contenido**. Usa los botones de la barra (Título, B, Lista, Imagen, Video…) o escribe el formato directamente (ver abajo).
5. Revisa la pestaña **Vista previa**.
6. **Guardar borrador** (solo tú lo ves) o **Publicar** (visible para todos).

Desde **Artículos** puedes volver a editar, ver la vista previa de un borrador o **despublicar**, es decir, ocultar el artículo sin borrarlo. Eliminar está al final de la página de edición.

**Artículos originales.** Los seis artículos con los que partió el sitio aparecen como *Original*. Al presionar *Editar*, se copian al editor y desde ahí los administras como cualquier otro. Si después eliminas la copia, vuelve a mostrarse la versión original.

### Formato del contenido

| Escribes | Se ve como |
|---|---|
| `## Título de sección` | Título grande; también aparece en el índice del artículo |
| `### Subtítulo` | Subtítulo |
| `**texto**` | **negrita** |
| `*texto*` | *cursiva* |
| `[texto](https://enlace.cl)` | enlace |
| `- elemento` | lista con viñetas |
| `1. elemento` | lista numerada |
| `> cita` y luego `> — Autor` | cita destacada |
| `::: Título` · texto · `:::` (cada uno en su línea) | recuadro azul destacado |
| `![descripción](/media/…  "leyenda")` | imagen (usa el botón **Imagen** o copia el código desde *Imágenes*) |
| un enlace de YouTube solo en una línea | video incrustado (carga solo al presionar reproducir) |
| `{{diagrama: cloud-layers \| leyenda}}` | uno de los diagramas del sitio |

Deja **una línea en blanco** entre párrafos. Por seguridad, el editor no acepta HTML.

Diagramas disponibles: `network-request`, `cloud-layers`, `token-prediction`, `auth-factors`, `data-information`, `energy-grid`, `medallion`, `governance-loop`, `ecosystem`.

**Fuentes**: una por línea, con el formato `Título | Editorial o autor | https://enlace | Año`.

## Imágenes

- En **Imágenes → Subir imagen** puedes subir JPG, PNG o WebP; las fotos de celular sirven.
- El navegador las optimiza antes de subirlas: máximo 1.600 px de lado y menos de 1 MB. No necesitas reducirlas tú.
- **Copiar para artículo** copia el código de la imagen para pegarlo en el contenido de un artículo.
- Escribe una **descripción** en cada imagen.
- No se puede borrar una imagen que esté en uso (en un artículo o en tu perfil). El sistema te avisa dónde está.

> Las imágenes se guardan en la base de datos D1, sin costo. El plan gratuito permite varios GB; para miles de fotos convendría pasar a R2, el almacenamiento de archivos de Cloudflare.

## Perfil profesional

En **Perfil profesional** hay siete bloques. Cada lista se edita fila por fila: **+ Agregar**, **↑/↓** para ordenar y **Quitar** para eliminar. Al terminar pulsa **Guardar perfil** (barra fija abajo).

| Bloque | Qué escribir | Dónde aparece |
|---|---|---|
| **Presentación** | Foto (vertical 4:5), nombre, ubicación, titular, propuesta de valor, presentación breve | Consultoría y Experiencia |
| **Cifras** | Hasta 8 cifras: valor corto (`30+`, `12`, `15 años`) y descripción (`proyectos entregados`, `empresas`) | Franja de cifras en Consultoría y Experiencia |
| **Años por especialidad** | Área (`Ingeniería de datos`, `Data Governance`, `Arquitectura`, `Análisis de datos`, `Tecnología`) y años (admite decimales, ej. 4.5) | Gráfico de barras en Experiencia |
| **Proyectos** | Nombre, sector, cliente (opcional, déjalo vacío si es confidencial), periodo, rol, desafío, qué hiciste y cómo, resultados, metodologías y herramientas (separadas por coma). Marca **Destacar** para mostrarlo en Consultoría | Experiencia (completo) y Consultoría (hasta 3 destacados) |
| **Metodologías** | Nombre (`DAMA-DMBOK`, `Data Mesh`, `Scrum`) y cómo la aplicas | Experiencia |
| **Herramientas** | Grupos por categoría (`Nube`, `Procesamiento`, `Gobierno`, `Visualización`) con sus herramientas separadas por coma | Experiencia |
| **Trayectoria** | Periodo, rol, organización y descripción de cada experiencia | Experiencia |

Los bloques vacíos no se muestran en la web. Los campos de presentación, herramientas y trayectoria que no completes siguen mostrando el texto de ejemplo marcado como **provisional**. Escribe solo cifras y proyectos reales y verificables.

## Qué sigue en el código

Estos contenidos aún se editan en archivos dentro de `src/content/`; pide el cambio y se publica con un PR:

- Servicios y talleres (`consulting.ts`).
- Glosario y recursos (`dcd.ts`, `community-resources.ts`).
- Textos generales de las páginas.

Los eventos se crean desde **Admin → Eventos**.
