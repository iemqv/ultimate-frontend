import { createHash } from 'node:crypto';
import {
  cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEGACY_HASHES } from './legacy-hashes.mjs';

export const SKILL = 'ultimate-frontend';
export const MARKER = '.ultimate-frontend.json';
export const ROOT = fileURLToPath(new URL('../', import.meta.url));
// Copied next to SKILL.md so an installed copy keeps its credits; ATTRIBUTION.md links them relatively.
const EXTRAS = ['LICENSE', 'NOTICE', 'ATTRIBUTION.md', 'licenses'];

export function packageVersion() {
  return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
}

/** Compare X.Y.Z versions numerically. */
export function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return Math.sign((pa[i] || 0) - (pb[i] || 0));
  return 0;
}

/** Content hash of a skill folder, ignoring the version marker. Line endings are normalized for Windows checkouts. */
export function treeHash(dir) {
  const hash = createHash('sha256');
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const path = join(d, name);
      const rel = relative(dir, path).split(sep).join('/');
      if (rel === MARKER) continue;
      const st = lstatSync(path);
      if (st.isDirectory()) walk(path);
      else {
        hash.update(`${rel}\0${st.isSymbolicLink() ? 'link' : 'file'}\0`);
        if (st.isFile()) hash.update(readFileSync(path).toString('latin1').replace(/\r\n/g, '\n'));
        hash.update('\0');
      }
    }
  };
  walk(dir);
  return hash.digest('hex');
}

function readMarker(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, MARKER), 'utf8'));
  } catch {
    return null;
  }
}

let staged;
/** Build the payload once per run in a temporary folder. */
export function stage() {
  if (staged) return staged;
  const dir = mkdtempSync(join(tmpdir(), 'ultimate-frontend-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  const payload = join(dir, SKILL);
  cpSync(join(ROOT, 'skills', SKILL), payload, { recursive: true });
  for (const name of EXTRAS) cpSync(join(ROOT, name), join(payload, name), { recursive: true });
  const version = packageVersion();
  const hash = treeHash(payload);
  writeFileSync(join(payload, MARKER), JSON.stringify({ name: SKILL, version, hash }, null, 2) + '\n');
  staged = { dir: payload, version, hash };
  return staged;
}

/**
 * What sits at a skill folder:
 * missing | link | not-dir | current | clean (an untouched copy of another version) | modified | foreign
 */
export function inspect(dest) {
  const st = lstatSync(dest, { throwIfNoEntry: false });
  if (!st) return { kind: 'missing' };
  if (st.isSymbolicLink()) return { kind: 'link' };
  if (!st.isDirectory()) return { kind: 'not-dir' };
  const hash = treeHash(dest);
  const marker = readMarker(dest);
  if (hash === stage().hash) return { kind: 'current', version: stage().version, marker };
  if (marker?.hash === hash) return { kind: 'clean', version: marker.version };
  if (!marker && LEGACY_HASHES[hash]) return { kind: 'clean', version: LEGACY_HASHES[hash] };
  let name = null;
  try {
    name = readFileSync(join(dest, 'SKILL.md'), 'utf8').match(/^---\r?\n[\s\S]*?^name:\s*(\S+)/m)?.[1];
  } catch {}
  if (name === SKILL) return { kind: 'modified', version: marker?.version ?? null };
  return { kind: 'foreign' };
}

/**
 * Create the skills folder. Inside a project, refuse links on the way so a copy never lands outside it.
 * Global folders may be links (dotfile managers often link ~/.claude and similar).
 */
function ensureDir(skillsDir, scope, projectRoot) {
  if (scope !== 'project') return mkdirSync(skillsDir, { recursive: true });
  const root = resolve(projectRoot);
  let current = root;
  for (const part of relative(root, skillsDir).split(sep)) {
    current = join(current, part);
    try {
      mkdirSync(current);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
    if (!lstatSync(current).isDirectory()) throw new Error(`Expected a directory, not a file or link: ${current}`);
  }
}

/** Windows can briefly lock a freshly written folder (indexing, antivirus); retry the rename. */
function rename(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      return renameSync(from, to);
    } catch (err) {
      if (attempt >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(err.code)) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

function backupPath(skillsDir) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  // Outside the skills folder, so agents don't load the backup as a second skill.
  return join(dirname(skillsDir), `.${SKILL}-backup-${stamp}`);
}

/**
 * Install or update the skill in one skills folder.
 * action: installed | current | updated | replaced | skipped | blocked (with reason)
 */
export function installInto(skillsDir, { scope, projectRoot, force = false, dryRun = false, onlyExisting = false }) {
  const dest = join(skillsDir, SKILL);
  const { version, dir: payload } = stage();
  const state = inspect(dest);
  const result = { dest, from: state.version ?? null, to: version, state: state.kind, dryRun };

  switch (state.kind) {
    case 'missing':
      if (onlyExisting) return { ...result, action: 'skipped' };
      result.action = 'installed';
      break;
    case 'link':
      return { ...result, action: 'blocked', reason: 'is a link; remove it to install a copy' };
    case 'not-dir':
      return { ...result, action: 'blocked', reason: 'is a file, not a folder' };
    case 'current':
      if (!dryRun && state.marker?.version !== version) writeFileSync(join(dest, MARKER), readFileSync(join(payload, MARKER)));
      return { ...result, action: 'current' };
    case 'clean':
      if (!force && compareVersions(state.version, version) > 0) {
        return { ...result, action: 'blocked', reason: `has newer ${state.version}; run npx ultimate-frontend@latest` };
      }
      result.action = 'updated';
      break;
    case 'modified':
    case 'foreign':
      if (!force) {
        const reason = state.kind === 'modified'
          ? 'has local edits; rerun with --force to replace it (a backup is kept)'
          : 'contains a different skill; rerun with --force to replace it (a backup is kept)';
        return { ...result, action: 'blocked', reason };
      }
      result.action = 'replaced';
      result.backup = backupPath(skillsDir);
      break;
  }
  if (dryRun) return result;

  ensureDir(skillsDir, scope, projectRoot);
  const tmp = mkdtempSync(join(dirname(skillsDir), `.${SKILL}-`));
  try {
    rmSync(tmp, { recursive: true, force: true });
    cpSync(payload, tmp, { recursive: true });
    if (result.action === 'replaced') rename(dest, result.backup);
    else if (result.action === 'updated') rmSync(dest, { recursive: true, force: true });
    rename(tmp, dest);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return result;
}

/** action: missing | removed | blocked (with reason) */
export function removeFrom(skillsDir, { force = false, dryRun = false } = {}) {
  const dest = join(skillsDir, SKILL);
  const state = inspect(dest);
  const result = { dest, state: state.kind, version: state.version ?? null, dryRun };
  if (state.kind === 'missing') return { ...result, action: 'missing' };
  if (state.kind === 'link' || state.kind === 'not-dir') return { ...result, action: 'blocked', reason: `is a ${state.kind === 'link' ? 'link' : 'file'}; remove it by hand` };
  if (state.kind === 'foreign') return { ...result, action: 'blocked', reason: 'contains a different skill' };
  if (state.kind === 'modified' && !force) return { ...result, action: 'blocked', reason: 'has local edits; rerun with --force to delete them' };
  if (!dryRun) rmSync(dest, { recursive: true, force: true });
  return { ...result, action: 'removed' };
}

