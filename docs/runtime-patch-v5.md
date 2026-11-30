# Runtime Patch V5 — Project Owner review

Candidate: **`0.1.0-beta.1-runtime-patch-v5.0`**, based on the uncommitted V4 tree on `dev/general-purpose-runtime` at `01ca995`. The [canonical architecture and execution path](architecture.md) applies to both modes in an ordinary OpenCode Build workspace.

## Discrepancy inventory

| Area reviewed | V4 discrepancy or existing responsibility | V5 disposition |
|---|---|---|
| `opencode/src/workspace.ts` | Standard-only admission; one task by default; one proposed assignment replaced by the entire instruction. The proposed objectives then became the supposed Owner plan. | Both modes bind the actual Owner message and Manager. A separate, tool-free native Manager generation receives the Owner instruction **before discovery or assignment**. `manager-plan.ts` validates the structured response. Standard objectives must be distinct source spans in Owner order. A second Manager turn compares the inventory to the instruction, discovers resources and supplies a matching assignment and analysis per objective. A mismatch cannot dispatch. |
| `core/src/manager/{planner,pipeline,intent,routing,prompt,validate}.ts` | Deterministic parsing was available for Resink; ordinary routing used objective length, conjunctions, change terms and global criteria. Worker prompts could still display the original heuristic classification after a reasoner supplied another one. | Resink uses the configured model's generated objectives, not a numbered-list parser. Generated steps remain distinct from `OriginalIntent.userPlan`. Both modes propagate per-task constraints, deliverables, criteria and Manager assessments. No length thresholds, conjunction scoring, global acceptance routing floor or short-instruction ambiguity rule. A selected tier must have a configured, available model. |
| `workspace.ts`, `core/src/{schedule,snapshot}.ts` | An additional verbatim independence quote was required even for disjoint reads. | The initial plan supplies dependencies; scope discovery can add prerequisites, never remove them. Validate the DAG, one writer per file, read/write ordering and read-only bounds. Ready tasks share the existing scheduler; permission review remains separate from scheduling. |
| `opencode/src/{text-runtime,project,diagnostics}.ts` | A validated schedule could already run as native children, but ordinary plans could not reliably reach it. A dummy budget checked dispatch eligibility with constants. Tool inventory accumulated duplicate rows across attempts. | Both modes use the same `decideTask → executePlan → runReady` path, with actual bound native sessions. Remove the dummy eligibility check; retain intent, model, depth, inventory, config, cancellation and permission bindings. Record decision source and justification alongside the tier, actual model and session. Deduplicate receipt inventory while retaining per-turn evidence. |
| `core/src/execution.ts` | Project Auditor already received combined evidence. Analytical repair retried all tasks; escalation on the second attempt was automatic, including for descendants. | Auditor explicitly checks Owner coverage, criteria, required tools/skills and integration. Native Manager repair generation returns validated task IDs, tiers and guidance for the failed tasks **and their affected descendants only**. A descendant can retain its tier. Successors receive integrated reports and prerequisite evidence; a fresh Auditor checks the complete result. Code defects still require attributable, reproducible failures. A report-only defect in a mixed project does not require a failing code check. |
| `opencode/src/{capabilities,coding,verification}.ts`, Python helpers, core runtime/lifecycle | Native capability admission, snapshot integrity, effect review, protected checks and checkout application were already working. | Retain V4 controls; use scoped read-only grants even for report-only Workers in a mixed project. No new MCP setup, registration or default request/token/time quota. |
| `opencode/src/{conversation,index,rpc,tui}.ts`, signed launchers and test profiles | Signed project harness and model-only probe predate ordinary routing. Status and mode selection described Resink as unavailable. | No private launcher on the ordinary path. Keep the signed/local profiles as regression interfaces; the standalone decision RPC is a non-authorizing offline preview, not workspace execution. Disable the model-only probe in ordinary workspaces. Update descriptions; retain exactly the five existing commands and OFF bypass. |
| Documentation, packaging, CI and tests | Historical success on signed or core-only scenarios did not establish ordinary-workspace architecture. Root preaudit packaging installs into the development prefix. | Use the installed host with a local provider fixture in disposable workspaces. Pack privately in a version-specific directory; install in fresh offline prefixes. No change to release metadata, root installation lifecycle, CI or stable prefix. |

### Baseline attribution

The V4 working tree, rather than `HEAD`, was the baseline. Inherited changes included the architecture, compatibility, orchestration, roadmap and verification docs; core execution, Manager policy, scheduling, runtime, snapshots and associated regressions; the adapter's capability, conversation, project, RPC, diagnostics, verification and workspace changes; and milestone host, packaging and plugin tests. The V3/V4 reports, historical Edulib report, accounting checks, archived instruction, opt-in checkout test, V4 native tests and V4 pack script were already untracked. They were not reverted. The table above identifies the V5 changes to shared files. New V5-specific implementation/test files are `packages/opencode/src/manager-plan.ts`, `packages/opencode/test/plan-fixture.ts` and `tests/milestone/native-v5.test.mjs`.

<details>
<summary>Paths already dirty at handoff (paths grouped by directory)</summary>

