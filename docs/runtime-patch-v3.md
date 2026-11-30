# Runtime Patch V3 — Project Owner review candidate

**Status:** implemented and verified; not merged, published, released or installed over stable.

Candidate version: `0.1.0-beta.1-runtime-patch-v3.0`. Repository package versions and lockfile remain unchanged. Candidate-only manifests are marked `private: true`.

## Root cause and actual runtime evidence

The original journal was found at `/tmp/goat-trace-VNRTTq/events.jsonl`. Its SHA-256 is `a40aaa299de1424e7ff71bc1585414af5338fffb8d08ba7951960197f09ba647`.

| Original event | Evidence |
|---|---|
| 3 | GOAT policy: 48 role requests, 128,000 cumulative tokens, 300,000 ms dispatch deadline |
| 26 | Model request 11 reserved |
| 27 | Worker read completed |
| 28, 2026-11-28 09:40:15.114 UTC | `budget-exceeded`, observed 146,886 |
| 29, 09:40:15.129 UTC | Same observation, repeated `budget-exceeded` |
| 30, 09:40:15.130 UTC | Failed Worker; Auditor not started; 11 requests; `GOAT_BUDGET_EXHAUSTED` |

`RoleBudget.observe` applied a fixed threshold to cumulative **session usage**, not the current provider context. The shared binding check called it repeatedly at tool/request boundaries and after waiting for the role. The observation itself used a high-water mark, so the duplicate events did **not** represent double-added tokens. Its unconditional exception handler emitted another exhaustion event every time the same over-threshold observation was checked.

The native log at `~/.local/share/opencode/log/opencode.log`, lines 8291–8292 when inspected, establishes the stream-error relationship rather than merely temporal correlation:

* At **09:40:15.124 UTC**, `Failed to drain Session` wraps `Failed to read openai/openai-responses stream`; the nested cause is **`Observed role token budget exceeded`**.
* At **09:40:15.165 UTC**, another stream/drain wrapper has a different nested cause: **`Suppressed GOAT child notification`**. This is the parent-wake authorization guard, not a second token overrun.

Thus the first reported stream failure is a native wrapper around the GOAT hook exception. The second is the subsequent notification-suppression path. Neither log establishes provider context exhaustion. The original journal does not identify each binding-check call site; it cannot independently prove which two hook invocations emitted events 28 and 29.

No original prompts, repository contents, credentials or full host logs are copied into this report.

## Repository restriction audit

Reviewed runtime source, Python helpers, schemas, launchers, test fixtures, package scripts, configuration and documentation. Generated output/dependencies were inspected for native API/accounting semantics, not treated as GOAT policy to modify.

### Removed artificial restrictions

| Location | Former restriction / change |
|---|---|
| `core/src/runtime.ts` | Removed 128,000 cumulative-token termination. `RoleBudget()` now accounts without a request ceiling. A finite constructor argument remains an explicit caller policy, not a default. Legacy lifecycle request/duration hints no longer stop execution; zero requests still denotes dry-run. |
| `opencode/src/text-runtime.ts` | Removed automatic 4/48-request budgets; 8-second/180-second/300-second dispatch deadlines; file-count-derived per-turn request cap (up to 22); Auditor 4-request cap; assistant-count cap; file-operation quotas; external-tool 12-operation quota; snapshot-discovery quota; exact GOAT agent step-count requirements. |
| `opencode/src/workspace.ts` | Removed 28 Manager requests, 24 discovery calls, six-minute cancellation/authorization expiry, 128-file scope cap, 256 KiB proposal/discovery cap and fixed discovery-evidence truncation. Ordinary authority lasts until cancellation, OFF, a new turn or a binding/policy change. |
| Core schedule/planning, workspace and conversation schemas | Removed four-task/four-step, 512-character objective and 12-audit-finding ceilings. Dependency ordering, intent quotation and independent auditing remain mandatory. Concurrency remains bounded independently of task count. |
| Core snapshots and project broker | Removed 16 KiB edit ceilings; removed 8 KiB final-report and 16 KiB external-evidence truncation limits. |
| Signed project parser | Removed 128 KiB payload, 20-file, 16 KiB source, 2,048-character instruction, four-item plan, 128-character path and five-directory-depth ceilings. Signature, exact location/instruction, owner expiry, file roles and safe-path grammar remain enforced. |
| Private Python task runtime | Removed 32 KiB manifest, 8 KiB source and 12-case quotas. Reads use admitted-size buffers, cancellation, growth detection and available-memory checks. |
| Capabilities / verification / RPC schemas | Removed 16 configured grants, 4 KiB exact-input, 32 argv items, 16 terminal files and 2,048-character RPC instruction quotas. Exact grants and allowed executable/argument forms remain checked. |
| Native request handling | Removed forced retry suppression. Native primary and compaction requests are metered; no model context/output limits are enlarged, overridden or invented. Fixture GOAT agents no longer impose step quotas; the separate native bounded-agent control test is unchanged. |

