import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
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

test('creates a durable notebook with verbatim multiline input', async t => {
  const directory = await sandbox(t);
  const input = '我要做一个话题讨论社区。\n旅游攻略必须是核心板块。';
  const result = run('--project', directory, '--title', '旅游社区', '--input', input, '--format', 'json');
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.match(output.subjectId, /^elicit-[a-f0-9]{8}$/);
  const notes = await readFile(path.join(directory, 'ELICIT.notes.md'), 'utf8');
  assert.match(notes, /schema: engifoundry\.elicit-notes\/v1/);
  assert.match(notes, /> 我要做一个话题讨论社区。\n> 旅游攻略必须是核心板块。/);
  assert.match(notes, /firstSpeaker: undecided/);
  assert.doesNotMatch(notes, /\{\{/);
});

test('refuses to overwrite an existing notebook', async t => {
  const directory = await sandbox(t);
  assert.equal(run('--project', directory, '--title', 'One', '--input', 'A proposition with a constraint.').status, 0);
  const before = await readFile(path.join(directory, 'ELICIT.notes.md'), 'utf8');
  const second = run('--project', directory, '--title', 'Two', '--input', 'Another proposition.');
  assert.equal(second.status, 1);
  assert.match(second.stderr, /Refusing to overwrite/);
  assert.equal(await readFile(path.join(directory, 'ELICIT.notes.md'), 'utf8'), before);
});

test('rejects an invalid explicit subject identifier', async t => {
  const directory = await sandbox(t);
  const result = run('--project', directory, '--title', 'Topic', '--subject-id', 'Not Valid', '--input', 'A proposition.');
  assert.equal(result.status, 2);
  assert.match(result.stderr, /lower-case hyphen-case/);
});
