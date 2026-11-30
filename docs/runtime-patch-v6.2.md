# Runtime Patch V6.2 — Project Owner review

**Private candidate:** `0.1.0-beta.1-runtime-patch-v6.2`, built on the V6.1 working tree. Standard and Resink still use the same native execution, per-task routing, independent Auditor and Manager-mediated bounded rework. No change to the five commands, two modes, trust boundary or request budget.

## Root causes, corrections and changed files

| Incident | Correction |
|---|---|
| Task 2's native session succeeded after `goat_task_file({"action":"read"})` on an empty assignment. The broker threw a generic error, and its record path excluded read-only grants. Reconciliation failed with SHA-256 `49f503a648846341a5a69e194ec146c77681f48dcbcc8702273adb8545837cad`. | `packages/core/src/snapshot.ts` and `packages/opencode/src/project.ts`: type no-effect scope/read-only refusals; only `AssignedFileAbsent` is interpreted as a not-yet-created file. Other I/O and stale state propagate. `packages/opencode/src/text-runtime.ts`: multi-file calls require a non-empty path; intercept an actual bound pathless attempt before native schema rejection. An empty assignment omits snapshot file tools from model context and directs the Worker to authorized evidence instead. The original path-free, single-file private profile is preserved. |
| A refused operation could not be distinguished from a missing record. | `packages/opencode/src/broker.ts`, `text-runtime.ts`: an executor-owned journal per native turn binds the message/call pair, cloned input, status and result digest. Consume once, reject leftovers and duplicates; do not mint records from session history. A denial comes only from an explicit host refusal after admission. File evidence for the Auditor labels it `refused`, not `completed`; the protected write never occurs. |
| One rejected operation aborted every Worker, including independent work. A native effect refusal could appear as `Step interrupted` or as an explicit policy error wrapped by `Tool.Error`. | `packages/opencode/src/capabilities.ts`, `text-runtime.ts`: identify exact-grant mismatch and typed native denial at admission. Bind the denial to session, message, call, tool, input and error status. Reconcile the complete turn, including an interrupted step, before classifying a blocker. A corrected authorized call can recover. `packages/core/src/schedule.ts`, `execution.ts`: the existing ready queue leaves a task-local blocker unsatisfied, drains independent branches, and reports the blocker before audit. A refused write without a required change is not integrated. All other fatal rejections still interrupt siblings. No synthesized reports, permission retries, or partial application. |
| The assignment schema prompted the Manager for generic “ambiguity”, and readiness treated any supplied text as a mandatory question. | `packages/opencode/src/workspace.ts`: assignment `constraints` carry delegated interpretations into the reviewed scope and Worker prompt. A `clarification` requires `decision`, `unresolvedBecause`, and `materialDifference`; malformed input cannot authorize dispatch. Genuine decisions still go through the existing native form and fresh scope checks. Capability limitations are findings; permission assertions still govern operations. This changes the **new tool input**, not previously persisted sessions. |
| OpenCode 2.4.2's already-open TUI can miss the locationless creation event for a real native form. | `workspace.ts` publishes native tool progress identifying pending assignment reviews. `packages/opencode/src/index.ts` exposes the existing `pending_review` state and same-session attachment guidance via `/goat status`. [Standalone upstream report](opencode-2.4.2-session-form.md), [compatibility note](compatibility.md), and [observed terminal/event evidence](../dist/runtime-patch-v6.2/evidence/upstream-form.txt). The binary and the question UI are unchanged. |

## Regression evidence

Linux x86-64, Node 22.23.5, OpenCode 2.4.2, private test hosts and local model fixtures. Workspace tests install the two candidate tarballs offline. The full suite also includes core unit tests, historical private-profile paths and installer lifecycle tests.

Build and TypeScript check passed. **Full run: 245 tests, 243 passed, 0 failed, 2 opt-in skips.** The [focused run](../dist/runtime-patch-v6.2/evidence/focused.tap) passed all 5 broker and installed-runtime cases. Both package checksums verified.

An additional [RUST-001 replay](../dist/runtime-patch-v6.2/evidence/rust-001-replay.txt) reused the eight persisted assignment scopes and moved the five technical interpretations into constraints. It reached `ready` after one inventory, integrated eight Workers and reached the independent Auditor without cancellation. File contents, dependencies and model responses were fixtures. The Auditor returned an authorization blocker for unavailable MCP evidence; the receipt was `blocked`, not a claim of successful discovery.

| Coverage | Evidence |
|---|---|
| Pathless request; out-of-scope read; read-only replace; successful in-scope recovery; empty-file sibling; Auditor-side refusal; no file changes or sibling cancellation; delegated constraints without review | `tests/milestone/native-v6-2.test.mjs`, both Standard and Resink |
| Exact native MCP effect rejection, no execution, independent Worker integrates, dependent never starts, blocked receipt with call identity, no Auditor verdict | `tests/milestone/native-v6-2.test.mjs`, `reject` |
| Writable grants, untouched protected file, no-change writer blocks descendants; signed-profile outside read remains denied and audited | `tests/milestone/plugin.test.mjs`. Historical expectations updated where the *correct denial* used to be tested as an integrity failure. |
| Missing, duplicate, leftover, different key/turn, forged status, input, result or refusal; non-absence errors cannot materialize a new file | `packages/opencode/test/broker.test.ts` |
| Exact native grant correction versus denied input, denied native permission or missing registration | `tests/milestone/compatibility.test.mjs` |
| Genuine Owner question, pending-review status, approval, rejection, stale scope, dismissal, OFF, and preservation of plan identity | `tests/milestone/native-v6.test.mjs` |
| Inherited coverage including structural planning correction, bounded rework, parallel scheduling, native MCP and package installation | [Full TAP run](../dist/runtime-patch-v6.2/evidence/final.tap) |

`tests/milestone/pack-v4.mjs` stages this revision under its own directory. Reproduce from the repository root with Node 22 and OpenCode 2.4.2:

```sh
npm run build && npm run check
node tests/milestone/pack-v4.mjs v6.2
export GOAT_TEST_CANDIDATE_DIR="$PWD/dist/runtime-patch-v6.2"
export GOAT_TEST_CANDIDATE_VERSION=0.1.0-beta.1-runtime-patch-v6.2
(cd "$GOAT_TEST_CANDIDATE_DIR" && sha256sum -c SHA256SUMS)
GOAT_V5_INSTALLED=1 node --import tsx --test --test-concurrency=2 \
  packages/core/test/*.test.ts packages/opencode/test/*.test.ts tests/milestone/*.test.mjs
```

## Artifacts and limits

The [isolated candidate directory](../dist/runtime-patch-v6.2/) contains the two private tarballs and [SHA256SUMS](../dist/runtime-patch-v6.2/SHA256SUMS):

```text
34d79e0e51a70d00a442620e1e2e12daccf8d2b1f97f2acc0481dcc590cb97a7  goatmr-core-0.1.0-beta.1-runtime-patch-v6.2.tgz
01346550e18b8507849d5b4247a51a519741628e001631184b5d18c86c16dc61  goatmr-opencode-0.1.0-beta.1-runtime-patch-v6.2.tgz
```

- Native denial classification is verified against the tested host's typed errors. Unknown errors fail closed. A refusal is not successful access; unverified work cannot be promoted on the basis of the denial.
- The structured clarification contract does not prove that a live Manager will judge all ambiguities correctly. No paid-provider runs or live RUST-001 acceptance were performed.
- The real Edulib fixture and opt-in historical baseline remain excluded. No Edulib changes, stable installation replacement, upstream submission, merge, publication or release.
