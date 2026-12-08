import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backup, DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const confirmed = args.includes('--confirm-restore');
const fromIdx = args.indexOf('--from');
const fromArg = fromIdx >= 0 ? args[fromIdx + 1] : args.find((a) => !a.startsWith('--'));
const sourcePath = (fromArg || process.env.BACKUP_FILE || '').trim();

if (!confirmed || !sourcePath) {
  console.error(
    'Usage: node scripts/restore-db.mjs --from <backup-file.db> --confirm-restore\n' +
      'Note: Stop the running Node server first so no active connections write to DB_PATH during restore.'
  );
  process.exit(1);
}

const resolvedSource = path.resolve(sourcePath);
if (!fs.existsSync(resolvedSource)) {
  console.error(`[restore] Backup file not found: ${resolvedSource}`);
  process.exit(1);
}

const targetPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(serverRoot, 'data', 'medicare.db');

// 1. Validate source backup integrity before touching target database
const verifySrc = new DatabaseSync(resolvedSource, { readOnly: true });
try {
  const res = verifySrc.prepare('PRAGMA integrity_check').get();
  if (!res || res.integrity_check !== 'ok') {
    throw new Error(`Source backup failed integrity_check: ${JSON.stringify(res)}`);
  }
} finally {
  verifySrc.close();
}

fs.mkdirSync(path.dirname(targetPath), { recursive: true });

// 2. Preserve a pre-restore safety snapshot of the existing target database
let preRestoreSnapshot = null;
if (fs.existsSync(targetPath)) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  preRestoreSnapshot = `${targetPath}.pre-restore-${stamp}.db`;
  const curDb = new DatabaseSync(targetPath, { readOnly: true });
  try {
    curDb.exec('PRAGMA busy_timeout = 5000;');
    await backup(curDb, preRestoreSnapshot);
  } finally {
    curDb.close();
  }
}

// 3. Remove stale WAL/SHM sidecar files before replacing main DB file
for (const suffix of ['-wal', '-shm']) {
  const sidecar = `${targetPath}${suffix}`;
  if (fs.existsSync(sidecar)) {
    fs.unlinkSync(sidecar);
  }
}

// 4. Copy verified snapshot into targetPath using SQLite online backup API
const srcDb = new DatabaseSync(resolvedSource, { readOnly: true });
try {
  await backup(srcDb, targetPath);
} finally {
  srcDb.close();
}

// 5. Verify restored target database integrity
const verifyDst = new DatabaseSync(targetPath, { readOnly: true });
try {
  const res = verifyDst.prepare('PRAGMA integrity_check').get();
  if (!res || res.integrity_check !== 'ok') {
    throw new Error(`Restored database failed integrity_check: ${JSON.stringify(res)}`);
  }
} finally {
  verifyDst.close();
}

console.log(
  JSON.stringify({
    status: 'ok',
    restoredFrom: resolvedSource,
    targetPath,
    preRestoreSnapshot,
  })
);
