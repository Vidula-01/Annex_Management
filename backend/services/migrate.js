const { pool } = require('../config/db');

/**
 * Tiny forward-only migration runner so existing databases get new columns/tables without a re-import.
 * database/schema.sql always describes the latest layout (fresh installs); every step below is
 * idempotent, so running it against a database that already has the change is harmless.
 * Add new steps to the END of the list and never edit one that has shipped.
 */
async function hasColumn(conn, table, column) {
  const [[row]] = await conn.query(
    'SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
    [table, column]);
  return row.n > 0;
}

const migrations = [
  {
    id: '001_website_map_coordinates',
    async up(conn) {
      if (!(await hasColumn(conn, 'website_settings', 'map_lat')))
        await conn.query('ALTER TABLE website_settings ADD COLUMN map_lat DECIMAL(9,6) NULL AFTER address');
      if (!(await hasColumn(conn, 'website_settings', 'map_lng')))
        await conn.query('ALTER TABLE website_settings ADD COLUMN map_lng DECIMAL(9,6) NULL AFTER map_lat');
    }
  }
];

/** Applies pending migrations in order. Returns the ids that ran. */
async function migrate() {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (id VARCHAR(100) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP) ENGINE=InnoDB');
  const [done] = await pool.query('SELECT id FROM schema_migrations');
  const seen = new Set(done.map((r) => r.id));
  const ran = [];
  for (const m of migrations) {
    if (seen.has(m.id)) continue;
    const conn = await pool.getConnection(); // DDL auto-commits in MySQL, so no transaction here
    try {
      await m.up(conn);
      await conn.query('INSERT INTO schema_migrations (id) VALUES (?)', [m.id]);
      ran.push(m.id);
    } finally {
      conn.release();
    }
  }
  return ran;
}

module.exports = { migrate, migrations };
