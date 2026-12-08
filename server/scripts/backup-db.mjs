import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backup, DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');

const sourcePath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(serverRoot, 'data', 'medicare.db');

if (!fs.existsSync(sourcePath)) {
  console.error(`[backup] Source SQLite database not found: ${sourcePath}`);
  process.exit(1);
}

const explicitDest = process.argv[2]?.trim();
const backupDir = process.env.BACKUP_DIR?.trim()
  ? path.resolve(process.env.BACKUP_DIR.trim())
  : path.join(serverRoot, 'backups');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const destPath = explicitDest
  ? path.resolve(explicitDest)
  : path.join(backupDir, `medicare-backup-${stamp}.db`);

fs.mkdirSync(path.dirname(destPath), { recursive: true });

const srcDb = new DatabaseSync(sourcePath, { readOnly: true });
srcDb.exec('PRAGMA busy_timeout = 5000;');

try {
  await backup(srcDb, destPath);
} finally {
  srcDb.close();
}

const checkDb = new DatabaseSync(destPath, { readOnly: true });
try {
  const integrity = checkDb.prepare('PRAGMA integrity_check').get();
  if (!integrity || integrity.integrity_check !== 'ok') {
    throw new Error(`Integrity check failed: ${JSON.stringify(integrity)}`);
  }
} finally {
  checkDb.close();
}

const stats = fs.statSync(destPath);
console.log(JSON.stringify({ status: 'ok', sourcePath, backupPath: destPath, bytes: stats.size }));