`Infinity` in the in-memory default request counter denotes **absence of a quota**, not a larger numerical allowance. Journals encode absent owner limits as `null`, not a non-finite JSON number.

### Retained limits and boundaries

| Mechanism | Why retained |
|---|---|
| One rework round; tier escalation; no recursive GOAT/subagent/Code Mode delegation | Explicit architectural safeguards. No additional work or permission is inferred from a model's plan. |
| Default three concurrent Workers; signed concurrency 1–4 | Host-resource/scheduling control. Tasks queue instead of being rejected for their total count. |
| Explicit signed `schedule.maxRequests`, signed authorization expiry | Actual owner-supplied policy. No default request cap or ordinary workspace expiry is synthesized. Positive safe-integer validation protects counters. |
| Native agent steps, model context/output capacities, host cancellation, transport/retry behavior | OpenCode/operator/provider constraints are authoritative; GOAT does not increase or bypass them. Native compaction summaries and windows are preserved. |
| Caller cancellation, OFF, session/profile/config binding checks, single-flight lock and quarantine | Prevent work after revocation, replacement Workers racing undrained sessions, or authority changes during execution. |
| Three-second interrupt drain and 3.5-second unresponsive-host grace | Run **only after interruption/failure**, not a total execution deadline. An undrained host retains its lock. |
| Three-second checkout-write helper timeout | Bounded privileged filesystem operation. A possibly touched file is reported uncertain/partial, never assumed safely rolled back. |
| Python verifier: 3-second process timeout, 1 CPU second, 96 MiB address space, 16 KiB output | Resource containment of untrusted project code, not model execution. seccomp/Landlock and read-only inputs remain required. Large checks can still be unsupported. |
| Other protected checks / terminal: 15-second cgroup runtime, 17-second parent timeout, 10 CPU seconds, 512 MiB memory, zero swap, 32 tasks, 128 descriptors, 64 MiB file size, bounded tmpfs and 32 KiB output | Independent process sandbox safety. No network, inherited credentials or writable input tree; no unsandboxed fallback. These can limit legitimate heavy test suites and are explicitly not presented as general native shell capability. |
| Dynamic snapshot allocation headroom | Actual heap/free/constrained-memory headroom, shared across admitted files and concurrent reads; detects growth before disclosing a snapshot. Not a model-context quota. |
| Path/tool-name/argv grammar, secret/binary/link/traversal rejection, protected tests and verification entrypoints | Trust-boundary validation. Ordinary paths/argv members remain limited to 512 characters; tool IDs/patterns to 128; Manager glob pages to 200 results and Worker read pages to 2,000 lines. These are per-operation validation/pagination safeguards, not cumulative budgets. More scoped operations remain possible. |
| Exact operator-vetted, role-specific read grants and per-call native permission checks | MCP catalog registration is not proof of safe effects or permission. Untrusted/mutating external capabilities are not automatically admitted. |
| Identical discovery-call / failed-call rejection | Loop protection and reuse of already recorded evidence; different ranges/inputs remain available without a call-count ceiling. |
| Synthetic model-only probe's one-shot state and 30-second local wait watchdog | An explicitly confirmed, non-orchestrating diagnostic API; timeout does not cancel its uninterruptible provider call, and the spent/quarantined state prevents a second overlapping probe. Not used by Manager → Worker → Auditor. |
| Test harness API/startup/test timeouts, mock context/output sizes, bounded-agent control, small signed-fixture launcher (20 files / 16 KiB per file / one-hour grant) | Isolated fixture/acceptance-runner controls, not defaults of the installed runtime. The signed parser no longer imposes those fixture sizes. Fixture launchers and sandbox prerequisites remain narrower than ordinary workspace admission. |
| Short literal/case-conversion verifier patterns | Disposable deterministic text-profile recognition, not a limit on ordinary workspace instructions or analytical reports. |

The 256-character wire-model telemetry check may yield `null`; it does not reject model execution. Diagnostic fingerprints/error snippets remain bounded to avoid disclosing raw errors. Source-classification length heuristics choose tiers, not execution ceilings.

## Accounting, deduplication and native context

