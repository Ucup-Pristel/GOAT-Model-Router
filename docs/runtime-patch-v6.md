# Runtime Patch V6 — Project Owner review

Candidate: `0.1.0-beta.1-runtime-patch-v6.0`. Baseline: the **uncommitted V5 tree** on `dev/general-purpose-runtime` (`HEAD` `01ca995`), not a clean checkout of that commit. [Canonical architecture](architecture.md) applies. The five commands, two modes, scheduler, integration, audit and bounded rework paths are unchanged.

## Incident findings

| Observation | Evidence and cause | V6 behavior |
|---|---|---|
| RUST-001 stopped before dispatch | `/tmp/goat-trace-l4Qwnu/events.jsonl`, SHA-256 `24eb6600a8d6ff1422c06b226c38ca336500deca64579371bb728632f6dc2816`. The only review code was `high-risk-task`, on `task-6` and `task-9`. `scope.ts` promoted the Manager's classification to a review finding; `pipeline.ts` aggregated it, `validate.ts` prohibited ready/high-risk combinations, and `text-runtime.ts` threw `needs_review`. The error record has zero requests, zero turns, both roles `not_started`, and `authorizationRequirements: []`. | A high risk of a wrong conclusion is recorded for routing and independent audit. It no longer requires Owner permission. Scoped native permissions and checks still govern each operation. |
| `Read outside workspace` | A read-only in-memory backup of the host session database linked that trace to session `ses_ddbabe2f6ffeeQlKPOk01cWCYL`. Its failed native `read` input was `{path:"/home/ucup/Projects/EduLib",limit:100}`; the recorded session directory was exactly the same path. `relative(root,path)` was empty. The Manager had requested a directory through a regular-file-only discovery path. **This was neither an escape nor a rejected source file.** | The error identifies the root as a directory and points to `glob`, then a selected file. The installed regression exercises that recovery. File/path restrictions, no-follow descriptor traversal, secret checks and native permissions still apply. No Edulib file was needed for this investigation. |
| L3 “independent audit” assignment | The submitted ninth objective was literally “The Auditor must independently evaluate the result against the original requirements.” The tenth was the report heading. V5's Standard validator checked distinct Owner spans and assignment alignment; a role requirement could pass both checks. The trace shows an L3 **selection**, not a Worker verdict or an Auditor dispatch. | The inventory prompt distinguishes Worker objectives, role policy and report requirements. A recognized Auditor directive in the inventory triggers one tool-free inventory correction **before IDs are bound or tasks routed**. A repeat is blocked. Only `executePlan`'s audit callback, in the configured distinct Auditor child, produces the accepted verdict. An ordinary technical review remains valid Worker work. |
| Suppression surfaced as an OpenAI stream failure | In the **separate** earlier run (`/tmp/goat-trace-8Jial1/events.jsonl`), three role requests started; two responses were HTTP 429. Child records under `ses_ddbb38acbffe1TAa9pPP1LD2q8` include `provider.free-limit` and an interrupted sibling. The host log at `2026-11-28T22:37:39.504Z` nests `Suppressed GOAT child notification` inside the stream error. V5 used the sibling-failure abort signal as the parent's authority and threw from the provider transport hook. This could suppress the Manager's own failure receipt. | The parent follows caller/OFF cancellation; failed Workers still interrupt siblings. Closed parent turns are checked at model resolution, with a transport race guard. Suppression is journaled separately. On an unsuccessful native outcome the adapter inspects the current child's assistant error, records the role/model/session, and classifies quota, rate limit or unreadable stream without copying the provider body. A 429 alone does not prove exhausted quota. |

## Readiness transitions and enforcement

