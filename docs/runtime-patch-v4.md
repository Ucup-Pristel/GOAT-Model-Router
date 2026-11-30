# Runtime Patch V4 — Owner review candidate

**Not released.** No merge, publication, tag, Edulib modification, global configuration change or stable installation replacement is authorized or performed.

Candidate: `0.1.0-beta.1-runtime-patch-v4.0`. Repository versions and lockfile remain unchanged.

## Root cause

The original journal `/tmp/goat-trace-qp1MTi/events.jsonl` has SHA-256
`d076f02c84982a332c26f9ab79a75742766e6eee475034047729382d33930804`.
It records Worker attempt 1 (event 5), independent Auditor attempt 1 (event 45),
and `release-blocked` (event 54). Both roles completed; eight role requests
accounted for 393,445 normalized cumulative tokens. No external-tool invocation
was recorded.

V3's `capabilities.ts` defaulted to an empty exact-input, role-specific GOAT
allowlist. `text-runtime.ts` then used that list in three places: context-tool
filtering, deny-all child permission overrides, and the execution interceptor.
Native registration and native authorization were insufficient by construction.
`skill` and `grep` were forbidden even in the optional grant schema. The
Manager separately exposed only `glob`, `read`, and the GOAT dispatch tool.

The original Auditor's **persisted native context** was also inspected using
the read-only session context API. Its verdict contained:

* One `release-blocker`: required official tool/skill execution evidence was
  absent; the Worker had correctly reported its integration limitation.
* Three `scoped-defect` findings: incomplete role-identity reporting,
  insufficient distinction between existing assertions and missing coverage,
  and an incomplete account of one-shot operational commands.

`executePlan` returned immediately on **any** release blocker, before its
analytical repair branch. This was neither an execution timeout nor a spent
retry allowance. Permission absence needed Owner attention; the independent
reporting defects were repairable without expanding authority. V3 also had no
actual Manager model turn between an analytical FAIL and its Worker retry.

## Simplification and authorization

OpenCode remains responsible for registrations, skill loading, permission
evaluation and prompts, tool execution records, native retries, model limits,
compaction, and cancellation.

1. Ordinary child sessions inherit the parent's native permission rules.
   GOAT adds only its internal scoped snapshot broker. Explicit optional legacy
   grants remain compatible, but now also check the parent's native tool
   permission; they cannot override a native parent denial.
2. Workers and Auditors can discover registered native tools without a GOAT MCP
   allowlist. The same native permission/effect-review helper serves Manager
   discovery. Catalogs and transforms are read/replayed dynamically; there are
   no MCP-server, provider, project, or language exceptions in this mechanism.
3. Native skill loading is admitted under native skill permissions. Skill
   instructions cannot widen file scope, authorize writes or enable delegation.
4. Assigned `read`, `glob`, literal `grep`, and shell are confined to approved
   snapshot data. Native permission checks still apply. Ordinary shell accepts
   native command syntax rather than an exact GOAT `cat`/`wc` configuration.
   It executes in the existing offline, credential-free, read-only process
   sandbox, **not** on the original checkout.
5. An unknown tool implementation has no mechanically provable effect
   contract in this SDK. Native permission is checked first. GOAT then uses
   OpenCode's permission prompt for an **exact-call read-effect review**:
   `goat_effect`, with OriginalIntent, role, file scope and arguments in native
   prompt metadata. Even a broad parent `allow` does not silently approve
   unknown effects. A pending-call-bound permission hook changes only non-deny
   evaluations to `ask`. Each review is unique; it cannot become an accidental
   blanket effect grant. Native denials and Owner rejection remain enforced.
6. Unknown effects are not inferred from names, descriptions, language, server
   identity or MCP hints. The Owner must reject destructive, credential,
   production or unauthorized external effects. A server that cannot be trusted
   to obey the approved read scope needs native/operator confinement, or must
   remain blocked. GOAT does not pretend to sandbox arbitrary remote MCP code.

`toolAvailability.granted` now means GOAT admits requesting that capability,
**not** that OpenCode approved execution. The accompanying `authorization`
field distinguishes `scoped-broker`, `scope-denied` and
`native-permission-required`. Native-denied tools may be absent from the
actual model tool snapshot even when registered in the inventory.

### Actionable approval path

Inspect the native permission request on the **parent Manager session**.
Confirm the exact tool arguments, OriginalIntent, role and input scope.
Approve once only when those effects are confined, read-only and trustworthy.
Reject otherwise. Explicit native denial is never converted to an ask or
overridden: the Owner must deliberately change the native policy and start a
new run if the denial was unintended. An unavailable server or skill must be
registered/authenticated through native OpenCode, not added to a GOAT list.

Tool-denial receipts include `authorizationRequirements` and Owner next steps.
The Auditor has a separate `authorization-blocker` finding kind with an
approval/registration requirement; this yields `authorization-required`, not
a speculative Worker retry. Native tool records and Worker tool evidence are
available to the independent Auditor, which can request its own evidence.