* Reservations occur at actual HTTP/WebSocket request boundaries, including follow-ups, native retries and compaction. Manager request/discovery counts are included in workspace receipts.
* Per-session observations are cumulative high-water marks; repeated or older observations do not add usage or emit duplicate `usage` events. Independent session totals are summed.
* The normalized total is `input + output + reasoning + cache.read + cache.write`, matching installed OpenCode `TokenUsage.total`. Cached tokens are **not added to raw provider prompt totals**: normalization already separates cached input. Reasoning is likewise separate from normalized output.
* Native cache regression: raw prompt 100, cached prompt 40, completion 20, reasoning 5 becomes input 60, output 15, reasoning 5, cache-read 40: **120**, not 165. Two roles total **240**.
* Usage is sampled during binding checks, after normal completion and after a drained failure/cancellation. If the host cannot supply final usage, `usage-unavailable` records that gap rather than fabricating usage or replacing the original failure.
* Native context checkpoints previously broke prompt/tool reconciliation because `session.context` returns the active window, not full history. Pre-checkpoint broker records are now archived outside the model window and deduplicated by message ID for final reconciliation. Context hooks preserve native summaries/transcripts instead of replacing them with the entire historical operation list. Existing unrelated-instruction isolation remains in place.
* The original `budget-exceeded` emission path is deleted. Actual request events are not deduplicated merely because model/session names repeat: distinct requests must remain observable.

Usage remains observed token activity, not a billing calculation, unique-context measure or guarantee that providers report all in-flight/failed usage.

## Worker MCP capability discovery

The old diagnostic mapped **only configured grants** onto `ctx.tool.list()`. No grants therefore produced `toolAvailability: []`, even if OpenCode had registered MCP tools. The prompt nevertheless emitted an “Explicit authorized tool calls” label for an empty list.

V3 reports registered catalog entries plus required-but-missing grants with separate `available` and `granted` fields. `granted` means a GOAT operator role grant, **not** proof that native permission was approved. No-grant prompts explicitly say external access is unavailable. Tests cover registered-but-ungranted tools, exact authorized calls, unavailable entries, rejected inputs and denied permissions. No MCP server, permission rule or OAuth state is altered to force discovery.

Remote/server-side scope and tool effects still require independent confinement. There is no generic MCP mutation sandbox in this adapter.

## Verification

Environment: Node **22.23.5**, OpenCode **2.4.2**, SDK pinned **2.3.2**, Linux.

```sh
npm run check
npm test
npm run audit:milestone
git diff --check
```

Final complete run: **213 tests: 211 passed, 0 failed, 2 skipped**. The skips are the intentional old-baseline reproduction and the opt-in real-checkout Edulib regression without its checkout environment. The complete run includes unit, native transport/tool/permission, real installed rust-anything MCP, independent audit/rework, cancellation, sandbox and isolated package-lifecycle tests.

New regression evidence:

* **31 Manager requests**, **30 discoveries**, **51 Worker requests**, **1 independent Auditor request**; **208,364 cumulative role tokens**; `analysis_accepted`.
* Each mock role request reports 4,000 input / 7 output tokens, below its native model context capability. This does not claim one enormous prompt fits any model.
* More than former file, source-byte, task, case and operation counts; six authorized tasks queue under bounded concurrency and reach independent audit. One simulated hour beyond admission does not trigger a GOAT timeout; explicit user cancellation still revokes authority.
* Native requested compaction on a configured 12,000-token model window succeeds; summaries survive; pre-checkpoint broker outcomes reconcile; compaction requests and usage are counted once.
* Cached-input/reasoning normalization and duplicate/stale cumulative observations pass.
* A fresh offline installation of the **versioned V3 tarballs**, not workspace-linked packages, passes the beyond-threshold native regression.

Local logs:

* `/tmp/opencode/goat-v3-audit.log` — complete final suite.
* `/tmp/opencode/goat-v3-installed-candidate.log` — installed candidate native regression.
* `/tmp/opencode/goat-v3-compaction.log` — focused checkpoint/accounting regression.

These are deterministic provider fixtures, not a new paid-provider/real-project acceptance run. Real-World Test #002 itself must be rerun by the Owner.

## Changed files and inherited work

V3 implementation:

* `packages/core/src/{runtime,execution,schedule,snapshot}.ts`
* `packages/core/src/manager/pipeline.ts`
* `packages/opencode/src/{text-runtime,workspace,conversation,project,coding,capabilities,verification,diagnostics,rpc}.ts`

V3 tests:

* New `packages/core/test/accounting.test.ts`
* `packages/core/test/{runtime,portability}.test.ts`
* `packages/opencode/test/compatibility.test.ts`
* `tests/milestone/{compatibility.test,plugin.test,host-fixture,private-plugin}.mjs`

V3 documentation:

* `docs/{runtime-patch-v3,architecture,compatibility,orchestration,roadmap,verification}.md`

