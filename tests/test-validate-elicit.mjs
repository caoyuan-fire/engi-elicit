import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const initScript = path.resolve('skills/engi-elicit/scripts/init-elicit.mjs');
const validateScript = path.resolve('skills/engi-elicit/scripts/validate-elicit.mjs');

async function sandbox(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'engi-elicit-validate-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  spawnSync(process.execPath, [initScript, '--project', directory, '--title', 'Travel Community', '--subject-id', 'travel-community', '--input', 'Build a discussion community with travel guides at its core.']);
  return path.join(directory, 'ELICIT', 'travel-community');
}

function validDocument() {
  return `---
schema: engifoundry.elicit/v1
kind: elicit
status: completed
title: "Travel Community"
subjectId: travel-community
sourceNotes: ELICIT.notes.md
finalizedAt: 2026-08-10T12:00:00+08:00
corePropositionId: CP-001
readiness: conditional
recommendedNext: product-design
---

# Travel Community

## Original Proposition

> Build a discussion community with travel guides at its core.

## Core Proposition

### CP-001

Create a community whose discussions become durable travel knowledge.

## Deep Needs

### NEED-001

Preserve useful experience beyond a short-lived discussion feed.

## Project Shape

Discussion and guide maintenance form one content lifecycle.

## Principles

### PRI-001

Keep guides connected to the community that produced them.

## Constraints

### CON-001

Travel guides remain a core product surface.

## Key Tensions

### TEN-001

Immediate conversation and structured knowledge require different rhythms.

## Assumptions

### ASM-001 · unverified

Contributors will help refine discussions into guides.

## Unknowns

### UNK-001 · research-required

The required contributor incentives need research.

## Scope Boundaries

### OOS-001

The implementation architecture is not selected here.

## Effective Requirements

### REQ-001

The product must support turning useful discussion into maintained guides.

## Recommended Transition

Proceed to product design while researching contributor incentives.
`;
}

function run(file, format = 'text') {
  return spawnSync(process.execPath, [validateScript, file, '--format', format], { encoding: 'utf8' });
}

test('accepts a complete machine-readable ELICIT document', async t => {
  const directory = await sandbox(t);
  const file = path.join(directory, 'ELICIT.md');
  await writeFile(file, validDocument());
  const result = run(file, 'json');
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.valid, true);
  assert.deepEqual(output.errors, []);
});

test('reports placeholders, attribution, duplicate IDs, and invalid statuses', async t => {
  const directory = await sandbox(t);
  const file = path.join(directory, 'ELICIT.md');
  const invalid = validDocument()
    .replace('### NEED-001', '### CP-001')
    .replace('### ASM-001 · unverified', '### ASM-001 · decided')
    .replace('Preserve useful experience', 'Agent: {{DEEP_NEED}} Preserve useful experience');
  await writeFile(file, invalid);
  const result = run(file, 'json');
  assert.equal(result.status, 1);
  const codes = JSON.parse(result.stdout).errors.map(error => error.code);
  assert.ok(codes.includes('duplicate-id'));
  assert.ok(codes.includes('missing-required-id'));
  assert.ok(codes.includes('invalid-assumption-status'));
  assert.ok(codes.includes('placeholder'));
  assert.ok(codes.includes('process-attribution'));
});

test('requires the durable source notebook', async t => {
  const directory = await sandbox(t);
  const file = path.join(directory, 'ELICIT.md');
  await writeFile(file, validDocument());
  await rm(path.join(directory, 'ELICIT.notes.md'));
  const result = run(file, 'json');
  assert.equal(result.status, 1);
  assert.ok(JSON.parse(result.stdout).errors.some(error => error.code === 'missing-source-notes'));
});

test('the bundled final template is intentionally invalid until synthesized', async () => {
  const template = path.resolve('skills/engi-elicit/assets/ELICIT.template.md');
  const result = run(template, 'json');
  assert.equal(result.status, 1);
  assert.ok(JSON.parse(result.stdout).errors.some(error => error.code === 'placeholder'));
  assert.match(await readFile(template, 'utf8'), /corePropositionId: CP-001/);
});