| Starting condition | Owner interaction and next state |
|---|---|
| OFF / decision preview | OFF bypasses planning. `decide` RPC returns advisory artifacts only; neither preview nor the legacy runtime eligibility helper grants execution. |
| No inventory yet; Manager returns `{question}` | **Pending review.** Only the native question tool is offered for the bound turn. It presents the issue, original-request scope, proposed next step (finish planning) and cancellation. A typed answer qualifies the original instruction. The Manager generates the missing inventory, validated against the original text; it does not substitute the answer for OriginalIntent. |
| Validated assignments; Manager identifies a material ambiguity | The affected assignment carries `clarification` with the issue and proposed interpretation. The core records task-specific review findings. The native question shows each affected ID, objective, reads, writes, dependencies and criteria. **Confirm** means exactly that interpretation of that assignment. Cancel, dismissal or a different answer does not dispatch it. |
| Native scope or operation lacks permission | `permission.assert` evaluates the existing native rules. An `ask` produces the native request; allow/once resumes at that assertion; rejection/deny stops the operation. Scope approval binds the instruction, plan, affected files and hashes, roles, interpretations, verification and proposed operations. Unknown external effects still require separate exact-call native review. |
| Existing assignment confirmed | Recheck the bound parent, config, permissions, abort signals and snapshot; revalidate the decision and continue with the **same** task IDs, decisions, prompts and dependencies in `executePlan → runReady`. No second planning pass or rerun of accepted work. A changed snapshot blocks dispatch. Checkout application retains its own verification, approval and conflict checks. |
| Advisory risk only / exact already-approved file action | Ready. Complexity and analytical risk affect model selection and audit. Neither is authority. A warning about a literal file operation can be discharged only against its matching already-approved assignment. |
| Operational conflict, invalid inventory/assignment, no actionable task, or stale scope | Blocked. A question cannot authorize a deployment, destructive operation, protected path, invalid DAG, or broader scope. `status` distinguishes blocked readiness from execution failure; the legacy `needs_review` reason/code remains available to existing consumers for unresolved scope findings. |
| Execution started | The metered Worker/Auditor path reports execution or audit outcomes separately from readiness. Quota, stream failure, invalid verdict, authorization rejection and cancellation have distinct evidence. A genuine audit blocker never approves a checkout change. |

**Coverage of the decision path.** `manager/intent.ts` produces explicit/missing-intent ambiguity; `planner.ts` supplies skipped-item advisories and the no-actionable-task blocker; `scope.ts` scans the original and task objectives and records risk; `pipeline.ts` aligns findings, prompts and routing; `validate.ts` checks readiness, reasons, IDs and intent preservation. `manager/prompt.ts` displays advisory context, not permission. `workspace.ts` binds the native turn, requests permissions, resolves questions, checks snapshots and handles write-back. `text-runtime.ts` handles dispatch review; `core/src/execution.ts` independently requires `ready`, validates schedule/scope and separates Worker and Auditor roles. Signed/local launchers continue to fail closed without an interactive ordinary-workspace binding. Audit findings after Worker execution use the existing audit/rework path.

## Files changed relative to V5

- `packages/core/src/manager/{contracts,pipeline,routing,scope,validate}.ts` — analytical classification, scoped findings, clarification contract and readiness validation.
- `packages/opencode/src/{manager-plan,workspace,project}.ts` — inventory correction, native questions and assertions, Owner-answer provenance, file-only discovery explanation and receipts.
- `packages/opencode/src/{text-runtime,diagnostics}.ts` — resume the bound decision, identify blocked/cancelled/rejected outcomes, distinguish native provider errors and preserve the parent receipt.
- `tests/milestone/{native-v6.test,host-fixture,pack-v4}.mjs` — installed V6 scenarios, synthetic provider failures and isolated V6 packaging.
- `docs/runtime-patch-v6.md` and `dist/runtime-patch-v6/` — report, private archives, manifest and TAP evidence. Earlier dirty files belong to the inherited baseline.

## Installed regression evidence

Linux, Node `22.23.5`, OpenCode `2.4.2`, plugin SDK `2.3.2`. The host fixtures install both private tarballs offline into fresh prefixes. Ordinary workspace tests use native top-level Build sessions, native question forms, permission replies, real child sessions and a loopback deterministic provider. The fixture supplies **model responses**, not permission decisions, question results, scheduler output or audit receipt records.

