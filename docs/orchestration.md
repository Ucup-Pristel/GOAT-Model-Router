# Orchestration

## From a Build prompt to a task

With GOAT OFF, prompts bypass planning and dispatch. When enabled, the Manager uses the session model or an explicitly selected model. The core preserves the instruction, constraints, prohibitions, acceptance criteria and user plan in `OriginalIntent`. Each `TaskSpecification` carries the constraints and criteria into the Worker prompt and verification requirements.

**Standard** inventories the Owner's subtasks without adding objectives. **Resink** can generate subtasks from a short objective. Generated objectives do not become a fictitious Owner plan. See the [ordinary execution path](architecture.md).

The Manager selects the lowest adequate configured tier per task, considering reasoning, technical scope, context, uncertainty, dependencies and capabilities. `RoutingDecision` records the provider/model pair, source and justification. A missing tier or unavailable model cannot trigger a heuristic fallback. Ambiguity, high risk or review-level scope findings can require Owner review; model decisions do not grant permission.

## Concurrent Workers

An ordinary workspace run schedules up to three Workers at once, without a fixed task-count quota. Plan order identifies assignments; dependencies and file conflicts determine readiness. A dependent task becomes ready only after its predecessors' edits and reports have been integrated.

The [RGB example schedule](../tests/milestone/parallel-project/schedule.json) illustrates the rule: three independent tasks write `red.py`, `green.py` and `blue.py`. A fourth task reads all three to implement `rgb()` in `palette.py`. A free Worker slot cannot start `rgb()` while any of those inputs is missing.

## Schedule and file scope

- `dependsOn` refers to task IDs (`task-1`, `task-2`, …). Missing references and cycles are rejected before dispatch.
- Each task declares its `read` and `write` paths. A file has at most one writer. A task reading another task's output must depend on its writer, directly or transitively.
- `criteria` are passed to the Worker and Auditor. `suites` identify protected checks; naming a suite does not grant the Worker access to edit it.
- Each Worker edits a scoped snapshot. The scheduler integrates valid changes before making them available to successors. An optional `tier` selects among the configured L1/L2/L3 assignments.

The signed project profile used by the regression suite can specify `concurrency` (1–4, default 3) and an optional positive safe-integer `maxRequests`. Only an explicitly supplied owner request limit applies to the whole schedule; there is no default request ceiling. Signed authorization expiry remains enforceable. The ordinary workspace path does not require a signed schedule file and has no GOAT-imposed authorization lifetime.

## Lifecycle and rework

The normal lifecycle is `queued → classifying → delegated → auditing → completed`. A reproducible defect can trigger one bounded rework round, with escalation to a higher tier where available. Affected descendants are revalidated; independent branches need not run again. Failure interrupts other active Workers, and cancellation stops new tasks from starting.

The signed project profile leaves its result in staging. For an ordinary workspace, [applying verified edits](verification.md) is a separate permission decision.
