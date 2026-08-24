#!/usr/bin/env node

import { access, cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { accessSync, constants, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const packageRoot = fileURLToPath(new URL('..', import.meta.url));
const sourceSkill = path.join(packageRoot, 'skills', 'engi-elicit');
const packageInfo = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'));
const skillName = 'engi-elicit';
const markerName = '.engi-elicit-install.json';

function homePath(...parts) {
  return path.join(os.homedir(), ...parts);
}

function hostDefinitions() {
  const codexHome = process.env.CODEX_HOME ? path.resolve(process.env.CODEX_HOME) : homePath('.codex');
  const claudeHome = process.env.CLAUDE_CONFIG_DIR ? path.resolve(process.env.CLAUDE_CONFIG_DIR) : homePath('.claude');
  return {
    codex: {
      label: 'Codex',
      destination: path.join(codexHome, 'skills', skillName),
      signals: [codexHome],
      commands: ['codex'],
    },
    claude: {
      label: 'Claude',
      destination: path.join(claudeHome, 'skills', skillName),
      signals: [claudeHome],
      commands: ['claude'],
    },
    'kimi-code': {
      label: 'Kimi Code',
      destination: homePath('.kimi', 'skills', skillName),
      signals: [homePath('.kimi'), homePath('.kimi-code')],
      commands: ['kimi'],
    },
    antigravity: {
      label: 'Antigravity',
      destination: homePath('.gemini', 'config', 'skills', skillName),
      signals: [homePath('.gemini', 'antigravity-cli'), homePath('.gemini', 'config')],
      commands: ['agy'],
    },
  };
}

function executableExists(command) {
  const extensions = process.platform === 'win32'
    ? (process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';')
    : [''];
  for (const directory of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      try {
        accessSync(path.join(directory, `${command}${extension}`), constants.X_OK);
        return true;
      } catch {}
    }
  }
  return false;
}

function detectedHosts(definitions) {
  return Object.entries(definitions)
    .filter(([, host]) => host.signals.some(existsSync) || host.commands.some(executableExists))
    .map(([id]) => id);
}

function parse(argv) {
  const options = { hosts: [] };
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value.startsWith('--')) {
      positional.push(value);
      continue;
    }
    const [rawKey, inline] = value.slice(2).split(/=(.*)/s, 2);
    if (['all', 'dry-run', 'force', 'yes', 'help', 'version'].includes(rawKey)) {
      options[rawKey] = true;
      continue;
    }
    if (!['host', 'target'].includes(rawKey)) throw new Error(`unknown option: --${rawKey}`);
    const next = inline ?? argv[++index];
    if (!next || next.startsWith('--')) throw new Error(`missing value for --${rawKey}`);
    if (rawKey === 'host') options.hosts.push(...next.split(',').map(item => item.trim()).filter(Boolean));
    else options.target = next;
  }
  if (positional.length > 1) throw new Error(`unexpected argument: ${positional.slice(1).join(' ')}`);
  options.command = positional[0] || 'install';
  return options;
}

function usage() {
  return `Engi Elicit Skill installer ${packageInfo.version}

Usage:
  engi-elicit install [--host HOST[,HOST...]] [--all] [--target DIR]
  engi-elicit update  [--host HOST[,HOST...]] [--all] [--target DIR]
  engi-elicit check   [--host HOST[,HOST...]] [--all] [--target DIR]
  engi-elicit uninstall [--host HOST[,HOST...]] [--all] [--target DIR]

Hosts: codex, claude, kimi-code, antigravity

Options:
  --host HOST   Select one or more hosts; may be repeated
  --all         Select every detected host explicitly
  --target DIR  Use a custom parent skills directory
  --dry-run     Print actions without modifying files
  --force       Replace or remove an unmanaged existing installation
  --yes         Skip the final interactive confirmation
  --help        Show this help
  --version     Show the package version
`;
}

async function chooseInteractively(definitions, detected) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (!detected.length) {
      const custom = (await terminal.question('No Agent host detected. Enter a parent skills directory: ')).trim();
      if (!custom) throw new Error('no installation target selected');
      return { custom };
    }
    process.stdout.write('Detected Agent hosts:\n\n');
    detected.forEach((id, index) => {
      const host = definitions[id];
      process.stdout.write(`  ${index + 1}. ${host.label} -> ${host.destination}\n`);
    });
    process.stdout.write('  a. All detected hosts\n  c. Custom directory\n\n');
    const answer = (await terminal.question('Select hosts (comma-separated numbers, a, or c): ')).trim().toLowerCase();
    if (answer === 'a') return { hosts: detected };
    if (answer === 'c') {
      const custom = (await terminal.question('Enter a parent skills directory: ')).trim();
      if (!custom) throw new Error('no installation target selected');
      return { custom };
    }
    const indexes = answer.split(',').map(value => Number.parseInt(value.trim(), 10));
    if (!indexes.length || indexes.some(value => !Number.isInteger(value) || value < 1 || value > detected.length)) {
      throw new Error('invalid host selection');
    }
    return { hosts: [...new Set(indexes.map(value => detected[value - 1]))] };
  } finally {
    terminal.close();
  }
}

