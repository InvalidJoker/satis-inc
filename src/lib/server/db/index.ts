import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';
import { DATABASE_URL } from '$app/env/private';

if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');

const client = new Database(DATABASE_URL);
client.pragma('journal_mode = WAL');

export const db = drizzle(client, { schema });

// Foreign keys off while migrating: table rebuilds would cascade deletes otherwise.
client.pragma('foreign_keys = OFF');
migrate(db, { migrationsFolder: 'drizzle' });
client.pragma('foreign_keys = ON');
