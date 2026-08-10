# Document contract

## Artifact roles

- `ELICIT.notes.md` is the project-root, durable working notebook. It preserves the verbatim original input, attribution, evolving interpretations, corrections, research, and recovery state.
- `ELICIT.md` is the project-root, validated final synthesis. It removes conversational attribution and round chronology, groups effective information by meaning, and serves as the downstream engineering basis.

Never delete notes when finalizing. Never treat notes alone as successful completion.

## Notes contract

Initialize notes from `<skill-root>/assets/ELICIT.notes.template.md` through `<skill-root>/scripts/init-elicit.mjs`. Keep its YAML frontmatter and original-input block stable. Update current-state sections in place and append proposition evolution and round notes. When correcting a prior conclusion, mark it superseded and append the replacement rather than rewriting history.

Use these process-source labels where useful: `user`, `agent`, `joint`, `emergent`, and `external-evidence`. A lack of objection is not `joint` confirmation.

At finalization, append a closure record containing the final artifact, successful validator result, and time. Do not erase prior process attribution.

## Final machine contract

`ELICIT.md` begins with simple YAML frontmatter containing only scalar values:

| Field | Required value or rule |
| --- | --- |
| `schema` | `engifoundry.elicit/v1` |
| `kind` | `elicit` |
| `status` | `completed` |
| `title` | Non-empty project subject |
| `subjectId` | Lower-case hyphen identifier |
| `sourceNotes` | Safe relative path; normally `ELICIT.notes.md` |
| `finalizedAt` | Valid ISO-8601 timestamp |
| `corePropositionId` | Existing `CP-###` identifier in the body |
| `readiness` | `ready`, `conditional`, or `research-required` |
| `recommendedNext` | `research`, `prototype`, `product-design`, `visual-design`, `planning`, or `implementation` |

Keep detailed meaning in the Markdown body rather than duplicating it in frontmatter.

## Canonical final sections

Use every heading below once and in this order:

1. `Original Proposition`
2. `Core Proposition`
3. `Deep Needs`
4. `Project Shape`
5. `Principles`
6. `Constraints`
7. `Key Tensions`
8. `Assumptions`
9. `Unknowns`
10. `Scope Boundaries`
11. `Effective Requirements`
12. `Recommended Transition`

Human content may use any language. Preserve the canonical English level-two headings for deterministic consumers.

## Typed identifiers

Use unique identifiers in level-three headings:

| Prefix | Meaning |
| --- | --- |
| `CP-###` | Current core proposition |
| `NEED-###` | Deep need |
| `PRI-###` | Principle |
| `CON-###` | Constraint |
| `TEN-###` | Tension |
| `ASM-###` | Assumption |
| `UNK-###` | Unknown |
| `OOS-###` | Out-of-scope boundary |
| `REQ-###` | Effective requirement |

Require at least one `CP`, `NEED`, and `REQ`. Sections without typed entries must still state the meaningful absence rather than remain empty.

Assumption headings end in `· unverified`, `· supported`, or `· disproved`. Unknown headings end in `· open`, `· research-required`, `· prototype-required`, or `· deferred`. Preserve these statuses during final synthesis even though speaker attribution is removed.

## Finalization quality

- Preserve the original proposition verbatim.
- Express the current proposition and project shape without pretending they were present at the start.
- Retain material tensions, assumptions, unknowns, and boundaries.
- Convert process attribution into effective semantic content; omit speaker names, round IDs, and conversational chronology.
- Do not turn Agent suggestions, silence, or unresolved matters into confirmed requirements.
- Do not leave template instructions, placeholders, `TODO`, or `TBD`.
- Recommend the next form of work without starting it.

Run `<skill-root>/scripts/validate-elicit.mjs` until it succeeds. Structural validation cannot prove that the discussion was equal or insightful; the Agent remains responsible for semantic fidelity.