async function resolveTargets(options, definitions, detected) {
  if (options.target && (options.hosts.length || options.all)) throw new Error('--target cannot be combined with --host or --all');
  if (options.all && options.hosts.length) throw new Error('--all cannot be combined with --host');
  if (options.target) {
    const parent = path.resolve(options.target);
    return [{ id: 'custom', label: 'Custom', destination: path.basename(parent) === skillName ? parent : path.join(parent, skillName) }];
  }
  let selected = [...new Set(options.hosts)];
  if (options.all) {
    if (!detected.length) throw new Error('no Agent hosts detected; use --host or --target');
    selected = detected;
  }
  if (!selected.length) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new Error('no host selected in a non-interactive session; use --host, --all, or --target');
    }
    const choice = await chooseInteractively(definitions, detected);
    if (choice.custom) {
      const parent = path.resolve(choice.custom);
      return [{ id: 'custom', label: 'Custom', destination: path.basename(parent) === skillName ? parent : path.join(parent, skillName) }];
    }
    selected = choice.hosts;
  }
  for (const id of selected) if (!definitions[id]) throw new Error(`unknown host: ${id}`);
  return selected.map(id => ({ id, label: definitions[id].label, destination: definitions[id].destination }));
}

async function marker(destination) {
  try {
    return JSON.parse(await readFile(path.join(destination, markerName), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

async function inspect(target) {
  const installed = existsSync(target.destination);
  return {
    ...target,
    installed,
    valid: installed && existsSync(path.join(target.destination, 'SKILL.md')),
    marker: installed ? await marker(target.destination) : null,
  };
}

async function preflight(command, targets, force) {
  const inspected = await Promise.all(targets.map(inspect));
  for (const target of inspected) {
    if (command === 'install' && target.installed && !force) {
      throw new Error(`${target.label} already has ${target.destination}; use update or --force`);
    }
    if (command === 'update' && !target.installed) throw new Error(`${target.label} is not installed: ${target.destination}`);
    if (command === 'update' && !target.marker && !force) {
      throw new Error(`${target.label} installation is unmanaged; use --force to replace it`);
    }
    if (command === 'uninstall' && target.installed && !target.marker && !force) {
      throw new Error(`${target.label} installation is unmanaged; use --force to remove it`);
    }
  }
  return inspected;
}

async function install(target, dryRun) {
  if (dryRun) return;
  const parent = path.dirname(target.destination);
  const temporary = path.join(parent, `.${skillName}.tmp-${process.pid}-${Date.now()}`);
  const backup = path.join(parent, `.${skillName}.backup-${process.pid}-${Date.now()}`);
  await mkdir(parent, { recursive: true });
  await rm(temporary, { recursive: true, force: true });
  await cp(sourceSkill, temporary, {
    recursive: true,
    filter: source => path.basename(source) !== '.DS_Store',
  });
  await writeFile(path.join(temporary, markerName), `${JSON.stringify({
    package: packageInfo.name,
    version: packageInfo.version,
    host: target.id,
    installedAt: new Date().toISOString(),
  }, null, 2)}\n`);
  let movedExisting = false;
  try {
    if (existsSync(target.destination)) {
      await rename(target.destination, backup);
      movedExisting = true;
    }
    await rename(temporary, target.destination);
    if (movedExisting) await rm(backup, { recursive: true, force: true });
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    if (movedExisting && !existsSync(target.destination)) await rename(backup, target.destination);
    throw error;
  }
}

async function uninstall(target, dryRun) {
  if (dryRun || !existsSync(target.destination)) return;
  const removed = `${target.destination}.removing-${process.pid}-${Date.now()}`;
  await rename(target.destination, removed);
  await rm(removed, { recursive: true, force: true });
}

async function confirm(targets, command, options) {
  process.stdout.write(`${command === 'check' ? 'Checking' : options['dry-run'] ? 'Dry run' : 'Planned action'}:\n`);
  for (const target of targets) process.stdout.write(`  ${target.label} -> ${target.destination}\n`);
  if (command === 'check' || options.yes || options.hosts.length || options.all || options.target || options['dry-run']) return;
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await terminal.question(`Continue with ${command}? [y/N] `)).trim().toLowerCase();
    if (!['y', 'yes'].includes(answer)) throw new Error('cancelled');
  } finally {
    terminal.close();
  }
}

async function main() {
  await access(path.join(sourceSkill, 'SKILL.md'));
  const options = parse(process.argv.slice(2));
  if (options.help) return process.stdout.write(usage());
  if (options.version) return process.stdout.write(`${packageInfo.version}\n`);
  if (!['install', 'update', 'check', 'uninstall'].includes(options.command)) throw new Error(`unknown command: ${options.command}`);
  const definitions = hostDefinitions();
  const detected = detectedHosts(definitions);
  const targets = await resolveTargets(options, definitions, detected);
  await confirm(targets, options.command, options);
  const inspected = await preflight(options.command, targets, options.force);

  if (options.command === 'check') {
    let healthy = true;
    for (const target of inspected) {
      const status = !target.installed ? 'missing'
        : !target.valid ? 'invalid'
          : !target.marker ? 'unmanaged'
            : target.marker.version === packageInfo.version ? `current (${packageInfo.version})`
              : `version ${target.marker.version}; available ${packageInfo.version}`;
      process.stdout.write(`${target.label}: ${status}\n`);
      if (status !== `current (${packageInfo.version})`) healthy = false;
    }
    if (!healthy) process.exitCode = 1;
    return;
  }

  for (const target of inspected) {
    if (options.command === 'uninstall') await uninstall(target, options['dry-run']);
    else await install(target, options['dry-run']);
    process.stdout.write(`${options['dry-run'] ? 'Would complete' : 'Completed'} ${options.command}: ${target.destination}\n`);
  }
}

main().catch(error => {
  process.stderr.write(`Error: ${error.message}\n`);
  process.exitCode = 1;
});
