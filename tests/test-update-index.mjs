import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const initScript = path.resolve('skills/engi-elicit/scripts/init-elicit.mjs');
const updateScript = path.resolve('skills/engi-elicit/scripts/update-elicit-index.mjs');

async function sandbox(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'engi-elicit-index-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const initialized = spawnSync(process.execPath, [
    initScript,
    '--project', directory,
    '--title', 'One',
    '--subject-id', 'one',
    '--input', 'A proposition with a constraint.',
  ], { encoding: 'utf8' });
  assert.equal(initialized.status, 0, initialized.stderr);
  return directory;
}

function update(project, ...args) {
  return spawnSync(process.execPath, [updateScript, '--project', project, '--subject-id', 'one', ...args], { encoding: 'utf8' });
}

test('appends an audited lifecycle transition', async t => {
  const directory = await sandbox(t);
  const result = update(directory, '--status', 'elicited', '--reason', 'Validated final artifact.');
  assert.equal(result.status, 0, result.stderr);
  const index = JSON.parse(await readFile(path.join(directory, 'ELICIT', 'index.json'), 'utf8'));
  assert.equal(index.subjects[0].status, 'elicited');
  assert.deepEqual(index.subjects[0].statusAudit.map(entry => [entry.from, entry.to, entry.reason]), [
    [null, 'eliciting', 'Initialized a new elicitation subject.'],
    ['eliciting', 'elicited', 'Validated final artifact.'],
  ]);
  assert.ok(Date.parse(index.subjects[0].updatedAt));
});

test('rejects invalid or unaudited status transitions without changing the index', async t => {
  const directory = await sandbox(t);
  const file = path.join(directory, 'ELICIT', 'index.json');
  const before = await readFile(file, 'utf8');
  const result = update(directory, '--status', 'archived', '--reason', 'Invalid state.');
  assert.equal(result.status, 2);
  assert.equal(await readFile(file, 'utf8'), before);
  const unaudited = update(directory, '--status', 'obsolete');
  assert.equal(unaudited.status, 2);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('obsolete records discard semantics without deleting artifacts', async t => {
  const directory = await sandbox(t);
  const result = update(directory, '--status', 'obsolete', '--reason', 'User explicitly discarded this proposition.');
  assert.equal(result.status, 0, result.stderr);
  const index = JSON.parse(await readFile(path.join(directory, 'ELICIT', 'index.json'), 'utf8'));
  assert.equal(index.subjects[0].status, 'obsolete');
  assert.match(await readFile(path.join(directory, 'ELICIT', 'one', 'ELICIT.notes.md'), 'utf8'), /subjectId: one/);
});
