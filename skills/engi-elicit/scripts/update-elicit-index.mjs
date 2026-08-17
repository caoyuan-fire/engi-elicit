#!/usr/bin/env node

import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const statuses = new Set(['eliciting', 'elicited', 'in-development', 'development-complete', 'obsolete']);

function usage() {
  return `Usage: update-elicit-index.mjs --project DIR --subject-id ID
       --status eliciting|elicited|in-development|development-complete|obsolete
       --reason TEXT`;
}

function parse(argv) {
  const options = { project: '.' };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help') return { help: true };
    if (!['--project', '--subject-id', '--status', '--reason'].includes(argument)) {
      throw new Error(`unknown option: ${argument}`);
    }
    const value = argv[++index];
    if (value === undefined) throw new Error(`missing value for ${argument}`);
    options[argument.slice(2).replaceAll('-', '_')] = value;
  }
  return options;
}

async function main() {
  let options;
  try {
    options = parse(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n${usage()}\n`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  if (!options.subject_id || !statuses.has(options.status) || !options.reason?.trim()) {
    process.stderr.write(`${usage()}\n`);
    process.exitCode = 2;
    return;
  }

  const file = path.join(path.resolve(options.project), 'ELICIT', 'index.json');
  const temporary = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    const index = JSON.parse(await readFile(file, 'utf8'));
    if (index.schema !== 'engifoundry.elicit-index/v2' || !Array.isArray(index.subjects)) {
      throw new Error('invalid elicitation index schema');
    }
    const subject = index.subjects.find(item => item.subjectId === options.subject_id);
    if (!subject) throw new Error(`subject not found in index: ${options.subject_id}`);
    if (!statuses.has(subject.status)) throw new Error(`subject has invalid current status: ${subject.status}`);
    if (subject.status === options.status) throw new Error(`subject is already ${options.status}`);
    const changedAt = new Date().toISOString();
    subject.statusAudit ??= [];
    subject.statusAudit.push({ from: subject.status, to: options.status, at: changedAt, reason: options.reason.trim() });
    subject.status = options.status;
    subject.statusUpdatedAt = changedAt;
    subject.updatedAt = changedAt;
    index.updatedAt = subject.updatedAt;
    await writeFile(temporary, `${JSON.stringify(index, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, file);
    process.stdout.write(`Updated ${options.subject_id} in ${file}\n`);
  } catch (error) {
    await rm(temporary, { force: true });
    process.stderr.write(`Unable to update elicitation index: ${error.message}\n`);
    process.exitCode = 1;
  }
}

await main();
