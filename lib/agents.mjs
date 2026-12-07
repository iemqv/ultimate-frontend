// Where each agent looks for skills.
// `project` is relative to the project root and `global` to the home directory.
// The first seven keep the project layout of Impeccable's provider table, which earlier releases used.
// The rest follow https://github.com/vercel-labs/skills/blob/main/docs/agents.md (checked 2026-12-07).
// `detect` lists home-relative paths whose existence suggests the agent is installed.
// `env` names a variable that replaces the agent's config home when set.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const AGENTS = [
  { id: 'codex', name: 'Codex', project: '.agents/skills', global: '.agents/skills', detect: ['.codex'] },
  { id: 'claude', name: 'Claude Code', aliases: ['claude-code'], project: '.claude/skills', global: '.claude/skills', detect: ['.claude'], env: { name: 'CLAUDE_CONFIG_DIR', path: 'skills' } },
  { id: 'cursor', name: 'Cursor', project: '.cursor/skills', global: '.cursor/skills', detect: ['.cursor'] },
  { id: 'copilot', name: 'GitHub Copilot', aliases: ['github-copilot'], project: '.github/skills', global: '.copilot/skills', detect: ['.copilot'] },
  { id: 'gemini', name: 'Gemini CLI', aliases: ['gemini-cli'], project: '.gemini/skills', global: '.gemini/skills', detect: ['.gemini'] },
  { id: 'opencode', name: 'OpenCode', project: '.opencode/skills', global: '.config/opencode/skills', detect: ['.config/opencode'] },
  { id: 'pi', name: 'Pi', project: '.pi/skills', global: '.pi/agent/skills', detect: ['.pi'] },
  { id: 'windsurf', name: 'Windsurf', project: '.windsurf/skills', global: '.codeium/windsurf/skills', detect: ['.codeium/windsurf'] },
  { id: 'cline', name: 'Cline', project: '.agents/skills', global: '.agents/skills', detect: ['.cline'] },
  { id: 'roo', name: 'Roo Code', project: '.roo/skills', global: '.roo/skills', detect: ['.roo'] },
  { id: 'kilo', name: 'Kilo Code', project: '.agents/skills', global: '.kilo/skills', detect: ['.kilo'] },
  { id: 'amp', name: 'Amp', project: '.agents/skills', global: '.config/agents/skills', detect: ['.config/amp'] },
  { id: 'antigravity', name: 'Antigravity', project: '.agents/skills', global: '.gemini/config/skills', detect: ['.gemini/config'] },
  { id: 'droid', name: 'Factory Droid', project: '.agents/skills', global: '.factory/skills', detect: ['.factory'] },
  { id: 'goose', name: 'Goose', project: '.goose/skills', global: '.config/goose/skills', detect: ['.config/goose'] },
  { id: 'junie', name: 'Junie', project: '.junie/skills', global: '.junie/skills', detect: ['.junie'] },
  { id: 'kiro', name: 'Kiro CLI', aliases: ['kiro-cli'], project: '.kiro/skills', global: '.kiro/skills', detect: ['.kiro'] },
  { id: 'qwen', name: 'Qwen Code', aliases: ['qwen-code'], project: '.qwen/skills', global: '.qwen/skills', detect: ['.qwen'] },
  { id: 'augment', name: 'Augment', project: '.augment/skills', global: '.augment/skills', detect: ['.augment'] },
  { id: 'continue', name: 'Continue', project: '.continue/skills', global: '.continue/skills', detect: ['.continue'] },
  { id: 'trae', name: 'Trae', project: '.trae/skills', global: '.trae/skills', detect: ['.trae'] },
  { id: 'openhands', name: 'OpenHands', project: '.openhands/skills', global: '.openhands/skills', detect: ['.openhands'] },
  { id: 'crush', name: 'Crush', project: '.crush/skills', global: '.config/crush/skills', detect: ['.config/crush'] },
  { id: 'warp', name: 'Warp', project: '.agents/skills', global: '.agents/skills', detect: ['.warp'] },
];

export function home() {
  return resolve(process.env.ULTIMATE_FRONTEND_HOME || homedir());
}

export function findAgent(id) {
  const key = String(id).trim().toLowerCase();
  return AGENTS.find((a) => a.id === key || a.aliases?.includes(key));
}

/** Absolute skills folder (parent of the skill folder) for an agent and scope. */
export function skillsDir(agent, scope, projectRoot) {
  if (scope === 'project') return resolve(projectRoot, agent.project);
  if (agent.env && process.env[agent.env.name]) return resolve(process.env[agent.env.name], agent.env.path);
  return join(home(), agent.global);
}

export function detectAgents() {
  const h = home();
  return AGENTS.filter((a) => (a.env && process.env[a.env.name]) || a.detect.some((p) => existsSync(join(h, p))));
}
