#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const requiredSections = [
  'Original Proposition',
  'Core Proposition',
  'Deep Needs',
  'Project Shape',
  'Principles',
  'Constraints',
  'Key Tensions',
  'Assumptions',
  'Unknowns',
  'Scope Boundaries',
  'Effective Requirements',
  'Recommended Transition',
];
const requiredFields = ['schema', 'kind', 'status', 'title', 'subjectId', 'sourceNotes', 'finalizedAt', 'corePropositionId', 'readiness', 'recommendedNext'];
const allowedReadiness = new Set(['ready', 'conditional', 'research-required']);
const allowedNext = new Set(['research', 'prototype', 'product-design', 'visual-design', 'planning', 'implementation']);
const prefixes = new Set(['CP', 'NEED', 'PRI', 'CON', 'TEN', 'ASM', 'UNK', 'OOS', 'REQ']);
const sectionPrefixes = new Map([
  ['Core Proposition', 'CP'],
  ['Deep Needs', 'NEED'],
  ['Principles', 'PRI'],
  ['Constraints', 'CON'],
  ['Key Tensions', 'TEN'],
  ['Assumptions', 'ASM'],
  ['Unknowns', 'UNK'],
  ['Scope Boundaries', 'OOS'],
  ['Effective Requirements', 'REQ'],
]);
const assumptionStatuses = new Set(['unverified', 'supported', 'disproved']);
const unknownStatuses = new Set(['open', 'research-required', 'prototype-required', 'deferred']);

function usage() {
  return 'Usage: validate-elicit.mjs [ELICIT.md] [--format text|json]';
}

function parseArgs(argv) {
  let file = 'ELICIT.md';
  let format = 'text';
  let positional = 0;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help') return { help: true, file, format };
    if (argument === '--format') {
      format = argv[++index];
      if (!['text', 'json'].includes(format)) throw new Error('--format must be text or json');
      continue;
    }
    if (argument.startsWith('--')) throw new Error(`unknown option: ${argument}`);
    if (positional++) throw new Error(`unexpected argument: ${argument}`);
    file = argument;
  }
  return { file: path.resolve(file), format };
}

function unquote(value) {
  if (value.startsWith('"') && value.endsWith('"')) {
    try { return JSON.parse(value); } catch { return value.slice(1, -1); }
  }
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  return value;
}

function frontmatter(content, errors) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) {
    errors.push({ code: 'missing-frontmatter', message: 'YAML frontmatter is required.' });
    return { fields: {}, body: content };
  }
  const fields = {};
  for (const [offset, line] of match[1].split(/\r?\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const field = line.match(/^([A-Za-z][A-Za-z0-9]*):\s*(.*?)\s*$/);
    if (!field) {
      errors.push({ code: 'invalid-frontmatter-line', line: offset + 2, message: `Unsupported frontmatter line: ${line}` });
      continue;
    }
    if (Object.hasOwn(fields, field[1])) errors.push({ code: 'duplicate-frontmatter-field', field: field[1], message: `Duplicate field: ${field[1]}` });
    fields[field[1]] = unquote(field[2]);
  }
  return { fields, body: content.slice(match[0].length) };
}

