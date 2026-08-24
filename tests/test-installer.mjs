import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const cli = path.resolve('bin/engi-elicit.mjs');
const packageVersion = JSON.parse(await readFile(path.resolve('package.json'), 'utf8')).version;

async function sandbox(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'engi-elicit-installer-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function run(home, ...args) {
  const { CODEX_HOME: _codexHome, CLAUDE_CONFIG_DIR: _claudeHome, ...environment } = process.env;
  return spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
    env: { ...environment, HOME: home, PATH: '' },
  });
}

test('reports package version and installer help', async t => {
  const home = await sandbox(t);
  const version = run(home, '--version');
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), packageVersion);
  const help = run(home, '--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /install \[--host/);
  assert.match(help.stdout, /Hosts: codex, claude, kimi-code, antigravity/);
});

test('requires an explicit target when several hosts are detected non-interactively', async t => {
  const home = await sandbox(t);
  await mkdir(path.join(home, '.codex'));
  await mkdir(path.join(home, '.kimi-code'));
  const result = run(home, 'install');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no host selected in a non-interactive session/);
});

test('installs, checks, updates, and uninstalls an explicit host', async t => {
  const home = await sandbox(t);
  const destination = path.join(home, '.codex', 'skills', 'engi-elicit');
  let result = run(home, 'install', '--host', 'codex');
  assert.equal(result.status, 0, result.stderr);
  const marker = JSON.parse(await readFile(path.join(destination, '.engi-elicit-install.json')));
  assert.equal(marker.host, 'codex');
  assert.equal(marker.version, packageVersion);
  assert.match(await readFile(path.join(destination, 'SKILL.md'), 'utf8'), /name: engi-elicit/);
  assert.match(await readFile(path.join(destination, 'references/document-contract.md'), 'utf8'), /machine contract/i);

  result = run(home, 'install', '--host', 'codex');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /already has/);
  result = run(home, 'check', '--host', 'codex');
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.includes(`current (${packageVersion})`));
  assert.equal(run(home, 'update', '--host', 'codex').status, 0);
  assert.equal(run(home, 'uninstall', '--host', 'codex').status, 0);
  assert.equal(run(home, 'check', '--host', 'codex').status, 1);
});

test('--all installs separately for every detected host', async t => {
  const home = await sandbox(t);
  await Promise.all(['.codex', '.claude', '.kimi-code', path.join('.gemini', 'config')]
    .map(directory => mkdir(path.join(home, directory), { recursive: true })));
  const result = run(home, 'install', '--all');
  assert.equal(result.status, 0, result.stderr);
  for (const destination of [
    path.join(home, '.codex', 'skills', 'engi-elicit', 'SKILL.md'),
    path.join(home, '.claude', 'skills', 'engi-elicit', 'SKILL.md'),
    path.join(home, '.kimi', 'skills', 'engi-elicit', 'SKILL.md'),
    path.join(home, '.gemini', 'config', 'skills', 'engi-elicit', 'SKILL.md'),
  ]) assert.match(await readFile(destination, 'utf8'), /name: engi-elicit/);
});

test('installs into the Antigravity global skills directory', async t => {
  const home = await sandbox(t);
  const destination = path.join(home, '.gemini', 'config', 'skills', 'engi-elicit');
  const result = run(home, 'install', '--host', 'antigravity');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(await readFile(path.join(destination, '.engi-elicit-install.json'))).host, 'antigravity');
  assert.match(await readFile(path.join(destination, 'SKILL.md'), 'utf8'), /name: engi-elicit/);
});

test('supports custom targets and dry-run without writing', async t => {
  const home = await sandbox(t);
  const parent = path.join(home, 'custom-skills');
  const dry = run(home, 'install', '--target', parent, '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /Would complete install/);
  assert.equal(run(home, 'check', '--target', parent).status, 1);

  const install = run(home, 'install', '--target', parent);
  assert.equal(install.status, 0, install.stderr);
  assert.match(await readFile(path.join(parent, 'engi-elicit', 'SKILL.md'), 'utf8'), /name: engi-elicit/);
});

test('refuses to update or remove an unmanaged installation without force', async t => {
  const home = await sandbox(t);
  const destination = path.join(home, '.codex', 'skills', 'engi-elicit');
  await mkdir(destination, { recursive: true });
  await writeFile(path.join(destination, 'SKILL.md'), 'unmanaged\n');
  const update = run(home, 'update', '--host', 'codex');
  assert.equal(update.status, 1);
  assert.match(update.stderr, /unmanaged/);
  const uninstall = run(home, 'uninstall', '--host', 'codex');
  assert.equal(uninstall.status, 1);
  assert.match(uninstall.stderr, /unmanaged/);
  assert.equal(run(home, 'update', '--host', 'codex', '--force').status, 0);
});