### Bounded repair

Scoped analytical defects remain eligible for the existing single rework round,
including when accompanied by a release blocker. Non-repairable blockers alone
stop for the Owner. Ordinary rework includes an actual tool-free, metered
Manager generation on the original parent, followed by a fresh bounded Worker
attempt and independent Auditor. Guidance does not grant authority. Reproduced
code-check requirements, dependency closure and tier escalation remain intact.
An unresolved blocker at the second audit still fails closed.

Native schema normalization is authoritative for external tool inputs:
GOAT no longer rejects a successful native shell record merely because its
schema discarded an unsupported model-supplied `description` field. Snapshot
write/result reconciliation remains strict.

## Repository-wide restriction audit

| Area | Disposition |
|---|---|
| `opencode/src/capabilities.ts` | Default exact MCP allowlist no longer mandatory. Optional legacy operator grants preserved, not generated by a model. Shared native permission and unknown-effect approval path added. |
| `opencode/src/text-runtime.ts` | Removed ordinary external-tool context suppression and replacement deny-all native rules. Native schema normalization no longer duplicated for external inputs. Kept task/model/session/config binding, scoped broker, evidence capture, cancellation drain/quarantine and request-boundary metering. |
| `opencode/src/workspace.ts` | Manager can request native skills/MCP with the shared effect boundary. Kept immutable intent, objective/dependency validation, per-path admission, snapshot conflict detection, explicit staged-write/apply approvals and protected checks. Manager shell/grep require submitting an assigned snapshot rather than running against the live workspace. |
| `opencode/src/index.ts` | OFF/config/mode cancellation awaits tool-exposure restoration. Exactly the existing five commands remain. |
| Native child/tool configuration | No second plugin registration or recursive GOAT execution. Delegation, Code Mode's unrestricted interpreter, direct mutations, schedules and moving/deleting workspaces remain outside the role scope. While GOAT is active, admitted tools are exposed directly; native tool options are restored on OFF or cancellation/config change. Registry reload replays transforms, not plugin setup. |
| `opencode/src/verification.ts` | Removed the `cat`/`wc`-only restriction for ordinary snapshot shell. Retained environment clearing, read-only mounts, network/user namespace isolation, cgroup/process/output containment and fail-closed sandbox startup. |
| Verification profiles / `project.ts` / Python helpers | Protected verifier identity, offline exact test argv and deterministic applicability checks remain. These checks prove a staged change before checkout application; general native shell success is not equivalent proof. Existing Python/Node/TS/Rust/document/config profile limits are not expanded by this patch. |
| `coding.ts`, `apply-file.py`, `snapshot.ts` | Kept private staging, scoped writes, no-follow file admission, growth/memory checks, secret/binary/link/traversal rejection, protected tests, conflict checks and partial-write reporting. These are task-integrity controls, not replacement native MCP authorization. |
| `core/src/runtime.ts`, scheduling and Manager contracts | Kept explicit owner policies, immutable intent, role independence and bounded rework/concurrency. No default request, token or total-duration quota reintroduced. Advisory runtime-policy APIs do not become native permission grants. |
| `conversation.ts`, `rpc.ts`, diagnostics, signed Standard/Resink launchers | Preserved private signed profiles, source/role binding and non-authorizing RPCs. Ordinary workspace Resink remains unsupported as before; signed Resink stays covered. Raw errors/credentials are not added to receipts. |
| Tests, package scripts/configuration | Isolated host/runtime/installed-package checks only. Candidate packaging does not run the root preaudit installer or overwrite `dist/node_modules`. No stable package metadata or native user configuration changes. |

## Verification

Environment: Node **22.23.5**, installed OpenCode **2.4.2**, plugin SDK
**2.3.2**, Linux.

* Type check and `git diff --check`: passed.
* Complete regression suite: **220 tests, 218 passed, 0 failed, 2 skipped**.
  The skips are the intentional historical baseline reproduction and the
  opt-in real-Edulib-checkout regression. Edulib was not opened for execution
  or modified.
* Fresh offline installation of the V4 tarballs: **6/6 V4 integration tests
  passed, no skips**.
* The installed rust-anything test made **two actual native MCP calls** without
  GOAT grants: one Worker and one independently invoked Auditor call, each
  receiving a real native effect-approval prompt. The server was registered
  under an arbitrary native name, `runtime_analysis`.
* A separate native runtime API registration added an MCP server **during an
  existing Worker turn**, and that same Worker discovered and invoked it
  without changing GOAT configuration or re-registering the plugin. This
  registration test uses a protocol fixture; the installed-tool test above
  uses the real rust-anything executable.
* Native Worker skill loading and general shell syntax passed even with broad
  parent native permissions. An attempted
  snapshot write was denied by the read-only mount; the original input stayed
  unchanged.
