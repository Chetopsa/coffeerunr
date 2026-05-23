/**
 * Usage: npx tsx scripts/migrate.ts
 * Runs any .sql files in /migrations that haven't been applied yet, in order.
 * WARNING EXTREMELY VIBE CODED
 */
import { readdir, readFile } from 'fs/promises'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { Pool } from 'pg'
import 'dotenv/config'

const __dirname = dirname(fileURLToPath(import.meta.url))
const MIGRATIONS_DIR = join(__dirname, '..', 'migrations')

const pool = new Pool({ connectionString: process.env.DATABASE_URL })

async function run() {
  const client = await pool.connect()
  try {
    // Create migrations tracking table if it doesn't exist
    await client.query(`
      create table if not exists _migrations (
        id          serial primary key,
        filename    varchar(255) unique not null,
        applied_at  timestamptz not null default now()
      )
    `)

    const { rows } = await client.query('select filename from _migrations')
    const applied = new Set(rows.map((r: { filename: string }) => r.filename))

    const files = (await readdir(MIGRATIONS_DIR))
      .filter(f => f.endsWith('.sql'))
      .sort()

    const pending = files.filter(f => !applied.has(f))

    if (pending.length === 0) {
      console.log('Nothing to migrate.')
      return
    }

    for (const file of pending) {
      console.log(`Applying ${file}...`)
      const sql = await readFile(join(MIGRATIONS_DIR, file), 'utf8')
      await client.query('begin')
      try {
        await client.query(sql)
        await client.query(
          'insert into _migrations (filename) values ($1)', [file]
        )
        await client.query('commit')
        console.log(`  ✓ ${file}`)
      } catch (err) {
        await client.query('rollback')
        console.error(`  ✗ ${file} failed — rolled back`)
        throw err
      }
    }

    console.log(`\nApplied ${pending.length} migration(s).`)
  } finally {
    client.release()
    await pool.end()
  }
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})