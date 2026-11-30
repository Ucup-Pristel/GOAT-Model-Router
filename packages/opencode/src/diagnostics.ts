import { digest, type TaskDecisionResult } from "@goatmr/core"
import { PlanStructureError } from "./manager-plan.js"

export function readinessDetails(plan: TaskDecisionResult) {
  return {readiness:plan.readiness,
    reviewReasons:[...new Set(plan.scopeFindings.filter(f => f.severity === "review").map(f => f.code))],
    scopeFindings:plan.scopeFindings.map(f => ({code:f.code,severity:f.severity,...(f.taskId && {taskId:f.taskId}),evidenceSha256:digest(f.evidence)})),
    selections:plan.decisions.map(d => ({taskId:d.taskId,tier:d.tier,model:d.model,decisionSource:d.decisionSource,justification:d.reasons[0]}))}
}

// No arbitrary exception messages, stack traces, prompts, tool arguments or
// provider bodies in diagnostics. The fingerprint correlates local failures.
export function failureDetails(error: unknown, phase: string, signal?: AbortSignal) {
  const message = error instanceof Error ? error.message : String(error)
  const native = error instanceof Error ? error.cause as {type?:string;status?:number}|undefined : undefined
  const code = signal?.aborted ? signal.reason?.name === "TimeoutError" ? "GOAT_TIMEOUT" : "GOAT_CANCELLED" :
    message === "Review cancelled" ? "GOAT_CANCELLED" :
    error instanceof PlanStructureError ? "GOAT_INVALID_MANAGER_PLAN" :
    /Workspace changed during (?:review|approval)|Parent policy or assignment changed/.test(message) ? "GOAT_STALE_SCOPE" :
    native?.type==="provider.free-limit" || /insufficient_quota|quota (?:exceeded|exhausted)|usage limit (?:has been )?reached|exceeded your current quota/i.test(message) ? "GOAT_PROVIDER_QUOTA" :
    /(?:invalid|failed to read) .*stream|stream (?:failed|interrupted|closed)/i.test(message) ? "GOAT_PROVIDER_STREAM" :
    native?.status===429 ? "GOAT_PROVIDER_RATE_LIMIT" :
    /protected/i.test(message) ? "GOAT_PROTECTED_INPUT" :
    /permission|authorization|capability|outside|denied|rejected/i.test(message) ? "GOAT_PERMISSION_DENIED" :
    /unavailable|missing|incompatible/i.test(message) ? "GOAT_UNAVAILABLE" :
    /budget|limit/i.test(message) ? "GOAT_BUDGET_EXHAUSTED" : "GOAT_EXECUTION_FAILED"
  const descriptions: Record<string,string> = {
    GOAT_TIMEOUT:"The execution deadline was reached.",GOAT_CANCELLED:"The caller or GOAT policy cancelled execution.",
    GOAT_PROVIDER_QUOTA:"The provider reports an exhausted usage allowance.",
    GOAT_PROVIDER_STREAM:"The provider stream could not be read.",
    GOAT_INVALID_MANAGER_PLAN:"The Manager's planning response was received but failed structural validation; see planIssues for task index, field and problem.",
    GOAT_PROVIDER_RATE_LIMIT:"The provider rate-limited the request; exhausted quota was not established.",
    GOAT_STALE_SCOPE:"The reviewed scope or parent policy changed. A new scope must be validated.",
    GOAT_PROTECTED_INPUT:"A write or check entrypoint conflicts with protected verification or policy input.",
    GOAT_PERMISSION_DENIED:"An operation is outside its approved capability or was rejected.",
    GOAT_UNAVAILABLE:"A required model, tool, input or execution prerequisite is unavailable.",
    GOAT_BUDGET_EXHAUSTED:"An explicit owner policy or host resource-safety limit was reached.",
    GOAT_EXECUTION_FAILED:"Execution failed in the recorded phase; correlate the error fingerprint with local host diagnostics.",
  }
  return {phase,code,message:descriptions[code],errorType:error instanceof Error && ["Error","AbortError","TimeoutError"].includes(error.name) ? error.name : "Error",
    errorSha256:digest(message),...(Number.isInteger(native?.status) && {httpStatus:native!.status}),
    ...(signal?.aborted && {stopReason:code === "GOAT_TIMEOUT" ? "deadline" : "cancellation"})}
}

// Preserve established private-profile receipts only for known, data-free
// errors. Unknown provider/tool messages are never forwarded.
export function failureReason(error:unknown, code:string) {
  const message = error instanceof Error ? error.message : ""
  if (["needs_review","Missing or non-independent role assignment","File tool result not confirmed by broker",
    "Invalid owner signature","Invalid source session or execution depth","Session profile mismatch"].includes(message) || /^Missing model assignment for L[123]$/.test(message)) return message
  if (/^(?:Invalid signed schedule|Invalid scope or dependency|Signed schedule has a dependency cycle|Write\/write conflict|Read\/write conflict)/.test(message)) return "Invalid scope or dependency conflict"
  return code
}
