# Modelo de datos

Tipos: `src/server/db/types.ts`. Esquema SQL (Cloudflare D1 / SQLite): `src/server/db/schema.ts`. Las columnas se llaman igual que los campos de los tipos.

| Entidad | Propósito | Campos clave |
|---|---|---|
| **User** | Cuenta y rol (sin contraseña) | email, role (`member`/`moderator`/`admin`), status, emailVerifiedAt, trustLevel (0 = nuevo, 1 = confiable), isDemo |
| **Profile** | Datos públicos del miembro | handle, displayName, bio, specialty, interests, organization (opcional), links |
| **Session** | Sesión iniciada | id = sha256 del token de la cookie, expiresAt (30 días) |
| **OneTimeToken** | Enlace de acceso (`login`) y confirmación de boletín | id = sha256 del token, purpose, subject, expiresAt, usedAt |
| **Thread** | Discusión o propuesta | kind, title, body, categorySlug, tags, proposalType, status (`open`/`discussion`/`resolved`/`archived`), moderation (`published`/`pending`/`hidden`/`rejected`), solutionCommentId, locked, isDemo |
| **Comment** | Respuesta | threadId, authorId, body, moderation, isDemo |
| **Vote** | Voto/apoyo (uno por persona) | threadId, userId |
| **CommunityEvent** | Evento | slug, format, modality, startsAt/endsAt (UTC), timezone (IANA), location, onlineUrl, capacity, status |
| **Registration** | Inscripción | eventId, userId, status (`confirmed`/`cancelled`) |
| **Report** | Reporte de contenido | targetType, targetId, reason, details, status |
| **ContactRequest** | Solicitud comercial | name, organization, email, type, message, budget, contactPreference, reference, status |
| **Subscriber** | Boletín | email, status (`pending`/`confirmed`/`unsubscribed`), consentText, consentAt, unsubscribeTokenHash |
| **AuditEntry** | Registro de moderación | actorId, action, targetType, targetId, note |
| **OutboxEmail** | Bitácora de correos enviados o retenidos localmente (últimos 200) | recipient, subject, body, delivered (`resend`/`local`) |
| **rate_limits** | Límites de frecuencia por IP/correo | key, at |
| **meta** | Versión del esquema y candado de siembra | key, value |

Categorías, tipos de propuesta y motivos de reporte son configuración (`src/content/community.ts`). Etiquetas, intereses y enlaces se guardan como JSON y se consultan con `json_each`.

## Reglas que el modelo hace cumplir

- No se almacenan contraseñas. Tokens y sesiones se guardan **hasheados** (SHA-256); nunca en claro.
- Un enlace de acceso es de un solo uso, vence en 30 minutos (48 h el de registro) y pedir uno nuevo invalida el anterior.
- Ninguna vista pública expone el correo de un miembro.
- Visibilidad: `published` es público; `pending`/`hidden`/`rejected` solo para autor y moderación.
- Una cuenta pasa a `trustLevel = 1` cuando moderación aprueba una de sus publicaciones o comentarios.
- 3 reportes abiertos de personas distintas → `hidden` preventivo.
- Marcar solución → `status = resolved`; quitarla → vuelve a `discussion`.

## Consultar la base

- **Producción**: panel de Cloudflare → *Storage & Databases → D1 → ecosistema-datos → Console*.
- **Local**: la base de `npm run dev` vive en `.cloudflare/state/` (bórrala para empezar de cero).
