#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const templatePath = fileURLToPath(new URL('../assets/ELICIT.notes.template.md', import.meta.url));

function usage() {
  return `Usage: init-elicit.mjs --title TITLE [--project DIR] [--subject-id ID]
       (--input TEXT | --input-file FILE | --stdin) [--format text|json]`;
}

function parse(argv) {
  const options = { project: '.', format: 'text' };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--stdin') {
      options.stdin = true;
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
  const destination = path.join(project, 'ELICIT.notes.md');
  const replacements = {
    '{{TITLE_FRONTMATTER}}': JSON.stringify(options.title.trim()),
    '{{TITLE}}': options.title.trim().replaceAll('\r', ' ').replaceAll('\n', ' '),
    '{{SUBJECT_ID}}': subjectId,
    '{{STARTED_AT}}': new Date().toISOString(),
    '{{ORIGINAL_INPUT_SHA256}}': digest,
    '{{ORIGINAL_INPUT}}': quoteBlock(originalInput),
  };

  let content;
  try {
    content = await readFile(templatePath, 'utf8');
    for (const [token, value] of Object.entries(replacements)) content = content.replaceAll(token, value);
    await writeFile(destination, content, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') {
      process.stderr.write(`Refusing to overwrite existing notebook: ${destination}\n`);
      process.exitCode = 1;
      return;
    }
    process.stderr.write(`Unable to initialize notebook: ${error.message}\n`);
    process.exitCode = 2;
    return;
  }

  const result = { schemaVersion: 1, status: 'created', file: destination, subjectId, originalInputSha256: digest };
  process.stdout.write(options.format === 'json'
    ? `${JSON.stringify(result)}\n`
    : `Created ${destination}\nSubject: ${subjectId}\nOriginal input SHA-256: ${digest}\n`);
}

await main();
