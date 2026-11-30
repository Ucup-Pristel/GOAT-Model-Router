# TASK RUST-001 — Edulib Backend Migration Discovery

## Objective

Prepare a complete migration of Edulib's Node.js/Express backend to a standalone Rust backend using the installed rust-anything MCP and its official whole-app migration workflow.

This task also serves as a real-world stress test of GOAT Model Router.

## Target Architecture

- Frontend: Existing React + Vite, unchanged.
- Backend: Rust + Axum + Tokio.
- Database: Existing PostgreSQL architecture.
- Object storage: Cloudflare R2.
- Reverse proxy: Nginx.
- Deployment: Docker Compose.

Primary goals:

- Reduce backend CPU consumption.
- Reduce backend memory consumption.
- Improve performance under concurrent workloads on a Shared CPU VPS.
- Establish a maintainable, reliable long-term backend architecture.
- Preserve existing application behavior and user data.

## Execution Instructions

1. Verify the current repository, branch, working tree, and installed tooling.

2. Verify that GOAT is enabled and that the selected Worker can actually access the rust-anything MCP tools.

3. Read the repository's AGENTS.md and the rust-anything whole-app migration skill.

4. Use rust-anything's official whole-app analysis workflow, equivalent to:

   `rust-anything analyze . --whole-app`

   Scope the analysis to the backend. Inspect frontend consumers only when necessary to understand API compatibility.

5. Use CodeGraph where helpful to understand dependencies and execution paths.

6. Identify:
   - Backend entry points.
   - Migration units and dependency order.
   - Existing HTTP API contracts.
   - Suitable Rust dependency replacements.
   - Authentication and authorization requirements.
   - PostgreSQL compatibility.
   - Cloudflare R2 and email integration requirements.
   - Docker and infrastructure compatibility.
   - Existing regression tests.
   - Missing behavioral test coverage.
   - Potential migration blockers.

7. Determine how rust-anything's record, front-door, wire, replay, gate, and lift workflow can be applied to this backend.

8. Identify how to establish a safe, reproducible behavioral and performance baseline using synthetic data and isolated services.

Prefer the existing rust-anything workflow over inventing a separate migration framework.

## GOAT Routing Policy

Allow GOAT Manager to select the appropriate Worker tier according to task complexity.

Do not hardcode a Worker tier or bypass GOAT merely for convenience.

The Auditor must independently evaluate the result against the original requirements.

If MCP access or verified execution is unavailable through the selected Worker, report this as a GOAT integration finding. Do not silently bypass the orchestration system.

## Safety and Scope

- Discovery and analysis only.
- Do not rewrite application source code yet.
- Do not modify the React frontend.
- Do not change database schemas.
- Do not access production databases.
- Do not use production R2, email, OAuth, or authentication credentials.
- Do not disclose local environment secrets.
- Do not deploy anything.
- Do not commit, push, or merge.
- Do not modify GOAT's own source code.
- Keep generated analysis artifacts isolated and reviewable.

## Required Deliverables

Provide a concise report containing:

1. Current backend architecture.
2. rust-anything analysis results.
3. Proposed migration units and dependency order.
4. Recommended Rust dependencies.
5. Compatibility risks and blockers.
6. Required test environment.
7. Recommended next executable migration step.
8. Evidence of actual rust-anything MCP invocation.
9. GOAT routing, Worker selection, Auditor verdict, and execution limitations, where observable.
10. Files created or modified, if any.

Do not invent successful tool calls, routing decisions, audit results, or performance measurements.

Stop after completing discovery and independent audit. Wait for the Project Owner's approval before beginning implementation.
