import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const script = path.resolve('skills/engi-elicit/scripts/init-elicit.mjs');

async function sandbox(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'engi-elicit-init-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function run(...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

function notesPath(directory, subjectId) {
  return path.join(directory, 'ELICIT', subjectId, 'ELICIT.notes.md');
}

test('creates a durable notebook with verbatim multiline input', async t => {
  const directory = await sandbox(t);
  const input = '我要做一个话题讨论社区。\n旅游攻略必须是核心板块。';
  const result = run('--project', directory, '--title', '旅游社区', '--input', input, '--format', 'json');
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.match(output.subjectId, /^elicit-[a-f0-9]{8}$/);
  const notes = await readFile(notesPath(directory, output.subjectId), 'utf8');
  assert.match(notes, /schema: engifoundry\.elicit-notes\/v1/);
  assert.match(notes, /> 我要做一个话题讨论社区。\n> 旅游攻略必须是核心板块。/);
  assert.match(notes, /firstSpeaker: undecided/);
  assert.doesNotMatch(notes, /\{\{/);
  const index = JSON.parse(await readFile(path.join(directory, 'ELICIT', 'index.json'), 'utf8'));
  assert.equal(index.schema, 'engifoundry.elicit-index/v2');
  assert.deepEqual(index.subjects.map(subject => ({
    subjectId: subject.subjectId,
    status: subject.status,
    initialTransition: [subject.statusAudit[0].from, subject.statusAudit[0].to],
  })), [{ subjectId: output.subjectId, status: 'eliciting', initialTransition: [null, 'eliciting'] }]);
});

test('refuses to overwrite an existing subject notebook', async t => {
  const directory = await sandbox(t);
  assert.equal(run('--project', directory, '--title', 'One', '--subject-id', 'one', '--input', 'A proposition with a constraint.').status, 0);
  const before = await readFile(notesPath(directory, 'one'), 'utf8');
  const second = run('--project', directory, '--title', 'One again', '--subject-id', 'one', '--input', 'Another proposition.');
  assert.equal(second.status, 1);
  assert.match(second.stderr, /Refusing to overwrite/);
  assert.equal(await readFile(notesPath(directory, 'one'), 'utf8'), before);
});

test('migrates a legacy root subject while initializing a coexisting subject', async t => {
  const directory = await sandbox(t);
  const oldNotes = '---\nsubjectId: one\n---\n# Prior notes\n';
  const oldFinal = '---\nsubjectId: one\nsourceNotes: ELICIT.notes.md\n---\n# Prior result\n';
  await writeFile(path.join(directory, 'ELICIT.notes.md'), oldNotes);
  await writeFile(path.join(directory, 'ELICIT.md'), oldFinal);

  const second = run('--project', directory, '--title', 'Two', '--subject-id', 'two', '--input', 'Second proposition.', '--migrate-legacy', '--format', 'json');
  assert.equal(second.status, 0, second.stderr);
  const output = JSON.parse(second.stdout);
  assert.equal(output.subjectId, 'two');
  assert.match(output.migratedLegacy, /ELICIT[/\\]one$/);

  const subjects = (await readdir(path.join(directory, 'ELICIT'))).sort();
  assert.deepEqual(subjects, ['index.json', 'one', 'two']);
  assert.equal(await readFile(path.join(directory, 'ELICIT', 'one', 'ELICIT.notes.md'), 'utf8'), oldNotes);
  assert.equal(await readFile(path.join(directory, 'ELICIT', 'one', 'ELICIT.md'), 'utf8'), oldFinal);
  assert.match(await readFile(notesPath(directory, 'two'), 'utf8'), /subjectId: two/);
  const index = JSON.parse(await readFile(path.join(directory, 'ELICIT', 'index.json'), 'utf8'));
  assert.deepEqual(index.subjects.map(subject => [subject.subjectId, subject.status]), [
    ['one', 'elicited'],
    ['two', 'eliciting'],
  ]);
});

test('new subjects coexist without altering legacy artifacts unless migration is requested', async t => {
  const directory = await sandbox(t);
  await writeFile(path.join(directory, 'ELICIT.md'), 'prior final\n');
  const result = run('--project', directory, '--title', 'New', '--input', 'New proposition.');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(path.join(directory, 'ELICIT.md'), 'utf8'), 'prior final\n');
});

test('rejects an invalid explicit subject identifier', async t => {
  const directory = await sandbox(t);
  const result = run('--project', directory, '--title', 'Topic', '--subject-id', 'Not Valid', '--input', 'A proposition.');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /lower-case hyphen-case/);
});
