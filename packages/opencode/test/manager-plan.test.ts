import assert from "node:assert/strict"
import test from "node:test"
import { correctionPrompt, parseManagerPlan, planningPrompt, PlanningQuestion, PlanStructureError } from "../src/manager-plan.js"
import { failureDetails } from "../src/diagnostics.js"

const first = "Inventory the backend routes."
const second = "Summarize the authentication flow."
const duty = "The Auditor must independently evaluate the result against the original requirements."
const owner = `${first}\n${second}\n${duty}`
const work = (objective: string, overrides: Record<string, unknown> = {}) =>
  ({objective, constraints: [], deliverables: ["Report"], criteria: ["Cites files"], dependsOn: [], readOnly: true, ...overrides})
const plan = (...tasks: unknown[]) => JSON.stringify({tasks})
function issues(raw: string, mode: "standard" | "resink" = "standard", previous?: string) {
  try { parseManagerPlan(raw, mode, owner, previous) } catch (error) {
    assert.ok(error instanceof PlanStructureError, String(error))
    return error.issues.map(i => [i.task, i.field, i.code])
  }
  assert.fail("plan accepted")
}

test("structural failures carry task index, field and code", () => {
  assert.deepEqual(issues(plan(work(first), work(second, {criteria: []}))), [[1, "criteria", "empty"]])
  assert.deepEqual(issues(plan(work(first, {deliverables: []}))), [[0, "deliverables", "empty"]])
  assert.deepEqual(issues(plan(work(first, {readOnly: undefined}))), [[0, "readOnly", "missing"]])
  assert.deepEqual(issues(plan(work(first, {readOnly: "true"}))), [[0, "readOnly", "invalid"]])
  assert.deepEqual(issues(plan(work(first, {constraints: null, criteria: "Cites files", deliverables: [""], dependsOn: [1]}))),
    [[0, "constraints", "invalid"], [0, "deliverables", "invalid"], [0, "criteria", "invalid"], [0, "dependsOn", "invalid"]])
  assert.deepEqual(issues(plan(work(first, {dependsOn: ["task-1"]}), work(second, {dependsOn: ["task-3"]}))),
    [[0, "dependsOn", "invalid_reference"], [1, "dependsOn", "invalid_reference"]])
  assert.deepEqual(issues(plan(work("Rewrite everything."))), [[0, "objective", "not_owner_quote"]])
  assert.deepEqual(issues("```json\n{}\n```"), [[null, "response", "not_json"]])
  assert.deepEqual(issues(JSON.stringify({tasks: []})), [[null, "tasks", "empty"]])
  assert.deepEqual(issues(plan(null)), [[0, "task", "invalid"]])
  // Resink objectives are generated, not quoted; all other fields still apply.
  assert.deepEqual(issues(plan(work("Rewrite everything.", {criteria: []})), "resink"), [[0, "criteria", "empty"]])
  assert.throws(() => parseManagerPlan(JSON.stringify({question: "Which backend?"}), "standard", owner), PlanningQuestion)
  assert.equal(parseManagerPlan(plan(work(first), work(second, {dependsOn: ["task-1"]})), "standard", owner).length, 2)
})

test("a misplaced Auditor directive is identified before its incomplete fields", () => {
  assert.deepEqual(issues(plan(work(first), {objective: duty, criteria: [], deliverables: []})), [[1, "objective", "reserved_auditor"]])
  assert.deepEqual(issues(plan(work(first), {objective: duty})), [[1, "objective", "reserved_auditor"]])
})

test("a correction must keep every valid objective of the rejected response in order", () => {
  const rejected = plan(work(first), work(second, {criteria: []}))
  assert.deepEqual(issues(plan(work(first, {criteria: []})), "standard", rejected), [[0, "criteria", "empty"], [1, "objective", "omitted"]])
  assert.deepEqual(issues(plan(work(second)), "standard", rejected), [[0, "objective", "omitted"]])
  const corrected = parseManagerPlan(plan(work(first), work(second)), "standard", owner, rejected)
  assert.deepEqual(corrected.map(t => t.objective), [first, second])
  // Removing a reserved Auditor directive is the requested correction, not an omission.
  assert.equal(parseManagerPlan(plan(work(first)), "standard", owner, plan(work(first), {objective: duty})).length, 1)
})

test("correction feedback and diagnostics name the structure without copying content into diagnostics", () => {
  const secret = "SYNTHETIC_SECRET_VALUE"
  let error: unknown
  try { parseManagerPlan(plan(work(first, {criteria: [], constraints: [secret]})), "standard", owner) } catch (e) { error = e }
  assert.ok(error instanceof PlanStructureError)
  assert.equal(error.message, "Invalid Manager plan: tasks[0].criteria is empty; expected an array with at least one non-blank acceptance criterion")
  const d = failureDetails(error, "planning")
  assert.equal(d.code, "GOAT_INVALID_MANAGER_PLAN")
  assert.doesNotMatch(JSON.stringify(d), new RegExp(secret))
  const feedback = correctionPrompt(plan(work(first, {criteria: []})), error)
  assert.match(feedback, /tasks\[0\]\.criteria is empty/)
  assert.match(feedback, /never drop or merge an Owner subtask/)
  assert.match(feedback, /return \{"question"/)
  assert.equal(failureDetails(Error("Failed to read provider stream"), "planning").code, "GOAT_PROVIDER_STREAM")
  assert.match(planningPrompt("standard", owner), /criteria \(at least one acceptance criterion\)/)
})
