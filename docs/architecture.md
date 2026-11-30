# Canonical architecture — Runtime Patch V5 candidate

**Owner → Manager → L1/L2/L3 Workers → independent Auditor.** A repairable verdict returns to the Manager for at most one scoped repair round and a fresh audit. The Owner defines the outcome and authority; the configured Manager interprets the task and chooses competency per assignment. OpenCode owns providers, sessions, model context, cancellation, permissions, native execution, skills and MCP.

In ordinary top-level Build, `workspace.ts` binds the Owner message, mode, policy and Manager model. `session.generate` runs `manager-plan.ts` with only that instruction and no tools, before there are any proposed assignments. In Standard it inventories distinct Owner objectives as source quotes; in Resink it generates objectives. Both carry per-task constraints, deliverables, criteria, read-only status and dependencies. A planning question stops delegation. The subsequent native Manager turn can discover files, cross-check the plan against the Owner and select scope and tier for every subtask. The adapter compares the submissions against the earlier inventory and checks permissions before dispatch.

`text-runtime.ts` passes the validated schedule and Manager analyses to the portable decision pipeline and `executePlan`. Each ready Worker gets its own native child, scoped snapshot and actual configured model. Integrated reports and scoped file images flow to successors. A different Auditor model receives the original instruction, all task requirements, reports, integrations, native tool evidence and protected verification results. Failed audit is terminal unless a bounded, authorized repair is available. Rework guidance and tier choices come from the Manager; the core validates their task IDs against the failed tasks and affected descendants.

GOAT has two packages. `@goatmr/core` is a TypeScript/Node ESM library with no OpenCode dependency. `@goatmr/opencode` is its native host adapter. The core decides what work is ready; the adapter controls access to models, tools and files. OpenCode is the only production adapter in this beta.

## Core and host responsibilities

| Portable core | OpenCode adapter |
|---|---|
| Preserves the instruction, resolves Manager-selected tiers to configured model references and validates the task graph. | Runs the configured Manager, discovers workspace files, checks native permissions and binds each child session to its model and tools. |
| Schedules ready Workers, integrates in-memory snapshots and shares a `RoleBudget`. | Runs and interrupts child sessions, accounts for requests and materializes staged files. |
| Matches audit verdicts to evidence and selects tasks for bounded rework. | Runs protected checks, requests apply permission, detects conflicts, writes verified files and returns a receipt. |

## Execution host contract

`decideTask` produces a plan; it cannot grant permission. [`executePlan`](../packages/core/src/execution.ts) runs a ready plan through an `ExecutionHost` bound to authorized work. At each model transport boundary, the host calls `reserve()` to account for the request. An explicit signed-owner request policy can constrain a run; GOAT supplies no default request, cumulative-token or total-time ceiling. Observed token usage is not a billing cap. Native compaction owns the model context window; archived broker records are retained separately for result reconciliation.

`runWorker` receives a model, tier, prompt, attempt and scope. It returns only after integrating accepted edits, so successors can read them. `audit` receives an evidence packet and a separate model; the host enforces read-only access. The [in-memory host test](../packages/core/test/portability.test.ts) exercises this contract without starting OpenCode or contacting a provider.

If the host cannot enforce authorization, tool restrictions, accounting or cancellation, a null host yields `unsupported_execution`. Missing required model or tool capabilities also stop dispatch. If a task requires a verifier and none is available, the result is `unsupported_verification`.

## OpenCode integration

The adapter exposes [server, TUI and RPC parts](https://opencode.ai/docs/build/plugins) through one npm package. The TUI calls typed server RPCs for model discovery and configuration. `getConfig` and `setConfig` return `{ config: GoatConfig }`.

Fresh plugin storage defaults to OFF and Standard. Enabling GOAT does not start a task. On OpenCode 2.4.2, role selections, mode and activation persist across workspaces that load GOAT against the same host database. Provider authentication, model sessions and native permissions stay with OpenCode.

See [orchestration](orchestration.md) for planning and scheduling, and [verification](verification.md) for the boundary between a staged result and a checkout write.
