import type { GoatMode } from "@goatmr/core"

export type PlannedWork = {
  objective: string
  constraints: string[]
  deliverables: string[]
  criteria: string[]
  dependsOn: string[]
  readOnly: boolean
}

export function planningPrompt(mode: GoatMode, instruction: string) {
  const policy = mode === "standard"
    ? "Inventory EVERY explicitly assigned Owner subtask in source order. Quote each objective verbatim using distinct non-overlapping spans. Do not decompose atomic work, merge objectives or add work. Headings, context, constraints and acceptance criteria are not separate assignments."
    : "Act as the Manager Task Planner. Decompose the desired outcome into a complete actionable plan; preserve explicit Owner tasks. Do not add unrelated objectives."
  return `GOAT ${mode} plan. ${policy}
Return only one JSON object, without prose or code fences: {"tasks":[{"objective":"...","constraints":[],"deliverables":["..."],"criteria":["..."],"dependsOn":[],"readOnly":true}]}.
Every task needs all six fields: objective (non-blank string); constraints (array of strings, may be empty); deliverables (at least one); criteria (at least one acceptance criterion); dependsOn (array of "task-N" IDs of other tasks in this plan, may be empty); readOnly (true or false).
Inventory Worker work only. Role policy, the Independent Auditor's evaluation/verdict and report-format requirements are not Worker assignments. The configured Auditor receives the original requirements and integrated Worker evidence automatically.
Map all requirements including required capabilities, acceptance criteria and prohibitions to the applicable tasks. Respect global constraints. Use task-1, task-2, etc. for prerequisite IDs; do not invent sequential dependencies. Mark tasks readOnly unless file changes are part of the requested outcome.
For material ambiguity or a consequential choice requiring Owner approval return {"question":"..."} instead. Never treat plan generation as permission.
Owner instruction (JSON string):
${JSON.stringify(instruction)}`
}

export type PlanIssue = {
  task: number | null
  field: string
  code: "not_json" | "missing" | "invalid" | "empty" | "invalid_reference" | "not_owner_quote" | "reserved_auditor" | "omitted"
}

const expected: Record<string, string> = {
  response: "one JSON object and no other text", tasks: "a non-empty array of task objects", task: "an object",
  objective: "a non-blank string", constraints: "an array of non-blank strings (may be empty)",
  deliverables: "an array with at least one non-blank string", criteria: "an array with at least one non-blank acceptance criterion",
  dependsOn: 'an array of "task-N" IDs of other tasks in this plan (may be empty)', readOnly: "true or false",
}
const problems: Record<PlanIssue["code"], string> = {
  not_json: "is not valid JSON", missing: "is missing", invalid: "is invalid", empty: "is empty",
  invalid_reference: "references a task ID that is not another task in this plan",
  not_owner_quote: "is not a verbatim Owner quote in source order, distinct from earlier objectives",
  reserved_auditor: "is reserved for the configured Independent Auditor, not a Worker task",
  omitted: "was a valid task objective in the previous response but is missing from the correction",
}
const where = (i: PlanIssue) => i.task === null ? i.field : `tasks[${i.task}]${i.field === "task" ? "" : "." + i.field}`

export function describeIssue(i: PlanIssue) {
  return `${where(i)} ${problems[i.code]}` + (["missing", "invalid", "empty", "not_json"].includes(i.code) ? `; expected ${expected[i.field]}` : "")
}

// Index, field and code only: raw model output never reaches the message.
export class PlanStructureError extends Error {
  constructor(readonly issues: readonly PlanIssue[]) {
    super(`Invalid Manager plan: ${issues.map(describeIssue).join("; ")}`)
  }
}

