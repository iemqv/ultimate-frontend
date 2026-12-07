// Best-effort check for a newer npm release. Never blocks installation:
// short timeout, cached for a day, off in CI, offline npm and when disabled.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from './agents.mjs';
import { compareVersions, packageVersion, SKILL } from './installer.mjs';

export const UPDATE_COMMAND = 'npx ultimate-frontend@latest update';
const DAY = 24 * 60 * 60 * 1000;

function registryUrl() {
  if (process.env.ULTIMATE_FRONTEND_UPDATE_URL) return process.env.ULTIMATE_FRONTEND_UPDATE_URL;
  const registry = (process.env.npm_config_registry || 'https://registry.npmjs.org/').replace(/\/?$/, '/');
  return `${registry}${SKILL}/latest`;
}

function cacheFile() {
  const base = process.env.XDG_CACHE_HOME && !process.env.ULTIMATE_FRONTEND_HOME
    ? process.env.XDG_CACHE_HOME
    : join(home(), '.cache');
  return join(base, SKILL, 'update-check.json');
}

export function updateCheckDisabled() {
  const env = process.env;
  return Boolean(env.ULTIMATE_FRONTEND_NO_UPDATE_CHECK || env.CI || env.NO_UPDATE_NOTIFIER || env.npm_config_offline === 'true');
}

/** Latest published version, or null when it cannot be read. */
export async function latestVersion({ fresh = false, timeoutMs = 1500 } = {}) {
  const file = cacheFile();
  if (!fresh) {
    try {
      const cached = JSON.parse(readFileSync(file, 'utf8'));
      if (Date.now() - cached.checkedAt < DAY && typeof cached.latest === 'string') return cached.latest;
    } catch {}
  }
  try {
    const res = await fetch(registryUrl(), { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } });
    if (!res.ok) return null;
    const { version } = await res.json();
    if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
    try {
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, JSON.stringify({ latest: version, checkedAt: Date.now() }) + '\n');
    } catch {}
    return version;
  } catch {
    return null;
  }
}

/** The newer release, if the running installer or any listed install is behind it. */
export async function availableUpdate(installedVersions = [], options) {
  const latest = await latestVersion(options);
  if (!latest) return null;
  const oldest = [packageVersion(), ...installedVersions.filter(Boolean)].sort(compareVersions)[0];
  return compareVersions(latest, oldest) > 0 ? { latest, oldest } : null;
}