* Native-denied MCP tools remained unavailable to the model; explicit Owner
  effect rejection produced no successful invocation or Worker redispatch.
  An authorization-only Auditor verdict stopped with `authorization-required`.
  A separate legacy-grant regression also proved that an explicit native
  parent denial wins even when the child has an old GOAT exact-call grant.
* Repairable Auditor FAIL produced **Worker → Auditor → Manager → Worker →
  Auditor**, five metered role/rework requests and exactly one rework round.
  The inherited suite also covers signed Standard/Resink, cancellation,
  compaction, native transport/retry controls, accounting beyond old quotas,
  scoped verification, application conflicts and package lifecycle isolation.
* Native plugin inventory contained exactly one GOAT registration. Existing
  recursive-execution controls and five-command checks passed.

Logs:

* `/tmp/opencode/goat-v4-regression.log` — final complete suite.
* `/tmp/opencode/goat-v4-installed.log` — fresh installed V4 native checks.
* `/tmp/opencode/goat-v4-pack.log` — candidate-only packing.

An earlier exploratory run used the shell's default Node 20, which is below
this repository's declared engine requirement and lacks `Promise.withResolvers`.
It is not the final regression result. The complete final run and installed
checks above use Node 22.23.5.

Reproduce with Node 22.19+ and the supported installed OpenCode:

```sh
npm run check
npm run build
node tests/milestone/pack-v4.mjs
GOAT_TEST_CANDIDATE_DIR="$PWD/dist/runtime-patch-v4" \
GOAT_TEST_CANDIDATE_VERSION=0.1.0-beta.1-runtime-patch-v4.0 \
  node --import tsx --test packages/core/test/*.test.ts \
  packages/opencode/test/*.test.ts tests/milestone/*.test.mjs
GOAT_V4_INSTALLED=1 GOAT_TEST_CANDIDATE_DIR="$PWD/dist/runtime-patch-v4" \
GOAT_TEST_CANDIDATE_VERSION=0.1.0-beta.1-runtime-patch-v4.0 \
  node --test tests/milestone/native-v4.test.mjs
git diff --check
```

Do not use `npm run audit:milestone` for this isolated review: its existing
preaudit step installs development packages into the repository's configured
`dist/node_modules` prefix. The direct command above runs the same complete
test set against isolated V4 tarballs without replacing that prefix.

## V4 changed files

Implementation:

* `packages/core/src/execution.ts`
* `packages/opencode/src/{capabilities,index,text-runtime,verification,workspace}.ts`

Checks and packaging:

* `packages/core/test/analysis.test.ts`
* `tests/milestone/{compatibility.test,host-fixture,packaging.test}.mjs`
* New `tests/milestone/{native-v4.test,pack-v4}.mjs`
* This report.

The working tree already contained uncommitted V3 and earlier work at task
start. It has not been reverted. The candidate includes that inherited work;
the changed-file list above identifies V4's own edits rather than claiming the
entire `git diff` as new work.

## Candidate artifacts

`dist/runtime-patch-v4/` contains:

* `goatmr-core-0.1.0-beta.1-runtime-patch-v4.0.tgz`
* `goatmr-opencode-0.1.0-beta.1-runtime-patch-v4.0.tgz`
* `SHA256SUMS`
* `staging/{core,opencode}/` with private review-only manifests.

Verified SHA-256:

```text
5d1814434f047fcde42dda210838b24b52d309bcce4b3955e1b40d73109f4519  goatmr-core-0.1.0-beta.1-runtime-patch-v4.0.tgz
86db9ea610b6a300597f7837b3137470d4a2f135e91688b7a417e6d919909657  goatmr-opencode-0.1.0-beta.1-runtime-patch-v4.0.tgz
```

The pack script changes candidate-only versions and the candidate's internal
dependency; it does not edit repository manifests or install anything.
Use a fresh offline prefix and standalone test host for Owner review, as in
the V3 isolated review instructions, substituting the V4 directory/version.
Never point the stable host at the V4 candidate without a separate Owner
decision.

## Remaining limitations

* Unknown MCP effects require explicit native approval; there is no generic
  remote-effect sandbox or reliable read-effect inference in the installed SDK.
  The installed-MCP test confines its real server with read-only mounts and no
  network. Production servers need their own appropriate confinement/trust.
* Shell confinement is intentionally narrower than unrestricted native host
  shell: assigned files only, no network/credentials/checkout writes, existing
  Linux sandbox resource limits. Manager discovery shell/grep and snapshot
  regex grep are not broadened here (literal snapshot search and Worker shell
  remain available).
* Required provider credentials, native MCP OAuth, skills and server registration
  are not installed or modified on the user's behalf.
* Native provider limits, rate/cost policies, context compaction and availability
  still apply. Removing GOAT allowlists does not promise every registered
  implementation is safe or authorized.
* No new paid-provider/real-Edulib acceptance run is claimed. Tests use actual
  installed OpenCode and rust-anything with deterministic provider responses
  and disposable projects. The Owner must rerun the original task.

**Stop here for Project Owner review.**
