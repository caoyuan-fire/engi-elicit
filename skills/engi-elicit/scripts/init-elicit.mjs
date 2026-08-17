#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const templatePath = fileURLToPath(new URL('../assets/ELICIT.notes.template.md', import.meta.url));

function usage() {
  return `Usage: init-elicit.mjs --title TITLE [--project DIR] [--subject-id ID]
       (--input TEXT | --input-file FILE | --stdin) [--migrate-legacy]
       [--format text|json]`;
}

function parse(argv) {
  const options = { project: '.', format: 'text' };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--stdin') {
      options.stdin = true;
      continue;
    }
    if (argument === '--migrate-legacy') {
      options.migrate_legacy = true;
      continue;
    }
    if (argument === '--help') {
      options.help = true;
      continue;
    }
    if (!argument.startsWith('--')) throw new Error(`unexpected argument: ${argument}`);
    const key = argument.slice(2);
    if (!['project', 'title', 'subject-id', 'input', 'input-file', 'format'].includes(key)) {
      throw new Error(`unknown option: ${argument}`);
    }
    const value = argv[++index];
    if (value === undefined) throw new Error(`missing value for ${argument}`);
    options[key.replace('-', '_')] = value;
  }
  return options;
}

async function readable(file) {
  try {
    return await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function existingSubjectId(...contents) {
  for (const content of contents) {
    const match = content?.match(/^subjectId:\s*["']?([a-z0-9]+(?:-[a-z0-9]+)*)["']?\s*$/m);
    if (match) return match[1];
  }
  return 'previous';
}

function frontmatterScalar(content, field) {
  const match = content?.match(new RegExp(`^${field}:\\s*["']?([^\\r\\n"']+)["']?\\s*$`, 'm'));
  return match?.[1]?.trim() || null;
}

async function loadIndex(collection) {
  const file = path.join(collection, 'index.json');
  const content = await readable(file);
  if (content === null) return { schema: 'engifoundry.elicit-index/v2', updatedAt: null, subjects: [] };
  const index = JSON.parse(content);
  if (index.schema !== 'engifoundry.elicit-index/v2' || !Array.isArray(index.subjects)) {
    throw new Error(`Invalid elicitation index: ${file}`);
  }
  return index;
}

async function saveIndex(collection, index) {
  const file = path.join(collection, 'index.json');
  const temporary = path.join(collection, `.index.tmp-${process.pid}-${Date.now()}.json`);
  index.updatedAt = new Date().toISOString();
  index.subjects.sort((left, right) => left.subjectId.localeCompare(right.subjectId));
  try {
    await writeFile(temporary, `${JSON.stringify(index, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

function upsertSubject(index, subject) {
  const position = index.subjects.findIndex(item => item.subjectId === subject.subjectId);
  if (position === -1) index.subjects.push(subject);
  else index.subjects[position] = { ...index.subjects[position], ...subject };
}

function slug(value, digest) {
  const normalized = value.normalize('NFKD').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return normalized || `elicit-${digest.slice(0, 8)}`;
}

function quoteBlock(value) {
  return value.split(/\r?\n/).map(line => line.length ? `> ${line}` : '>').join('\n');
}

async function stdinText() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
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
  const inputModes = [options.input !== undefined, options.input_file !== undefined, options.stdin === true].filter(Boolean).length;
  if (!options.title?.trim() || inputModes !== 1 || !['text', 'json'].includes(options.format)) {
    process.stderr.write(`${usage()}\n`);
    process.exitCode = 2;
    return;
  }

  let originalInput;
  try {
    originalInput = options.input_file !== undefined
      ? await readFile(path.resolve(options.input_file), 'utf8')
      : options.stdin ? await stdinText() : options.input;
  } catch (error) {
    process.stderr.write(`Unable to read original input: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }
  if (!originalInput.trim()) {
    process.stderr.write('Original input must not be empty.\n');
    process.exitCode = 2;
    return;
  }

  const digest = createHash('sha256').update(originalInput, 'utf8').digest('hex');
  const subjectId = options.subject_id || slug(options.title, digest);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(subjectId) || subjectId.length > 64) {
    process.stderr.write('subject-id must be lower-case hyphen-case and at most 64 characters.\n');
    process.exitCode = 2;
    return;
  }

  const project = path.resolve(options.project);
  const collection = path.join(project, 'ELICIT');
  const subjectDirectory = path.join(collection, subjectId);
  const destination = path.join(subjectDirectory, 'ELICIT.notes.md');
  const legacyNotesPath = path.join(project, 'ELICIT.notes.md');
  const legacyFinalPath = path.join(project, 'ELICIT.md');
  const replacements = {
    '{{TITLE_FRONTMATTER}}': JSON.stringify(options.title.trim()),
    '{{TITLE}}': options.title.trim().replaceAll('\r', ' ').replaceAll('\n', ' '),
    '{{SUBJECT_ID}}': subjectId,
    '{{STARTED_AT}}': new Date().toISOString(),
    '{{ORIGINAL_INPUT_SHA256}}': digest,
    '{{ORIGINAL_INPUT}}': quoteBlock(originalInput),
  };

  let content;
  let legacyNotes;
  let legacyFinal;
  let index;
  try {
    content = await readFile(templatePath, 'utf8');
    for (const [token, value] of Object.entries(replacements)) content = content.replaceAll(token, value);
    [legacyNotes, legacyFinal] = await Promise.all([readable(legacyNotesPath), readable(legacyFinalPath)]);
    index = await loadIndex(collection);
  } catch (error) {
    process.stderr.write(`Unable to initialize notebook: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }

  const legacyExists = legacyNotes !== null || legacyFinal !== null;
  const legacySubjectId = existingSubjectId(legacyNotes, legacyFinal);
  if (legacyExists && options.migrate_legacy && legacySubjectId === subjectId) {
    process.stderr.write(`Legacy root artifacts already represent subject ${subjectId}; resume them instead of initializing a duplicate.\n`);
    process.exitCode = 1;
    return;
  }

  const legacyDirectory = path.join(collection, legacySubjectId);
  const moved = [];
  let createdSubjectDirectory = false;
  let createdLegacyDirectory = false;
  try {
    await mkdir(collection, { recursive: true });
    await mkdir(subjectDirectory);
    createdSubjectDirectory = true;
    if (legacyExists && options.migrate_legacy) {
      await mkdir(legacyDirectory);
      createdLegacyDirectory = true;
      for (const [source, name, exists] of [
        [legacyNotesPath, 'ELICIT.notes.md', legacyNotes !== null],
        [legacyFinalPath, 'ELICIT.md', legacyFinal !== null],
      ]) {
        if (!exists) continue;
        const migrated = path.join(legacyDirectory, name);
        await rename(source, migrated);
        moved.push([migrated, source]);
      }
    }
    await writeFile(destination, content, { encoding: 'utf8', flag: 'wx' });
    if (legacyExists && options.migrate_legacy) {
      const legacyUpdatedAt = new Date().toISOString();
      const legacyStatus = legacyFinal !== null ? 'elicited' : 'eliciting';
      upsertSubject(index, {
        subjectId: legacySubjectId,
        title: frontmatterScalar(legacyNotes, 'title') || frontmatterScalar(legacyFinal, 'title') || legacySubjectId,
        path: `ELICIT/${legacySubjectId}`,
        status: legacyStatus,
        statusUpdatedAt: legacyUpdatedAt,
        statusAudit: [{
          from: null,
          to: legacyStatus,
          at: legacyUpdatedAt,
          reason: 'Migrated from the legacy project-root artifact layout.',
        }],
        updatedAt: legacyUpdatedAt,
      });
    }
    const subjectUpdatedAt = new Date().toISOString();
    upsertSubject(index, {
      subjectId,
      title: options.title.trim(),
      path: `ELICIT/${subjectId}`,
      status: 'eliciting',
      statusUpdatedAt: subjectUpdatedAt,
      statusAudit: [{
        from: null,
        to: 'eliciting',
        at: subjectUpdatedAt,
        reason: 'Initialized a new elicitation subject.',
      }],
      updatedAt: subjectUpdatedAt,
    });
    await saveIndex(collection, index);
  } catch (error) {
    if (createdSubjectDirectory) await rm(subjectDirectory, { recursive: true, force: true });
    for (const [archived, source] of moved.reverse()) await rename(archived, source);
    if (createdLegacyDirectory) await rm(legacyDirectory, { recursive: true, force: true });
    process.stderr.write(error.code === 'EEXIST'
      ? `Refusing to overwrite existing elicitation subject: ${subjectDirectory}\n`
      : `Unable to initialize notebook: ${error.message}\n`);
    process.exitCode = error.code === 'EEXIST' ? 1 : 2;
    return;
  }

  const result = {
    schemaVersion: 1,
    status: 'created',
    file: destination,
    subjectId,
    originalInputSha256: digest,
    ...(legacyExists && options.migrate_legacy ? { migratedLegacy: legacyDirectory } : {}),
  };
  process.stdout.write(options.format === 'json'
    ? `${JSON.stringify(result)}\n`
    : `${legacyExists && options.migrate_legacy ? `Migrated legacy artifacts to ${legacyDirectory}\n` : ''}Created ${destination}\nSubject: ${subjectId}\nOriginal input SHA-256: ${digest}\n`);
}

await main();
