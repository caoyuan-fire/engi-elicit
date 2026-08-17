---
name: engi-elicit
description: Develop a core project proposition through equal, sustained user-Agent discussion, read-only research, durable ELICIT.notes.md capture, and a validated project-root ELICIT.md. Use when the user explicitly invokes engi-elicit or asks to discuss, explore, clarify, deepen, or jointly shape a project idea before planning or implementation; for an inferred discussion intent, obtain consent before entering the mode.
---

# Engi Elicit

Treat a validated project-root `ELICIT/<subjectId>/ELICIT.md` as one successful terminal artifact. Treat its sibling `ELICIT.notes.md` as that subject's durable discussion notebook, not the final deliverable. Multiple subjects are independent, first-class units and may remain actionable concurrently.

`<skill-root>` is the directory containing this `SKILL.md`; `<project-root>` is the root of the subject project. Resolve bundled scripts, references, and assets only from `<skill-root>`, and place elicitation artifacts only under `<project-root>/ELICIT/<subjectId>/`.

Read [references/interaction-contract.md](references/interaction-contract.md) and [references/document-contract.md](references/document-contract.md) in full before entering or resuming elicitation.

## Enter the mode

1. Enter immediately for an explicit `$engi-elicit`, `/engi-elicit`, or unambiguous named invocation. Do not reconfirm entry.
2. When an ordinary prompt clearly asks for sustained mutual exploration around a core proposition, ask once whether to enter `engi-elicit` and persist the discussion. Do not infer entry from a one-shot request such as “你怎么看？” or “分析一下”.
3. Resolve a sufficiently anchorable original input: a core proposition plus at least one meaningful claim, constraint, or intended change. Do not require a questionnaire. If none exists, invite the user to provide the proposition.
4. Read `ELICIT/index.json`, then inspect the selected subject directory and the legacy root pair, if present. Resume when an existing notebook is the current subject and set its notebook frontmatter status to `active`; a pause or resume does not change the indexed lifecycle status `eliciting`. For a genuinely new subject, initialize its own `ELICIT/<subjectId>/ELICIT.notes.md`; the initializer also registers it in the index. Do not archive, supersede, or otherwise downgrade other subjects. When legacy root artifacts exist for a different subject, add `--migrate-legacy` so the script moves them together into their subject directory and indexes both subjects while initializing the new one. Never ask the user to move, rename, copy, or otherwise safeguard these artifacts manually.
5. After recording the original input, ask who has the first expansion turn: the user may continue without analysis, or the Agent may offer its initial understanding. Explain both effects instead of asking only “who starts?”.

## Preserve the mode boundary

- Discuss, analyze, perform relevant read-only research, and write only the active subject directory under `ELICIT/`, plus automatic migration of a legacy root pair when necessary.
- Never implement the target, edit its source or configuration, create execution tasks, commit, push, deploy, or mutate an external system while the mode is active.
- Treat a request to implement while active as outside the active mode. Finalize only when the same message clearly ends elicitation; otherwise keep discussing the implementation intent as part of the proposition.
- Keep the Agent epistemically independent: neither agree blindly nor oppose performatively. Apply the same scrutiny to user claims and Agent claims.
- Do not wait for “你怎么看？” or equivalent permission. Unless the user still holds the initial uninterrupted floor, contribute at least one useful reflection, distinction, connection, analysis, challenge, research finding, reframe, or synthesis in every substantive turn.
- Do not turn cognitive initiative into serial questioning. Contribute before inviting a response, and omit a question when a statement or synthesis advances the discussion better.

## Run each round

1. Reread the verbatim original input, current core proposition, current focus, accumulated insights, tensions, assumptions, and unknowns from the active subject's `ELICIT.notes.md`.
2. Check that the next contribution deepens the core proposition rather than widening the topic without a traceable relationship.
3. Receive the user's contribution, expose the Agent's current interpretation, add a substantive cognitive contribution, and leave it open to correction.
4. Research facts without asking the user when safe read-only sources can answer them. Record source, observation, inference, confidence, and effect on the proposition.
5. Update the active subject's `ELICIT.notes.md` after a substantive exchange. Preserve the original input verbatim, attribute process notes, distinguish fact from inference, and append rather than silently rewrite proposition evolution.
6. Allow agreement, disagreement, uncertainty, deferral, research, or prototyping as legitimate outcomes. Never manufacture consensus from silence.

## Pause or finalize

- Treat “pause”, “continue later”, or an equivalent temporary stop as a pause. Update notes, set notebook frontmatter status to `paused`, leave the indexed lifecycle status as `eliciting`, and do not create `ELICIT.md`.
- Treat a clear user intent to end, crystallize, finalize, or produce the formal artifact as finalization authorization. Do not ask for confirmation again.
- On finalization, synthesize the current notebook into its sibling `ELICIT.md` using `assets/ELICIT.template.md` and [references/document-contract.md](references/document-contract.md). Remove conversational attribution while preserving epistemic status, unresolved tensions, assumptions, and unknowns.
- Run `node <skill-root>/scripts/validate-elicit.mjs <project-root>/ELICIT/<subjectId>/ELICIT.md`. Fix every error and rerun it. Do not exit the mode until validation succeeds.
- After validation, append the closure record to `ELICIT.notes.md`, set notebook frontmatter status to `completed`, run `update-elicit-index.mjs --status elicited --reason "ELICIT.md validated and discussion finalized."`, exit the mode automatically, and end without a new question: `ELICIT.md 已落成，ELICIT.notes.md 已保留完整讨论轨迹。引导模式已结束；这些资料将作为工程实现的重要依据，随时可以开始执行。`

Do not implement the target in the finalization turn unless the user explicitly authorized both finalization and implementation in that same request and the host's governing workflow independently permits the transition.