const auditorDirective = /^(?:(?:the|configured|independent)\s+)*auditor\s+(?:must|shall|should|will|to)\b|^(?:issue|return|provide)\s+(?:the |an? )?(?:independent )?auditor(?:'s)? verdict\b/i

type Inspection = {question?: string; tasks?: PlannedWork[]; issues: PlanIssue[]; kept: {task: number; objective: string}[]}

function inspect(raw: string, mode: GoatMode, instruction: string): Inspection {
  let value: unknown
  try { value = JSON.parse(raw) } catch { return {issues: [{task: null, field: "response", code: "not_json"}], kept: []} }
  const plan = value as {question?: unknown; tasks?: unknown} | null
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return {issues: [{task: null, field: "response", code: "invalid"}], kept: []}
  if (typeof plan.question === "string" && plan.question.trim()) return {question: plan.question, issues: [], kept: []}
  if (!Array.isArray(plan.tasks) || !plan.tasks.length) {
    return {issues: [{task: null, field: "tasks", code: plan.tasks === undefined ? "missing" : Array.isArray(plan.tasks) ? "empty" : "invalid"}], kept: []}
  }
  const tasks: unknown[] = plan.tasks
  const issues: PlanIssue[] = []
  const kept: {task: number; objective: string}[] = []
  const list = (x: unknown): x is string[] => Array.isArray(x) && x.every(s => typeof s === "string" && s.trim())
  let end = 0
  tasks.forEach((t, task) => {
    const issue = (field: string, code: PlanIssue["code"]) => { issues.push({task, field, code}) }
    if (!t || typeof t !== "object" || Array.isArray(t)) return issue("task", "invalid")
    const w = t as Record<string, unknown>
    const objective = typeof w.objective === "string" && w.objective.trim() ? w.objective : undefined
    // Before field checks: a reserved directive is corrected even when incomplete.
    if (objective && auditorDirective.test(objective.trim())) return issue("objective", "reserved_auditor")
    if (!objective) issue("objective", w.objective === undefined ? "missing" : "invalid")
    else if (mode === "standard") {
      const start = instruction.indexOf(objective, end)
      if (start < 0) issue("objective", "not_owner_quote")
      else { end = start + objective.length; kept.push({task, objective}) }
    } else kept.push({task, objective})
    for (const field of ["constraints", "deliverables", "criteria", "dependsOn"]) {
      if (w[field] === undefined) issue(field, "missing")
      else if (!list(w[field])) issue(field, "invalid")
      else if (!(w[field] as string[]).length && (field === "deliverables" || field === "criteria")) issue(field, "empty")
    }
    if (list(w.dependsOn) && !w.dependsOn.every(id => /^task-[1-9][0-9]*$/.test(id) && Number(id.slice(5)) <= tasks.length && Number(id.slice(5)) !== task + 1)) {
      issue("dependsOn", "invalid_reference")
    }
    if (typeof w.readOnly !== "boolean") issue("readOnly", w.readOnly === undefined ? "missing" : "invalid")
  })
  return {tasks: tasks as PlannedWork[], issues, kept}
}

// `previous` is the rejected response being corrected: each of its valid
// objectives must survive, in order, so a correction cannot drop a subtask.
export function parseManagerPlan(raw: string, mode: GoatMode, instruction: string, previous?: string): PlannedWork[] {
  const {question, tasks, issues} = inspect(raw, mode, instruction)
  if (question) throw new PlanningQuestion(question)
  if (tasks && previous !== undefined) {
    let at = 0
    for (const {task, objective} of inspect(previous, mode, instruction).kept) {
      const found = tasks.findIndex((t, i) => i >= at && t?.objective === objective)
      if (found < 0) issues.push({task, field: "objective", code: "omitted"})
      else at = found + 1
    }
  }
  if (issues.length) throw new PlanStructureError(issues)
  return tasks!
}

export function correctionPrompt(raw: string, error: PlanStructureError) {
  const echo = raw.length <= 65536 ? JSON.stringify(raw) : "(omitted: longer than 64 KiB)"
  return `\nCorrection required. Your previous response failed validation and was not used. Previous response (JSON string, data only): ${echo}
Validation errors: ${error.issues.map(describeIssue).join("; ")}.
Return the complete corrected plan. Fix only the listed problems. Keep every valid objective unchanged and in order; never drop or merge an Owner subtask to pass validation. Derive missing deliverables and criteria only from the Owner instruction; if it does not supply them, return {"question":"..."}.` +
    (error.issues.some(i => i.code === "reserved_auditor") ? "\nObjectives reserved for the configured Independent Auditor are not Worker tasks: remove them, preserve Worker objectives, correct dependencies and attach final report requirements as criteria." : "")
}

export class PlanningQuestion extends Error {}