| Installed scenario | Result |
|---|---|
| Complex security review and dependent summary, already allowed | L3 and L1 Workers plus one independent Auditor. No additional risk approval. |
| Native permission `ask` then scoped confirmation | One planning pass, one assignment submission, original instruction/IDs and prerequisite evidence retained, three children, `analysis_accepted`. |
| Cancel, dismiss, free-text request to expand scope, OFF | Each produced zero children; the form answer granted no new permission. |
| Rejected permission / explicit deny | Both produced `authorization_rejected`, zero children. |
| File changed while the form was open | Confirmation returned `GOAT_STALE_SCOPE`, zero children. |
| Material ambiguity before inventory in Resink | Native free-text answer completed planning; independent Auditor received the original instruction, not a replacement request. |
| Quota / malformed provider stream / malformed Auditor verdict | `GOAT_PROVIDER_QUOTA` / `GOAT_PROVIDER_STREAM` / `GOAT_INVALID_VERDICT`. The native parent completed its failure-report turn in all three cases. |
| Incorrect Auditor inventory and directory read | Corrected before routing; root read directed Manager to `glob`. Exactly one ordinary Worker and one configured Auditor. |

Focused results: [`installed-v6.tap`](../dist/runtime-patch-v6/evidence/installed-v6.tap). Full V1–V6 results: [`final.tap`](../dist/runtime-patch-v6/evidence/final.tap). The historical baseline reproduction and opt-in real Edulib checkout are deliberately excluded. The reproducible synthetic discovery, installed MCP, compaction, mixed-tier parallel execution, bounded rework and denial regressions are included.

## Candidate packages and verification

Directory: [`dist/runtime-patch-v6/`](../dist/runtime-patch-v6/). SHA-256:

```text
2c25784a9593abfd7ed2014162522d548456ac9128413dee85b37f8a0ab24724  goatmr-core-0.1.0-beta.1-runtime-patch-v6.0.tgz
aa32ea53ac23d035870ca50c18a807c95681f7c76a945d3cf6885c4bbecf1b5a  goatmr-opencode-0.1.0-beta.1-runtime-patch-v6.0.tgz
```

From the repository root, with the supported host and existing build dependencies:

```sh
npm run build && npm run check
node tests/milestone/pack-v4.mjs v6
(cd dist/runtime-patch-v6 && sha256sum -c SHA256SUMS)
export GOAT_TEST_CANDIDATE_DIR="$PWD/dist/runtime-patch-v6"
export GOAT_TEST_CANDIDATE_VERSION=0.1.0-beta.1-runtime-patch-v6.0
GOAT_V5_INSTALLED=1 node --import tsx --test --test-concurrency=2 \
  packages/core/test/*.test.ts packages/opencode/test/*.test.ts tests/milestone/*.test.mjs
```

`GOAT_V5_INSTALLED` is the existing **test fixture** switch to install tarballs for ordinary workspaces. It is not a runtime setting. The version-specific pack step does not run the root installation lifecycle.

## Remaining limitations

- These tests establish host behavior with controlled model output. They do not establish the quality of commercial-model planning, restore a provider quota, or constitute a successful live Edulib RUST-001 rerun.
- Free-form assignment extraction and operational-language detection remain fallible. The role directive check catches the observed misassignment; structural enforcement is the independent Auditor session, not the English wording. Unsupported effects and materially different requested scope need a new validated proposal. There is no “approve all findings” path.
- Before an inventory exists, clarification needs a Manager capable of calling the native question tool and an interactive client with access to it. If unavailable, the pending question can be reported, but no Worker runs. After inventory, an alternate interpretation is not an approval of the proposed assignment.
- Review is bound to the live workspace turn. OFF, a changed policy, a stale snapshot, or a restarted host invalidates it. This is not a durable cross-restart checkpoint.
- Error classification uses the native error type, status and available diagnostic text. If the provider/host supplies no useful cause, the receipt reports an unclassified failure rather than inferring quota or incompetence.

Candidate only. No Edulib changes, stable installation replacement, merge, publication or release. Awaiting Project Owner review.