function collectSections(body, errors) {
  const headings = [...body.matchAll(/^## (.+?)\s*$/gm)].map(match => ({ name: match[1], index: match.index, end: match.index + match[0].length }));
  const names = headings.map(item => item.name);
  for (const name of requiredSections) {
    const count = names.filter(value => value === name).length;
    if (count === 0) errors.push({ code: 'missing-section', section: name, message: `Required section is missing: ${name}` });
    if (count > 1) errors.push({ code: 'duplicate-section', section: name, message: `Required section appears more than once: ${name}` });
  }
  const recognized = names.filter(name => requiredSections.includes(name));
  if (recognized.length === requiredSections.length && recognized.some((name, index) => name !== requiredSections[index])) {
    errors.push({ code: 'section-order', message: 'Required sections are not in canonical order.' });
  }
  for (const heading of headings) {
    if (!requiredSections.includes(heading.name)) errors.push({ code: 'unknown-section', section: heading.name, message: `Unknown level-two section: ${heading.name}` });
    const next = headings.find(item => item.index > heading.index);
    const sectionBody = body.slice(heading.end, next?.index ?? body.length).trim();
    if (!sectionBody) errors.push({ code: 'empty-section', section: heading.name, message: `Section is empty: ${heading.name}` });
    for (const levelThree of sectionBody.matchAll(/^### (.+?)\s*$/gm)) {
      const typed = levelThree[1].match(/^([A-Z]+)-(\d{3})(?:\s*·\s*([^\n]+))?$/);
      if (!typed) {
        errors.push({ code: 'untyped-level-three-heading', section: heading.name, message: `Level-three heading is not a typed ID: ${levelThree[1]}` });
        continue;
      }
      const expected = sectionPrefixes.get(heading.name);
      if (!expected || typed[1] !== expected) {
        errors.push({ code: 'id-section-mismatch', section: heading.name, id: `${typed[1]}-${typed[2]}`, message: `Typed ID does not belong in ${heading.name}: ${typed[1]}-${typed[2]}` });
      }
    }
  }
  return headings;
}

function collectIds(body, errors) {
  const ids = new Map();
  for (const match of body.matchAll(/^### ([A-Z]+)-(\d{3})(?:\s*·\s*([^\n]+))?\s*$/gm)) {
    const prefix = match[1];
    const id = `${prefix}-${match[2]}`;
    const status = match[3]?.trim();
    if (!prefixes.has(prefix)) errors.push({ code: 'unknown-id-prefix', id, message: `Unknown typed ID prefix: ${prefix}` });
    if (ids.has(id)) errors.push({ code: 'duplicate-id', id, message: `Typed ID is duplicated: ${id}` });
    ids.set(id, { prefix, status });
    if (prefix === 'ASM' && !assumptionStatuses.has(status)) errors.push({ code: 'invalid-assumption-status', id, message: `Invalid or missing assumption status: ${id}` });
    if (prefix === 'UNK' && !unknownStatuses.has(status)) errors.push({ code: 'invalid-unknown-status', id, message: `Invalid or missing unknown status: ${id}` });
  }
  for (const prefix of ['CP', 'NEED', 'REQ']) {
    if (![...ids.values()].some(value => value.prefix === prefix)) errors.push({ code: 'missing-required-id', prefix, message: `At least one ${prefix}-### entry is required.` });
  }
  return ids;
}

async function validate(file) {
  const errors = [];
  const warnings = [];
  let content;
  try {
    content = await readFile(file, 'utf8');
  } catch (error) {
    return { errors: [{ code: 'file-read', message: `Unable to read ${file}: ${error.message}` }], warnings };
  }

  const { fields, body } = frontmatter(content, errors);
  for (const field of requiredFields) if (!fields[field]?.trim()) errors.push({ code: 'missing-field', field, message: `Required frontmatter field is missing: ${field}` });
  if (fields.schema && fields.schema !== 'engifoundry.elicit/v1') errors.push({ code: 'invalid-schema', message: 'schema must be engifoundry.elicit/v1' });
  if (fields.kind && fields.kind !== 'elicit') errors.push({ code: 'invalid-kind', message: 'kind must be elicit' });
  if (fields.status && fields.status !== 'completed') errors.push({ code: 'invalid-status', message: 'status must be completed' });
  if (fields.subjectId && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.subjectId)) errors.push({ code: 'invalid-subject-id', message: 'subjectId must be lower-case hyphen-case' });
  if (fields.finalizedAt && Number.isNaN(Date.parse(fields.finalizedAt))) errors.push({ code: 'invalid-finalized-at', message: 'finalizedAt must be an ISO-8601 timestamp' });
  if (fields.readiness && !allowedReadiness.has(fields.readiness)) errors.push({ code: 'invalid-readiness', message: `Invalid readiness: ${fields.readiness}` });
  if (fields.recommendedNext && !allowedNext.has(fields.recommendedNext)) errors.push({ code: 'invalid-recommended-next', message: `Invalid recommendedNext: ${fields.recommendedNext}` });

  collectSections(body, errors);
  const ids = collectIds(body, errors);
  if (fields.corePropositionId && (!ids.has(fields.corePropositionId) || ids.get(fields.corePropositionId).prefix !== 'CP')) {
    errors.push({ code: 'invalid-core-proposition-ref', message: `corePropositionId does not resolve to a CP entry: ${fields.corePropositionId}` });
  }

  if (/\{\{[^}]+\}\}|ELICIT_TEMPLATE:|\bTODO\b|\bTBD\b/.test(content)) errors.push({ code: 'placeholder', message: 'Template instructions or unresolved placeholders remain.' });
  if (/^(?:[-*]\s*)?(?:user|用户|agent|共同|joint|emergent|涌现)\s*[:：]/gmi.test(body)) {
    errors.push({ code: 'process-attribution', message: 'Final ELICIT.md must not contain process attribution labels.' });
  }

  if (fields.sourceNotes) {
    const relative = fields.sourceNotes;
    const directory = path.dirname(file);
    const resolved = path.resolve(directory, relative);
    if (path.isAbsolute(relative) || resolved !== path.join(directory, relative) || !resolved.startsWith(`${directory}${path.sep}`)) {
      errors.push({ code: 'unsafe-source-notes', message: 'sourceNotes must be a safe relative path inside the project root.' });
    } else {
      try {
        const notes = await readFile(resolved, 'utf8');
        if (!/^---\r?\nschema:\s*engifoundry\.elicit-notes\/v1\s*$/m.test(notes)) {
          errors.push({ code: 'invalid-source-notes', message: 'sourceNotes is not an engifoundry.elicit-notes/v1 document.' });
        }
      } catch (error) {
        errors.push({ code: 'missing-source-notes', message: `Unable to read sourceNotes: ${error.message}` });
      }
    }
  }

  return { errors, warnings };
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error.message}\n${usage()}\n`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    process.stdout.write(`${usage()}\n`);
    return;
  }
  const { errors, warnings } = await validate(options.file);
  const result = { schemaVersion: 1, valid: errors.length === 0, file: options.file, errors, warnings };
  if (options.format === 'json') process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else if (result.valid) process.stdout.write(`VALID ${options.file}\n`);
  else {
    process.stderr.write(`INVALID ${options.file}\n`);
    for (const error of errors) process.stderr.write(`- [${error.code}] ${error.message}\n`);
  }
  if (!result.valid) process.exitCode = 1;
}

await main();
