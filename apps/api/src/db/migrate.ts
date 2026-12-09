import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sqlClient } from './client.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function runMigrations(): Promise<void> {
  const file = path.join(__dirname, '..', '..', 'drizzle', '0001_init.sql');
  const sql = fs.readFileSync(file, 'utf8');
  await sqlClient.unsafe(sql);
}