| Directory | Modified at handoff | Untracked at handoff |
|---|---|---|
| `docs/` | `architecture.md`, `compatibility.md`, `orchestration.md`, `roadmap.md`, `verification.md` | `edulib-workspace-failure.md`, `runtime-patch-v3.md`, `runtime-patch-v4.md` |
| `packages/core/src/` | `execution.ts`, `manager/{pipeline,routing,scope}.ts`, `runtime.ts`, `schedule.ts`, `snapshot.ts` | — |
| `packages/core/test/` | `{analysis,portability,runtime}.test.ts` | `accounting.test.ts`, `fixtures/edulib-discovery.md` |
| `packages/opencode/src/` | `{capabilities,coding,conversation,diagnostics,index,project,rpc,text-runtime,verification,workspace}.ts` | — |
| `packages/opencode/test/` | `{compatibility,workspace}.test.ts` | `edulib.test.ts` |
| `tests/milestone/` | `{compatibility,packaging,plugin}.test.mjs`, `host-fixture.mjs`, `private-plugin.mjs` | `native-v4.test.mjs`, `pack-v4.mjs` |

</details>

## What the native tests establish

The tested host is **OpenCode 2.4.2 on Linux**, SDK **2.3.2**, Node **22.23.5**. `host-fixture.mjs` starts a disposable instance of the installed executable and an HTTP provider on loopback. Workspace scenarios use normal plugin registration, ordinary Build prompts and native session/permission APIs; no `GOAT_TEXT_PROJECT`, capability secret or signed manifest enables execution. In the installed run the host loads `node_modules/@goatmr/opencode` from a fresh offline install of **both actual V5 tarballs**.

| Scenario | Evidence and boundary |
|---|---|
| Standard | An Owner plan mixes background, three objectives, a read-only constraint and an acceptance criterion. The Manager fixture selects L1 for a long literal with “and”, L3 for “Prove convergence.” and L2 for reconciliation. Two actual child requests must overlap before either is allowed to finish. The third must see both reports and their current integration evidence. The Auditor fixture checks every objective, criterion, report, original instruction and integration. |
| Resink | Input is only “Assess convergence and explain the evidence.” The configured Manager receives a native tool-free generation request; the fixture returns three generated tasks and two dependencies. Subsequent scope/routing and native Worker execution use the same path as Standard. The Auditor asserts the generated plan was **not** attributed to the Owner. |
| Routing authority and failure | Identical Owner text runs first on the L1 model, then on the L2 model when only the Manager fixture's decision changes. Malformed plan output and material ambiguity produce a visible explanation without children. A collapsed assignment for the archived RUST-001 instruction is rejected against a separate eight-subtask fixture inventory. A proposed write for the read-only inventory is rejected too. RUST-001 tested here is an instruction replay in a disposable workspace, not an Edulib run. |
| Bounded repair | A native Auditor FAIL on task 1 triggers a Manager generation. It escalates task 1, retains task 3's tier, and leaves task 2 alone. The second audit sees updated reports. Another ordinary test combines protected document writes and read-only Workers: the reader observes the staged predecessor bytes, a report-only repair leaves the accepted writer alone, and the verified document is applied. |
| Native safety and V4 capabilities | OFF interrupts a pending native Worker request; later prompts bypass GOAT. Re-prompting an expired child is rejected. Inherited tests cover native permission denial, approval rejection, read-only shell confinement, dynamic MCP registration, native skill loading, compaction, request accounting and checkout conflicts. The installed `rust-anything` executable is actually invoked via native MCP by a Worker and independently by an Auditor. Other MCP scenarios use a local protocol fixture. |

**Interpretation:** model content, tier choices and Auditor verdicts are controlled provider responses. This tests the prompts sent to the configured model and the host's handling of its actual responses, not the quality of a commercial model's reasoning. OpenCode child creation, overlap, integration, permissions, interruption, tool invocations, staging and verification are real. No live-provider or real-world acceptance is claimed.

### Installed-candidate evidence

The complete regression run against the final candidate build recorded **226 tests: 224 passed, 0 failed, 2 skipped**, in 81.95 s (`dist/runtime-patch-v5/evidence/regression.tap`). The skips are the opt-in real Edulib checkout and historical baseline reproduction. Build, TypeScript checking, `git diff --check` and both V5 archive checksums passed. The existing V4 archives also still match their original checksums.

An earlier run launched the entire regression and installed suites concurrently. The 51-request compatibility scenario exceeded the fixture client's 12-second wait for the host, producing one test failure (`evidence/concurrent-suites.tap`). Both the fresh installed test and the final full run passed on the same candidate. Limiting **test-file** concurrency in the reproduction command leaves actual Worker scheduling and all runtime limits unchanged.

`dist/runtime-patch-v5/evidence/installed.tap`: **30 passed, 0 failed, 1 skipped** (historical baseline reproduction). All six V5 architecture/safety scenarios and all six V4 native-capability scenarios ran without skips. The remaining installed checks cover compatibility, accounting, protected verification and native tools.

