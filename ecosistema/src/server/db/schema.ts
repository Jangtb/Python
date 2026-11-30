/**
 * Migraciones del esquema D1 (SQLite). Se aplican automáticamente, en orden,
 * la primera vez que una instancia del Worker accede a la base
 * (ver ensureSchema en ./index.ts). Para cambiar el esquema, AGREGA una nueva
 * migración al final: nunca edites una ya publicada.
 */
export const migrations: string[][] = [
  // 1 — esquema inicial
  [
    `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,

    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member','moderator','admin')),
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
      emailVerifiedAt TEXT,
      trustLevel INTEGER NOT NULL DEFAULT 0 CHECK (trustLevel IN (0,1)),
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS profiles (
      userId TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      handle TEXT NOT NULL UNIQUE,
      displayName TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      specialty TEXT NOT NULL DEFAULT '',
      interests TEXT NOT NULL DEFAULT '[]',
      organization TEXT,
      links TEXT NOT NULL DEFAULT '[]',
      updatedAt TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL,
      expiresAt TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(userId)`,

    `CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY,
      purpose TEXT NOT NULL,
      subject TEXT NOT NULL,
      expiresAt TEXT NOT NULL,
      usedAt TEXT,
      createdAt TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS tokens_subject ON tokens(subject, purpose, createdAt)`,

    `CREATE TABLE IF NOT EXISTS threads (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('discussion','proposal')),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      categorySlug TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      proposalType TEXT,
      authorId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','discussion','resolved','archived')),
      moderation TEXT NOT NULL DEFAULT 'pending' CHECK (moderation IN ('published','pending','hidden','rejected')),
      solutionCommentId TEXT,
      locked INTEGER NOT NULL DEFAULT 0,
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      lastActivityAt TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS threads_list ON threads(kind, moderation, lastActivityAt)`,
    `CREATE INDEX IF NOT EXISTS threads_author ON threads(authorId, createdAt)`,

    `CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      threadId TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      parentId TEXT,
      authorId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      moderation TEXT NOT NULL DEFAULT 'published',
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdAt TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS comments_thread ON comments(threadId, createdAt)`,
    `CREATE INDEX IF NOT EXISTS comments_author ON comments(authorId, createdAt)`,

    `CREATE TABLE IF NOT EXISTS votes (
      threadId TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      createdAt TEXT NOT NULL,
      PRIMARY KEY (threadId, userId)
    )`,

    `CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      description TEXT NOT NULL,
      format TEXT NOT NULL,
      modality TEXT NOT NULL,
      startsAt TEXT NOT NULL,
      endsAt TEXT NOT NULL,
      timezone TEXT NOT NULL,
      location TEXT,
      onlineUrl TEXT,
      organizer TEXT NOT NULL,
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published','draft','cancelled')),
      isDemo INTEGER NOT NULL DEFAULT 0,
      createdBy TEXT,
      createdAt TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS registrations (
      eventId TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      userId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','cancelled')),
      createdAt TEXT NOT NULL,
      PRIMARY KEY (eventId, userId)
    )`,

    `CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      targetType TEXT NOT NULL CHECK (targetType IN ('thread','comment')),
      targetId TEXT NOT NULL,
      reporterId TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
      resolvedBy TEXT,
      resolvedAt TEXT,
      createdAt TEXT NOT NULL
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS reports_one_open ON reports(targetId, reporterId) WHERE status = 'open'`,

    `CREATE TABLE IF NOT EXISTS contact_requests (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      organization TEXT,
      email TEXT NOT NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      budget TEXT,
      contactPreference TEXT NOT NULL,
      reference TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      createdAt TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS subscribers (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      unsubscribeTokenHash TEXT NOT NULL,
      consentText TEXT NOT NULL,
      consentAt TEXT NOT NULL,
      confirmedAt TEXT,
      unsubscribedAt TEXT,
      source TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS audit (
      id TEXT PRIMARY KEY,
      actorId TEXT NOT NULL,
      action TEXT NOT NULL,
      targetType TEXT NOT NULL,
      targetId TEXT NOT NULL,
      note TEXT,
      createdAt TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      delivered TEXT NOT NULL,
      createdAt TEXT NOT NULL
    )`,

    `CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT NOT NULL,
      at INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS rate_limits_key ON rate_limits(key, at)`,
  ],
  // 2 — contenido editable desde /admin: artículos, imágenes y ajustes del sitio
  [
    `CREATE TABLE IF NOT EXISTS articles (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      pillar TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      body TEXT NOT NULL,
      coverMediaId TEXT,
      coverAlt TEXT,
      authorName TEXT NOT NULL,
      sources TEXT NOT NULL DEFAULT '[]',
      featured INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
      publishedAt TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      updatedBy TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS articles_status ON articles(status, publishedAt)`,

    // Imágenes optimizadas en el navegador (WebP/JPEG, máx. ~1 MB) guardadas en base64.
    `CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      contentType TEXT NOT NULL,
      size INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      alt TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      uploadedBy TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS media_created ON media(createdAt)`,

    `CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      updatedBy TEXT
    )`,
  ],
];