At task start there was already uncommitted work in `manager/{routing,scope}.ts`, `core/test/analysis.test.ts`, adapter `workspace.ts`, `compatibility.test.ts`, `workspace.test.ts`, and untracked Edulib report/fixtures/tests. That work was preserved, not reverted. V3 adds to the overlapping workspace/compatibility files; the other pre-existing files were not edited. Candidate binaries include the current inherited fixes. `docs/edulib-workspace-failure.md` is a historical earlier-patch report; its retained-limit statements predate and are superseded by this report.

Generated build/package files are under ignored `dist/` directories. The existing full-suite preaudit script rebuilt the repository's development `dist/` packages and local `dist/node_modules` test prefix; the repository's plugin configuration was not changed. No command registration, stable version, lockfile, release tag or user/global stable prefix was changed. Manager → L1/L2/L3 Worker → Independent Auditor, Standard and existing signed Resink modes, and exactly five user-facing commands remain.

## Candidate artifacts and isolated installation

Artifacts in `dist/runtime-patch-v3/`:

* `goatmr-core-0.1.0-beta.1-runtime-patch-v3.0.tgz`
* `goatmr-opencode-0.1.0-beta.1-runtime-patch-v3.0.tgz`
* `SHA256SUMS`
* `staging/{core,opencode}/` — generated distributions, licenses and private candidate manifests used by `npm pack --ignore-scripts --pack-destination ../..`.

The candidate was staged from `npm run build`, with only candidate package versions/dependency and private metadata changed. Root/workspace package metadata stays at `0.1.0-beta.1`.

From this repository, install without touching the stable prefix:

```sh
candidate="$PWD/dist/runtime-patch-v3"
(cd "$candidate" && sha256sum -c SHA256SUMS)
review="$(mktemp -d /tmp/opencode/goat-v3-review.XXXXXX)"
mkdir -p "$review/install" "$review/home" "$review/config" "$review/data" \
  "$review/cache" "$review/state" "$review/workspace"
npm install --prefix "$review/install" --offline --ignore-scripts --no-audit \
  "$candidate/goatmr-core-0.1.0-beta.1-runtime-patch-v3.0.tgz" \
  "$candidate/goatmr-opencode-0.1.0-beta.1-runtime-patch-v3.0.tgz"
printf '{"$schema":"https://opencode.ai/config.json","plugins":["%s"]}\n' \
  "$review/install/node_modules/@goatmr/opencode" > "$review/workspace/opencode.json"
(
  cd "$review/workspace"
  env HOME="$review/home" XDG_CONFIG_HOME="$review/config" \
    XDG_DATA_HOME="$review/data" XDG_CACHE_HOME="$review/cache" \
    XDG_STATE_HOME="$review/state" \
    OPENCODE_CONFIG="$review/workspace/opencode.json" opencode --standalone
)
```

Use Node ≥22.19.0 and the supported native host. In the **isolated** configuration, set up provider authentication and optional MCP servers/grants deliberately; do not copy credentials into an artifact or overwrite global configuration. Default GOAT state remains OFF; configure roles with the existing `/goat router`, select the existing mode and enable with `/goat on`. Use a disposable checkout for review, not the stable working location.

Repeat the offline installed-package regression without provider credentials:

```sh
GOAT_V3_CANDIDATE_DIR="$PWD/dist/runtime-patch-v3" \
  node --test --test-name-pattern='V3 native execution exceeds' \
  tests/milestone/compatibility.test.mjs
```

Do not use global install/update, merge, publish or tag this candidate. Keep the isolated directory for review; closing its standalone host does not replace stable.

## Remaining limitations / review gate

* Real provider context/output quotas, rate limits, costs, availability and cancellation semantics still apply. No live OpenAI/WebSocket acceptance run or automatic-background-compaction soak test is claimed.
* Removing total-time/request ceilings allows expensive, long runs; cancellation/OFF and native policy are now the controlling mechanisms.
* Host-memory admission, restricted file scopes, safe-path validation, protected verifiers and sandbox process limits can still reject heavy or unsupported work. Arbitrary shell scripts, dependency installation, production databases and untrusted MCP mutation are not enabled.
* Snapshot/evidence retention grows with work; native compaction bounds the model window, not total host memory/disk. Actual resource exhaustion remains possible.
* Exact grants do not automatically provide permission for every function on a connected MCP server. Automatic effect inference would weaken the existing security model and was not added.
* Ordinary workspace Resink admission remains unsupported as before; signed Resink is preserved and tested. Cross-platform verification/application remains unvalidated.
* The synthetic model-only probe and signed-fixture launcher remain diagnostic/acceptance tools with the explicitly listed limits, not a general-purpose execution entrypoint.

**Stop point:** candidate prepared for Project Owner review. No merge, publication, release or stable replacement is authorized or performed.