| Installed ordinary run | Observed execution | Receipt trace head |
|---|---|---|
| Standard, parent `ses_ddbc8fc9effeaVRHXhkJNHYJE7` | `task-1` L1 and `task-2` L3 overlapped; `task-3` L2 received both reports. Auditor FAIL → Manager → `task-1` L2 → `task-3` L2 → Auditor PASS. Eight metered execution/rework requests. | `b1a195a6d21d24ff31982d443208dec84aebcefc1997cf7d0a832cf61ee240dc` |
| Resink, parent `ses_ddbc8f5c4ffeY747M0guFydG5J` | Generated plan; `task-1` L2 and `task-2` L3 overlapped; `task-3` L1 consumed both outputs. Four metered execution requests including Auditor. | `b242b07b11d21d5aa07ffc4835b57526e1cdbc44e0c01cb87e135753891fb2d4` |
| Installed MCP | Two successful native `runtime_analysis_analyze` calls to installed rust-anything, separate Worker and Auditor sessions. | `a13ee04d81d118a9f5b35d3fada513be09c0b54fd5815f9fd15c6d7b0edd51c7` |

The TAP diagnostics retain the child session IDs, model references, tiers, reasons and receipt anchors after the test fixtures remove their disposable host databases. Manager planning/discovery is reported separately from the metered execution requests above.

## Candidate and isolated installation

Artifacts: `dist/runtime-patch-v5/`. Verified SHA-256:

```text
ad7b7813a198ef8ee13dc4f4cc132bda64a07299f74da68f93716aff003a0749  goatmr-core-0.1.0-beta.1-runtime-patch-v5.0.tgz
d5a0db84ad2c9e31dacd776f960815b9c9450b396644714e715849f71a07ffeb  goatmr-opencode-0.1.0-beta.1-runtime-patch-v5.0.tgz
```

From the repository root, to inspect the candidate in a separate installation:

```sh
candidate="$PWD/dist/runtime-patch-v5"
(cd "$candidate" && sha256sum -c SHA256SUMS) || exit 1
review="$(mktemp -d /tmp/opencode/goat-v5-review.XXXXXX)"
npm install --prefix "$review/install" --offline --ignore-scripts --no-audit "$candidate"/*.tgz
mkdir -p "$review/workspace" "$review/home"
printf '{"$schema":"https://opencode.ai/config.json","plugins":["%s"]}\n' \
  "$review/install/node_modules/@goatmr/opencode" > "$review/workspace/opencode.json"
(
  cd "$review/workspace" || exit 1
  env HOME="$review/home" XDG_CONFIG_HOME="$review/config" XDG_DATA_HOME="$review/data" \
    XDG_CACHE_HOME="$review/cache" XDG_STATE_HOME="$review/state" \
    OPENCODE_CONFIG="$review/workspace/opencode.json" opencode --standalone
)
```

This review host starts with separate storage. The existing `/goat router`, `/goat mode`, `/goat on`, `/goat off` and `/goat status` commands are unchanged. The ordinary execution path itself requires no test environment variables.

To reproduce with the supported Node/host versions and existing build dependencies:

```sh
npm run build && npm run check
node tests/milestone/pack-v4.mjs v5
export GOAT_TEST_CANDIDATE_DIR="$PWD/dist/runtime-patch-v5"
export GOAT_TEST_CANDIDATE_VERSION=0.1.0-beta.1-runtime-patch-v5.0
node --import tsx --test --test-concurrency=2 packages/core/test/*.test.ts packages/opencode/test/*.test.ts tests/milestone/*.test.mjs
GOAT_V5_INSTALLED=1 node --test --test-concurrency=1 tests/milestone/native-v4.test.mjs \
  tests/milestone/native-v5.test.mjs tests/milestone/compatibility.test.mjs
```

## Remaining limitations

- The first-pass inventory is a semantic model output. Exact source spans and one-to-one comparison detect divergence between passes; they cannot prove the model understood every natural-language obligation. The independent Auditor and the Owner reviewing the scope remain necessary. A clarification is a new Build prompt: include the clarified task.
- Admission is for plain top-level Build text, one active workspace run at a time. The native model-resolution hook can select another model **within the Build provider**. For a Manager on another provider, select that provider in Build. Worker and Auditor child sessions can use their own configured providers.
- Native model context, output limits, tool display truncation and provider availability still apply. A large combined audit packet must fit the Auditor's usable context. GOAT supplies no fixed task-count, cumulative-token or duration quota.
- Source acquisition is scoped to approved ordinary files. Concurrent scheduling does not permit two writers of one file. Unsupported verifiers cannot authorize checkout application; multi-file application is conflict-checked but not atomic. The sandbox/host prerequisites in [compatibility](compatibility.md) still apply.
- Unknown MCP effects require exact-call native effect review and a trustworthy or externally confined server. Native registration or model planning alone does not authorize destructive operations, external writes, credentials or deployment.
- Private signed regressions retain their historical Owner schedules/preview policy. They are not evidence of semantic Manager decisions in ordinary workspaces. No production repository, paid provider, Edulib acceptance runner or stable installation was used for acceptance.

Candidate only. No merge, publication, release or tag. Stop for Project Owner review.
