# Skill distribution

Install one copy of `skills/ultimate-frontend` in each skills folder that the chosen agents scan, in the project, in the user's home folder, or both. Keep one source of instructions and copy the references, attribution, notices and licenses with it. The installer does not modify agent settings, add hooks, install browsers or build the optional Rust CLI. The project layouts of the first seven agents follow [Impeccable's provider directory table](https://github.com/pbakaus/impeccable#installation). The other agents and all global folders follow the [skills CLI agent table](https://github.com/vercel-labs/skills/blob/main/docs/agents.md). `lib/agents.mjs` holds the table.

The installer must work from the packed npm artifact, without dependencies or a network connection after download. Test each destination in a temporary project and a temporary home folder. A repeat install must leave matching files alone. Inside a project it must refuse a linked destination or provider folder. A global folder may be reached through a link, because dotfile managers often link `~/.claude` and similar folders.

## Versions and updates

Each copy holds `.ultimate-frontend.json` with its version and a hash of its files. `update` and `install` replace a copy only when its files still match that hash, so a local edit is never overwritten silently. Copies installed by 0.6.0 to 0.7.2 have no marker; `lib/legacy-hashes.mjs` lists their hash. Add a release's hash there only if a future release drops the marker. `--force` moves an edited copy to a `.ultimate-frontend-backup-*` folder beside the skills folder, where agents don't load it.

The update notice asks the npm registry for `ultimate-frontend/latest` with a short timeout. It caches the answer for a day. It is off when `CI`, `NO_UPDATE_NOTIFIER` or `ULTIMATE_FRONTEND_NO_UPDATE_CHECK` is set, or npm runs offline. A failed check never fails a command.

Release checks cover the packaged installer, engine CLI, and browser adapter. Agent discovery is a separate host-level check: a correct directory layout does not prove a live agent loaded the skill.

## Publish a version

Register `iemqv`, `ultimate-frontend` and `release.yml` in the npm package's GitHub Actions trusted publisher settings. Leave the environment blank and allow `npm publish`. No repository npm token is needed.

Every push to `main` runs Check. After it passes, Release creates one version for that push, publishes it to npm and attaches the same archive to a GitHub Release. A push with several commits produces one release. Other branches and pull requests do not publish.

**Patch:** change nothing. After `v0.7.0`, the next push releases `0.7.1`. **Minor or major:** set `version` in the root `package.json` to the desired higher version, for example `0.8.0` or `1.0.0`, and push. The workflow stamps the npm and Rust manifests in a release-only commit and tags it. It never pushes back to `main`. Thus `package.json` on `main` contains the requested version, not necessarily the latest published patch.

If publication is interrupted, rerun the failed job. It reuses the tag reserved for that push and checks the archive against any existing npm publication and GitHub release asset. An older push cannot replace a newer release as `latest`; if that push has already been superseded, apply any needed change on current `main`.
