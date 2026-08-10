import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const skillPath = new URL('../skills/engi-elicit/SKILL.md', import.meta.url);
const interactionPath = new URL('../skills/engi-elicit/references/interaction-contract.md', import.meta.url);
const documentPath = new URL('../skills/engi-elicit/references/document-contract.md', import.meta.url);
const openaiPath = new URL('../skills/engi-elicit/agents/openai.yaml', import.meta.url);

test('explicit and inferred entry have different consent gates', async () => {
  const skill = await readFile(skillPath, 'utf8');
  assert.match(skill, /Enter immediately for an explicit/);
  assert.match(skill, /Do not reconfirm entry/);
  assert.match(skill, /ask once whether to enter/);
  assert.match(skill, /one-shot request such as “你怎么看？”/);
});

test('mode is cognitively proactive but forbids target execution', async () => {
  const [skill, interaction] = await Promise.all([
    readFile(skillPath, 'utf8'),
    readFile(interactionPath, 'utf8'),
  ]);
  assert.match(skill, /Do not wait for “你怎么看？”/);
  assert.match(skill, /Never implement the target/);
  assert.match(interaction, /Cognitive moves/);
  assert.match(interaction, /writes are limited to project-root `ELICIT\.notes\.md` and final `ELICIT\.md`/);
});

test('clear ending intent finalizes without a redundant confirmation', async () => {
  const skill = await readFile(skillPath, 'utf8');
  assert.match(skill, /Do not ask for confirmation again/);
  assert.match(skill, /exit the mode automatically/);
  assert.match(skill, /随时可以开始执行/);
});

test('document contract separates process attribution from epistemic status', async () => {
  const contract = await readFile(documentPath, 'utf8');
  assert.match(contract, /removes conversational attribution/);
  assert.match(contract, /Assumption headings end in/);
  assert.match(contract, /Unknown headings end in/);
  assert.match(contract, /Run `<skill-root>\/scripts\/validate-elicit\.mjs` until it succeeds/);
});

test('skill metadata permits implicit invocation for sustained discussion intent', async () => {
  const metadata = await readFile(openaiPath, 'utf8');
  assert.match(metadata, /allow_implicit_invocation: true/);
  assert.match(metadata, /\$engi-elicit/);
});
