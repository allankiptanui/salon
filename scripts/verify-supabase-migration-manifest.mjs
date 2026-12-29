import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const manifestPath = 'docs/reconciliation/supabase-migration-ledger.csv';
const forwardPath = 'docs/reconciliation/forward-migrations.txt';
const migrationDirectory = 'supabase/migrations';
const manifestText = readFileSync(manifestPath, 'utf8').trimEnd();
const [header, ...lines] = manifestText.split(/\r?\n/);
const expectedHeader = 'version,name,canonical_path,git_blob_sha,verified';

if (header !== expectedHeader) {
  throw new Error('Migration manifest header is invalid.');
}

const entries = lines.map((line, index) => {
  const columns = line.split(',');
  if (columns.length !== 5) throw new Error(`Invalid migration manifest row ${index + 2}.`);
  const [version, name, canonicalPath, expectedSha, verified] = columns;
  if (!/^\d{14}$/.test(version) || !name || verified !== 'true') {
    throw new Error(`Invalid migration manifest values on row ${index + 2}.`);
  }
  if (canonicalPath !== `${migrationDirectory}/${version}_${name}.sql`) {
    throw new Error(`Non-canonical migration path on row ${index + 2}: ${canonicalPath}`);
  }
  return { version, canonicalPath, expectedSha };
});

if (entries.length !== 269) {
  throw new Error(`Expected 269 applied migration records; manifest contains ${entries.length}.`);
}

const versions = new Set();
const appliedPaths = new Set();
for (const entry of entries) {
  if (versions.has(entry.version)) throw new Error(`Duplicate applied migration version: ${entry.version}`);
  versions.add(entry.version);
  appliedPaths.add(entry.canonicalPath);

  const file = readFileSync(entry.canonicalPath);
  // Hash the bytes Git would store after applying this path's clean filters.
  // This keeps the manifest check stable across LF/CRLF working-tree checkouts.
  const actualSha = execFileSync(
    'git',
    ['hash-object', `--path=${entry.canonicalPath}`, '--stdin'],
    { input: file, encoding: 'utf8' }
  ).trim();
  if (actualSha !== entry.expectedSha) {
    throw new Error(`Applied migration source drift: ${entry.canonicalPath}`);
  }
}

const forwardMigrations = readFileSync(forwardPath, 'utf8')
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(line => line && !line.startsWith('#'));
const forwardSet = new Set(forwardMigrations);
if (forwardSet.size !== forwardMigrations.length) {
  throw new Error('Duplicate staged forward migration entry.');
}
for (const path of forwardSet) {
  if (!path.startsWith(`${migrationDirectory}/`) || !path.endsWith('.sql')) {
    throw new Error(`Invalid staged forward migration path: ${path}`);
  }
  if (appliedPaths.has(path)) throw new Error(`Applied migration is also marked forward: ${path}`);
  readFileSync(path);
  const match = /^(\d{14})_/.exec(basename(path));
  if (!match || versions.has(match[1])) {
    throw new Error(`Invalid or duplicate forward migration version: ${path}`);
  }
  versions.add(match[1]);
}

const activeFiles = readdirSync(migrationDirectory)
  .filter(file => file.endsWith('.sql'))
  .map(file => resolve(migrationDirectory, file));
const expectedFiles = new Set([
  ...[...appliedPaths].map(path => resolve(path)),
  ...[...forwardSet].map(path => resolve(path))
]);
const unexpected = activeFiles.filter(path => !expectedFiles.has(path));
const missing = [...expectedFiles].filter(path => !activeFiles.includes(path));
if (unexpected.length || missing.length) {
  throw new Error([
    ...unexpected.map(path => `Unclassified active migration: ${path}`),
    ...missing.map(path => `Manifest migration file missing: ${path}`)
  ].join('\n'));
}

console.log(`Verified ${entries.length} applied migration sources and ${forwardSet.size} staged forward migrations.`);
