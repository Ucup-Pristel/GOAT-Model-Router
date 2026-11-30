# GOAT Model Router — Runtime Evaluation and Community Handoff

**Report date:** 30 November 2026  
**Repository:** [Ucup-Pristel/GOAT-Model-Router](https://github.com/Ucup-Pristel/GOAT-Model-Router)  
**Development branch:** `dev/general-purpose-runtime`  
**Latest evaluated candidate:** `0.1.0-beta.1-runtime-patch-v6.2`  
**Status:** Experimental; live acceptance incomplete; community contributions welcome.

> GOAT has demonstrated real multi-model orchestration, native tool invocation, independent auditing and selective repair. It has not yet demonstrated reliable, economical completion of the real-world acceptance workload. This report documents both achievements and failures so contributors can continue from evidence rather than repeat expensive experiments.

## 1. Executive summary

GOAT Model Router is an OpenCode plugin intended to route work to models according to task complexity while preserving the Project Owner's intent and requiring independent verification. The project progressed from early routing probes through six runtime patch generations and two follow-up patches. The V6.2 candidate's reported automated regression suite passed **243 of 245 tests**, with zero failures and two intentional opt-in skips.

However, the real-world benchmark, RUST-001, did not reach acceptance. In the three principal V6.2 live attempts:

- The first run integrated all eight initial Worker reports and four rework reports, then exhausted provider usage during the last rework task. GOAT recorded 47 metered requests and 1,760,789 cumulative observed tokens.
- The second run reached the final Auditor after completing all five rework Worker sessions, but provider usage was exhausted again.
- The third run, using 9Router, survived a provider rate-limit interruption, demonstrated actual `rust-anything` MCP invocation according to the host receipt, and reached a final independent verdict. Both audit attempts failed. The terminal outcome was `GOAT_AUTHORIZATION_REQUIRED`, not acceptance.

A separate attempt to resume the first interrupted run produced new orchestration activity rather than verified continuation of the original checkpoint. Efficient context management, recovery after provider interruption, native capability utilization, and authorization/evidence propagation are the main areas requiring community investigation.

**Decision:** Pause repeated live acceptance runs and hand off the experimental development state for review. Publication of source and this report is not equivalent to declaring a stable or production-ready release.

## 2. Canonical architecture and constraints

The project intentionally distinguishes orchestration from provider routing. OpenCode owns native sessions, tools, skills, permissions and model/provider execution; GOAT coordinates work and verifies outcomes. An external provider router such as 9Router is optional, not a replacement for GOAT's Manager.

```mermaid
flowchart TD
    O[Project Owner] --> M[Manager]
    M --> S{Mode}
    S -->|Standard| P[Preserve Owner subtasks]
    S -->|Resink| Q[Generate task plan]
    P --> D[Semantic per-task routing and dependency scheduling]
    Q --> D
    D --> L1[L1 Junior]
    D --> L2[L2 Middle]
    D --> L3[L3 Senior]
    L1 --> E[Integrated reports and evidence]
    L2 --> E
    L3 --> E
    E --> A[Independent Auditor]
    A -->|Pass| F[Verified result]
    A -->|Repairable fail| R[Manager: bounded selective rework]
    R --> D
    A -->|Unresolved or unauthorized| B[Blocked receipt]
```

- **Standard:** preserve the Owner's supplied objectives and dependencies; no autonomous replacement plan.
- **Resink:** use the Manager to decompose an objective; use the same execution, integration and audit mechanisms as Standard.
- **L1/L2/L3:** competency tiers, not permanent specialties. The Manager chooses the tier per assignment and can retain or escalate it during rework.
- **Auditor:** independently evaluate the original requirements, evidence and results. One bounded repair round is the current architectural policy; an unresolved failure must not be promoted to success.
- **GOAT OFF:** native OpenCode bypass, without extra GOAT model generation. Fresh configuration defaults to OFF.
- **Public command surface:** `/goat router`, `/goat mode`, `/goat on`, `/goat off`, `/goat status`.
- **Trust boundary:** preserve native permission decisions, scoped operations, evidence integrity, explicit Owner authorization and safe write-back. No automatic permission expansion.
- **Resource policy:** no invented default cumulative-token, request-count or total-time execution quota. Native model limits, provider usage policies, explicit Owner limits and cancellation still apply. Efficiency must come from better execution, not arbitrary termination.

The portable core is `@goatmr/core`; the native host adapter is `@goatmr/opencode`. See [architecture.md](architecture.md), [orchestration.md](orchestration.md), [verification.md](verification.md) and [compatibility.md](compatibility.md) for the intended contracts. The diagram is conceptual, not proof that every runtime path implements them correctly.

## 3. Acceptance workload and environment

**RUST-001** is a real-world, read-only discovery workload using the Edulib application on branch `test/goat-beta`. The objective is to prepare a possible migration from Node.js/Express to a standalone Rust Axum/Tokio backend, retaining the React/Vite frontend, existing API behavior, data compatibility and infrastructure. PostgreSQL, Cloudflare R2, email integration, Nginx and Docker Compose are relevant.

The original workload required eight execution objectives:

1. Verify repository identity, branch, worktree and tooling.
2. Verify GOAT activation and actual Worker access to rust-anything MCP.
3. Read project instructions and the official whole-app skill instructions.
4. Perform official whole-app analysis with a backend-focused boundary; inspect frontend consumers only as necessary.
5. Use CodeGraph where useful to establish architecture and dependencies.
6. Identify migration units, API contracts, authentication, data, integrations, infrastructure, tests, risks and blockers.
7. Map the official record/front-door/wire/replay/gate/lift workflow to the application.
8. Design a reproducible behavioral and performance baseline using synthetic data and isolated services.

The expected deliverable is a concise discovery report with actual MCP invocation evidence, dependency order, compatibility assessment, test environment, next step, routing decisions, independent audit and file-change inventory. No application implementation, frontend/schema modification, production credentials or services, deployment, commits, pushes or GOAT source edits are allowed by this workload.

This section summarizes the benchmark; it is **not a verbatim copy** of the original prompt. Preserve the original archived instruction for future controlled comparisons.

The reported candidate test environment was Linux x86-64, Node.js 22.23.5, OpenCode 2.4.2 and plugin SDK 2.3.2. Automated tests used private hosts, deterministic model fixtures and isolated candidate package installations. Live acceptance used commercial-provider requests and the actual application workspace. These two evidence classes must not be conflated.

## 4. Development and experiment chronology

The following is a consolidated account of the available experiments and incident reports, rather than an exhaustive record of every development session. Older observations with incomplete primary evidence are marked historical or unverified.

| Stage | Observed failure or result | Response / status |
|---|---|---|
| Task 3 early smoke tests | Internal L1/L2/L3 routing, model-only L1 execution and OFF bypass were reported successful. Public `decide` RPC failed with a serialization-related HTTP 500. | Early evidence of routing, not proof of a complete runtime. Current RPC behavior requires a fresh check. |
| Early RUST-001 / general-purpose runtime | `needs_review` / `unsupported`, no Worker or Auditor dispatch; historical limitations included Python-specific verification, missing ordinary analytical path, limited tools and weak diagnostics. | General-purpose, read-only execution and broader workspace discovery were developed. |
| Early beta discovery | Snapshot size restrictions, overly broad secret/risk detection and native discovery issues were reported. | Several restrictions and discovery defects were corrected; live acceptance remained unproven. |
| Pre-V3 budget incident | `GOAT_BUDGET_EXHAUSTED` at 146,886 observed tokens; historical default 128,000 cumulative tokens, 48 role requests and 300,000 ms dispatch deadline. Eleven requests; no Auditor. | V3 removed artificial default quotas, retained accounting and native limits. |
| V3 live discovery | Worker and Auditor completed, but eight requests accumulated 393,445 normalized tokens; required external-tool evidence was absent. `release-blocked`. | V4 restored native capabilities and repairable audit handling. |
| V4 architecture review | Native integration tests improved, but ordinary Standard could collapse objectives; routing could be heuristic; ordinary Resink and dependency/rework behavior diverged from the intended design. | V5 implemented shared native orchestration, semantic per-subtask selection, task graph validation and Manager-mediated selective rework. |
| V5 live provider incident | HTTP 429 / provider free allowance exhausted; independent sibling work was interrupted and parent failure reporting could be obscured by notification suppression. | V6 separated provider errors and parent authority. |
| V5 live planning / readiness incident | Read-only analytical risk incorrectly required review before dispatch; a directory was read through a regular-file path; an Auditor directive was assigned as Worker work. | V6 separated risk from permission, clarified directory discovery and reserved the Auditor role. |
| V6 planning runs | The same `gpt-6.2-sol` plan-structure error occurred through two providers. Valid JSON contained an incomplete subtask. | V6.1 introduced typed field diagnostics and one bounded structural correction. |
| V6.1 live run | Five review questions were generated; native TUI failed to show the form until recovered. After confirmation, a read-only/pathless file refusal triggered broker reconciliation failure. | V6.2 added typed refusal handling, authenticated journal records and task-local denial behavior. |
| V6.2 deterministic replay | Eight Workers integrated and independent Auditor ran. Missing actual MCP evidence correctly caused a blocked receipt. | Host behavior demonstrated on fixtures; real-world acceptance still required. |
| V6.2 live A | All initial Workers integrated; last rework Worker hit provider quota. | No second audit; incomplete. |
| V6.2 resume probe | New three-task investigation and two audit sessions; checkpoint continuation not verified. | Native resume remains an open question. |
| V6.2 live B | All rework Worker sessions finished; final Auditor hit provider quota. | Incomplete. |
| V6.2 live C / 9Router | Actual MCP invocation reported; final audit reached, both verdicts FAIL; authorization and scope evidence incomplete. | End-to-end orchestration observed, RUST-001 not accepted. |

### 4.1 Candidate regression results

| Candidate | Total | Passed | Failed | Skipped | Principal change |
|---|---:|---:|---:|---:|---|
| V3 | 213 | 211 | 0 | 2 | Remove default execution quotas; native compaction/accounting |
| V4 | 220 | 218 | 0 | 2 | Native tools, skills, MCP and Manager-mediated repair |
| V5 | 226 | 224 | 0 | 2 | Canonical shared Standard/Resink path |
| V6 | — | — | — | 2 documented exclusions | Risk/permission separation, role and error handling |
| V6.1 | 239 | 237 | 0 | 2 | Typed Manager plan validation and bounded correction |
| V6.2 | 245 | 243 | 0 | 2 | Broker refusal integrity, task-local blocking and review handling |

The V6 report available for this consolidation references its final TAP artifact without stating aggregate totals; consult that artifact rather than infer counts. The two recurring skips are historical-baseline reproduction and opt-in real Edulib checkout. V5 additionally reported 30 installed tests passed, zero failures and one skip; an earlier concurrent fixture run hit a 12-second client wait, but final runs passed. V4 installed testing reported 6/6 passing, including actual native rust-anything calls by Worker and Auditor. V6.2 reported five focused tests passing, build/type checking and package checksums verified.

These are reported results from candidate development records; no tests were rerun while preparing this handoff. Deterministic provider responses establish host behavior under tested conditions, not commercial-model reasoning quality or production readiness.

### 4.2 Important root causes established before V6.2

- **Accounting versus enforcement:** the original cumulative-token threshold aborted work independently of the active context window. Repeated budget events represented the same high-water observation, not necessarily duplicate token addition. A native stream error wrapped the internal GOAT exception. The V3 report distinguishes it from a separate notification-suppression error.
- **Capability inheritance:** V3's empty GOAT-specific allowlist prevented native MCP/skill availability from being sufficient. V4 changed this model while retaining native authorization. Actual installed tool invocation was demonstrated, including dynamically registered tools in a fixture scenario.
- **Planning:** V6 failed on incomplete subtask fields before a correction could occur. The failing field was not preserved in the incident evidence. V6.1 added field-level diagnostics and a single correction without silently inventing criteria or deleting tasks.
- **Refusal reconciliation:** V6.1 treated a read-only refusal as missing broker evidence. V6.2 binds executor-owned records to the native turn, call identity, input, status and digest; genuine integrity failures still fail closed.
- **Native form visibility:** an OpenCode 2.4.2 `form.created` event without top-level `location` was reproduced with a minimal plugin. The live TUI missed it; reattaching to the same session loaded the pending form. V6.2 added status guidance rather than modifying the host binary. See [upstream issue draft](opencode-2.4.2-session-form.md); submission/fix status was not established.

## 5. Detailed live V6.2 experiments

### 5.1 Run A — direct provider, quota exhausted during rework

Trace: `goat-trace-ME3Zit/events.jsonl` (Owner-supplied event listing and terminal record).

| Metric | Observed |
|---|---|
| Parent elapsed time | 8m 14s (TUI) |
| Metered requests | 47 |
| Role turns | 14 |
| Cumulative observed tokens | 1,760,789 |
| Initial Worker integrations | 8/8 |
| Rework Worker integrations | 4/5 |
| Terminal phase / code | Worker / `GOAT_PROVIDER_QUOTA` |

Manager-selected initial tiers: L1 tasks 1, 2, 3; L2 tasks 4, 5, 7, 8; L3 task 6. Manager and role configuration used direct OpenAI access, with GPT-6.2 Sol as Manager, GPT-5.6 Terra as L1, GPT-6 Luna as L2 and GPT-6.2 Astra as L3/Auditor configuration. The receipt confirms Worker selections; exact Manager/Auditor model binding should be recovered from the full trace if needed.

Events 7–9 dispatch initial Workers. Event 145 integrates the last initial Worker. Event 154 records `manager-rework`; tasks 1, 4, 6, 7 and 8 were selected for another attempt. Task 1 escalated from L1 to L2. Events 249–250 record the last Worker failure and terminal error. The first Auditor completed; the second did not run. The trace listing does not establish the exact first-audit findings or actual MCP invocation.

### 5.2 Resume probe — same conversation, no verified checkpoint continuation

A follow-up prompt requested completion of Task 7 without restarting the eight-task plan. Instead, the visible execution created a three-task investigation, initial and rework Workers, and two Auditor sessions. A different trace (`goat-trace-CsTxgW`, as shown in the receipt) ended with `GOAT_AUTHORIZATION_REQUIRED`.

The follow-up Auditor could not verify checkpoint identity, preservation of previous integrations or authorization for the original repair. The reported absence of checkout writes is not an independent worktree check. This proves that the conversational resume attempt did **not** demonstrate native recovery; it does not prove no recovery mechanism exists anywhere in the source.

### 5.3 Run B — final Auditor exhausted provider allowance

The TUI shows eight initial Worker sessions, one completed Auditor, five completed rework Worker sessions and a failed final Auditor with `The usage limit has been reached`. Parent elapsed time was 2h 14m, including any waiting or retries; active inference duration is unknown. Task 1 remained L1 on rework rather than escalating, unlike Run A.

No complete raw trace or token breakdown was supplied for this run. `Build finished` is evidence of session completion, not proof of successful integration or acceptance. Final audit and actual MCP evidence remain unverified for this run.

### 5.4 Run C — 9Router and context-optimizer experiment

The provider route was changed to 9Router so that model requests could be inspected in a common dashboard. Configured role aliases were:

| Role | Model route |
|---|---|
| Manager (inherit session) | `9router/cx/gpt-6.2-sol` |
| L1 | `9router/cx/gpt-5.6-terra` |
| L2 | `9router/cx/gpt-6-luna` |
| L3 | `9router/cx/gpt-6-astra` |
| Auditor | `9router/cx/gpt-6.2-astra` |

The parent TUI showed medium reasoning. Explicit child reasoning settings were not established. These are configured route IDs and dashboard labels, not independent verification of upstream model identity.

**Planning incident.** With Headroom, Caveman and Ponytail active, a native question reported an apparently malformed Required Deliverables item despite a complete visible Owner prompt. A router log showed Headroom reducing one message payload from 5,758 B to 4,140 B (reported estimated tokens 1,394 to 999), with essentially no tool history. Caveman and Ponytail were logged as `full`; RTK activity was not shown. This is evidence of transformation, not proof of semantic corruption or a specific optimizer's responsibility. A Headroom-off test was recommended; the exact optimizer state for every subsequent request was not preserved. The pending question was visible after returning to the session, consistent with the earlier TUI issue.

**Execution.** The dashboard displayed different model aliases within seconds, demonstrating real request routing through the provider layer. A Task 6 L3 session recorded 47 tools and an HTTP 429 retry; it later completed. Its report acknowledged snapshot reads only, no rust-anything or CodeGraph invocation by that Worker, and no supplied official whole-app skill content. It identified architectural risks but did not establish that prerequisite MCP evidence was available to it.

**Final outcome.** The final TUI receipt referenced `goat-trace-ffFRvA/events.jsonl`. Parent elapsed time was 23m 40s. Both independent audit attempts returned FAIL, `checksPassed: false`, `application: not_applied`, `verification: not_applicable`. Terminal phase `auditor`, code `GOAT_AUTHORIZATION_REQUIRED`.

The final report states that Task 4 actually invoked rust-anything with:

```json
{"root":".","lang":"ts","whole_app":true}
```

It reports a successful `rust-anything/analyze@1` result and CodeGraph tracing of server, authentication, readiness and routes. This establishes reported invocation in this run, not that the analysis satisfied the required boundary or that all Workers had identical access. The full journal and native MCP result should be checked independently before treating these claims as conclusive.

### 5.5 Run C acceptance findings

| Requirement | Result reported in the receipt |
|---|---|
| Real multi-tier selection | Demonstrated |
| Actual Worker rust-anything MCP call | Reported verified |
| CodeGraph | Reported used |
| Independent Auditor | Completed twice; both FAIL |
| Project AGENTS.md instructions | Both read, according to report |
| Required `whole-app.md` | Not read |
| Repository revision, branch, worktree, installed tooling | Unverified |
| Backend-only analysis boundary | Failed: root scan included two packages and 23 UI files |
| Complete API contract inventory | Still open |
| Isolated baseline | Proposed, not executed; no performance data |
| Source changes | Host reported no checkout writes; analyzer artifacts and clean tree not independently verified |
| Final acceptance | **Not achieved** |

The root scan cannot be made backend-only merely by filtering its output afterward. Whether the official analyzer supports the exact requested boundary, including backend dependency closure, remains to be verified. A narrower input must not silently omit required dependencies or change the benchmark.

The report recommended read-only checkout/version probes and official skill access through GOAT, verification of a backend-only analyzer boundary and artifact writes, and a fresh independent audit before implementation. The terminal authorization code does not identify by itself whether the blocker originated in host permission, GOAT scope, Manager assignment or missing evidence.

## 6. Token efficiency: the critical unresolved problem

One Run A produced 1,760,789 **cumulative observed tokens**, not a 1.76-million-token single context window and not a measured bill. Provider cache accounting, repeated input context, output and reasoning tokens must be separated. Different accounting systems may count the same request differently; do not equate GOAT's cumulative counter with provider-billed tokens.

Selected Run C dashboard observations:

| Model label | Input tokens | Output tokens |
|---|---:|---:|
| GPT-6 Astra | 57,962 | 253 |
| GPT-6 Astra | 44,877 | 284 |
| GPT-6 Luna | 21,579 | 31 |
| GPT-6 Luna | 13,095 | 26 |
| GPT-5.6 Terra | 23,029 | 871 |

These are individual dashboard requests, not a complete run total. They show that input can dominate output. A Task 6 prompt admitted dozens of source, migration, infrastructure and test files; its TUI showed 47 tools, and it reported snapshot-only reads. Correlation with the large Astra requests is plausible but not proven without session/request matching.

**Hypotheses requiring measurement:**

- Full original instruction, assignment metadata, tool schemas, source reads and prior reports may be repeatedly carried in native contexts.
- Dependency evidence may be absent, poorly referenced, or overly verbose, prompting downstream Workers to explore the same files again. The architecture documents handoff; its adequacy in the live workload is unverified.
- Manager discovery, Worker exploration, Auditor verification and dependent rework may overlap unnecessarily.
- Heavy models and default reasoning settings may magnify usage. No controlled model/effort comparison has been conducted.
- Prompt compression may reduce input size but harm contractual completeness, increasing rework. A savings percentage is not evidence of improved task economics.

GOAT has not been compared with native OpenCode on a matched workload and quality threshold. It is therefore **not established that GOAT saves tokens, cost or time**. Repeated interruptions and the high observed input volume justify prioritizing efficiency and resumability before additional expensive live runs.

## 7. Community engineering priorities

These are proposed work items, not implemented features or confirmed root causes unless explicitly noted. Keep the canonical roles and trust boundary intact.

| Priority / issue | Investigation and proposed acceptance criteria |
|---|---|
| P0 — AUTH-01: authorization and evidence | Reproduce read-only repo/branch/version probes and official skill access. Trace Owner intent, native permission, assignment scope, exact operation and receipt. Authorized probes succeed; denied operations remain denied; missing evidence never becomes a PASS. |
| P0 — MCP-01: analyzer boundary | Reproduce official whole-app call on a small mixed backend/frontend fixture; establish supported input boundary and dependency closure. Record tool identity, input, output digest and analyzed paths. Unnecessary UI scanning fails the benchmark. |
| P0 — CTX-01: context amplification | Add per-role/per-request accounting of available input, output, cache and reasoning fields, plus prompt/tool/evidence sizes. Locate amplification before optimizing. Compare matched workloads without losing requirements or evidence. |
| P0 — REC-01: interruption recovery | Audit current persistence and checkpoint facilities. Design resumability if absent: preserve plan identity, authorized scope, completed integrations and audit state; revalidate authority and source hashes; retry only unfinished work. A normal chat follow-up must not be mistaken for verified resume. |
| P1 — EVD-01: evidence handoff | Verify that successors actually receive needed predecessor reports and MCP evidence; use concise references with integrity and scoped retrieval. Avoid forcing all Workers to reread all sources. Auditor must retain independent verification access. |
| P1 — CAP-01: skill/tool collaboration | Test native skill discovery and loading, project/global instructions, CodeGraph selection and relevant tool use. Prefer existing specialized tools; distinguish installed, available, authorized, invoked and successful. Do not hardcode provider-specific MCP names into the portable core. |
| P1 — OPT-01: optimizer compatibility | Compare no optimizer, then each optimizer separately. Preserve Owner intent, structured Manager output, evidence IDs, tool inputs and verdicts. Protect contracts from lossy transformation; reject malformed data rather than reconstruct it silently. |
| P1 — RSN-01: reasoning effort | Inspect installed adapter/native request payload and actual provider parameters. Consider optional per-role effort through the existing router configuration, only for supported models. Preserve default/native behavior where unspecified. No new slash command needed. |
| P1 — AUD-01: targeted rework | Determine why tasks were repaired, distinguish direct failures from affected descendants and revalidate only evidence actually invalidated. Preserve one bounded repair round and an independent fresh audit. |
| P2 — HOST-01: native question UI | Submit or coordinate the minimal upstream form-event reproduction; verify against supported host versions. Retain native question workflow rather than implementing a parallel permission UI. |

## 8. Recommended validation procedure

### 8.1 Reproduce locally without live-provider spend

Use the candidate's documented commands in an isolated checkout with the matching Node/OpenCode versions and existing project dependencies:

```sh
npm run build && npm run check
node tests/milestone/pack-v4.mjs v6.2
export GOAT_TEST_CANDIDATE_DIR="$PWD/dist/runtime-patch-v6.2"
export GOAT_TEST_CANDIDATE_VERSION=0.1.0-beta.1-runtime-patch-v6.2
(cd "$GOAT_TEST_CANDIDATE_DIR" && sha256sum -c SHA256SUMS)
GOAT_V5_INSTALLED=1 node --import tsx --test --test-concurrency=2 \
  packages/core/test/*.test.ts packages/opencode/test/*.test.ts tests/milestone/*.test.mjs
```

This is reproduced from the V6.2 candidate report; file availability depends on the actual published tree. The archived candidate was built on an accumulated working tree, so a commit ID alone may not reproduce it. Record the exact source revision and package digests before treating a rerun as comparable. Do not overwrite an existing stable installation.

### 8.2 Controlled benchmarks before another full RUST-001

1. Use deterministic fixtures for authorization, tool scope, context handoff, resume and audit behavior. Test both Standard and Resink.
2. Use a small real task with an independent quality check to establish native OpenCode, GOAT Standard and GOAT Resink baselines. Keep model routes, effort, source revision, prompt and acceptance conditions recorded. Mode differences should be reported, not hidden.
3. Measure per-role requests, token categories when available, wall-clock time, retry/wait time, tool invocations, actual cost if known, first-pass acceptance and final acceptance. Compare accepted results separately from blocked runs. Record unknown data as unknown, never zero.
4. Introduce optimizers individually. Validate the entire request/response contract, not just token reduction. Record provider fallback and any change of model route.
5. Rerun the original RUST-001 only after local gates pass, sufficient legitimate provider usage is available and the Owner approves. Do not start implementation before the independent discovery audit passes.

A successful benchmark requires both correct output and verified evidence. A cheaper run that loses requirements is not an improvement; an Auditor FAIL on deficient work is a correct rejection, not a reason to weaken the Auditor.

### 8.3 Evidence checklist for issue reports

Capture candidate/package hashes, OpenCode version, OS, mode, model aliases and reasoning settings, optimizer configuration, original task ID, trace head/digest, relevant sanitized events, expected/actual outcome, smallest reproduction and whether the checkout changed. Avoid sharing provider credentials, account identifiers, private prompts, unredacted logs or private repository contents without permission.

For existing local traces, a read-only summary can be extracted with `jq` (set `TRACE` to the exact known file; do not select the newest blindly):

```sh
jq -c 'select(.event == "dispatch" or .event == "integrated" or
  .event == "manager-rework" or .event == "role-error" or .event == "error") |
  {seq,event,role,taskId,tier,attempt,code,phase,requests,observedTokens}' "$TRACE"
```

Review even this minimized output before sharing. Keep raw traces private unless reviewed and explicitly authorized.

## 9. Evidence inventory and limitations

The report is based on the supplied candidate documents, terminal logs, trace excerpts and TUI screenshots. It is not a new source-code audit or an independent reproduction. The following are primary references for contributors where present in the repository or retained locally:

| Evidence | Reference |
|---|---|
| Canonical architecture | [architecture.md](architecture.md) |
| Runtime evolution | [V3](runtime-patch-v3.md), [V4](runtime-patch-v4.md), [V5](runtime-patch-v5.md), [V6](runtime-patch-v6.md), [V6.1](runtime-patch-v6.1.md), [V6.2](runtime-patch-v6.2.md) |
| Host form reproduction | [opencode-2.4.2-session-form.md](opencode-2.4.2-session-form.md) |
| Latest reported regression evidence | `dist/runtime-patch-v6.2/evidence/final.tap`, `focused.tap`, `rust-001-replay.txt`, `upstream-form.txt` |
| Pre-V3 budget failure | `goat-trace-VNRTTq/events.jsonl` (documented in V3 report) |
| V3 release blocker | `goat-trace-qp1MTi/events.jsonl` (documented in V4 report) |
| V5 incidents | `goat-trace-l4Qwnu/events.jsonl`, `goat-trace-8Jial1/events.jsonl` (documented in V6 report) |
| V6.1 incident | `goat-trace-qQlEFf/events.jsonl` (historical trace reference and V6.2 report) |
| Live A | `goat-trace-ME3Zit/events.jsonl`, Owner-supplied event listing and terminal record |
| Resume probe | TUI receipt, separate trace reference `goat-trace-CsTxgW` |
| Live B | TUI screenshot of final Auditor quota failure; full raw trace not supplied |
| Live C | Router logs/dashboard, L3 output and final TUI receipt; trace `goat-trace-ffFRvA/events.jsonl` |

Trace names refer to local temporary journals, not public downloadable artifacts. Some historical smoke/early-beta details are available only as prior development records. Live B/C raw journals, exact final audit finding payloads, full optimizer history, provider billing and per-role reasoning details were not supplied. No missing metric or successful tool invocation has been invented. Relative links assume the existing documents will accompany the handoff; maintainers should check them before publication.

### Candidate archive identity (reported)

```text
34d79e0e51a70d00a442620e1e2e12daccf8d2b1f97f2acc0481dcc590cb97a7  goatmr-core-0.1.0-beta.1-runtime-patch-v6.2.tgz
01346550e18b8507849d5b4247a51a519741628e001631184b5d18c86c16dc61  goatmr-opencode-0.1.0-beta.1-runtime-patch-v6.2.tgz
```

These hashes come from the V6.2 report; archive bytes were not rehashed during preparation of this consolidated report. Candidate manifests were described as private review artifacts, not published packages.

## 10. Handoff statement

The project is being opened for community review because the cost and repeated live execution interruptions have exceeded the practical resources available to continue solo testing. The intention is to preserve the progress already made while allowing other contributors to independently inspect, reproduce and improve the runtime.

We welcome focused fixes, small reproducible tests, compatibility reports and evidence-based performance improvements. Contributions should retain native OpenCode authorization, preserve the original Owner intent, maintain independent auditing, and avoid claims of savings or production readiness without evidence. Existing licenses and upstream project attribution should be respected.

**Current assessment:** architectural execution demonstrated; native MCP capability demonstrated under tested conditions; full live acceptance not achieved; efficiency and recovery not validated. No stable-release claim is made.

The informal nickname earned during development was **GOAT Credit Destroyer**. It reflects the very real testing and usage burden, not a measured financial result. The next milestone is to make the router not only work, but work economically and reliably.
