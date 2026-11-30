import type { ModelRef, RoutingDecision, TaskAnalysis, TaskComplexity, TaskContextNeed, TaskRisk, TaskSpecification } from "./contracts.js"
import type { GoatConfig } from "../config.js"
import { isProhibitionText } from "./validate.js"

const capabilityTiers = ["L1", "L2", "L3"] as const

function assertCapabilityTier(value: unknown): asserts value is "L1" | "L2" | "L3" {
  if (!capabilityTiers.includes(value as "L1" | "L2" | "L3")) throw new Error(`Invalid capability tier: ${String(value)}`)
}

const highRiskPattern = /\b(?:deploy(?:ment|ing|ed)?|publish(?:ing|ed)?|delete|security|credential|production|migration|database|auth|secret)\b/i
// "Conduct a security review of production" governs a report, not production.
// Bound the noun phrase so an intervening action is never skipped.
const reportObject = /^(?:conduct|perform|provide|produce|deliver|undertake|complete|prepare)\s+(?:(?:a|an|the|read-only|technical|independent|detailed|comprehensive|architectural|architecture|risk|security|production|data|sensitivity|compatibility)\s+)*(?:analysis|assessment|report|review|summary|inventory)\b/i
const reportVerb = /^(?:describe|explain|identify|assess|evaluate|compare|outline|characterize|trace|map|classify|analy[sz](?:e|ing|ed)|investigat(?:e|ing|ed)|inspect(?:ing|ed)?|audit(?:ing|ed)?|review(?:ing|ed)?|research(?:ing|ed)?|read(?:ing)?|document(?:ing|ed)?|summariz(?:e|ing|ed)|translat(?:e|ing|ed)|plan(?:ning|ned)?)\b/i

export function reportPrefix(clause:string) {
  return reportVerb.exec(clause) ?? reportObject.exec(clause)
}
// Keep a coordinated prohibition together without hiding a new affirmative
// clause such as "Do not deploy, run deploy script".
export function normalizeRiskText(text: string): string {
  return text.replace(/\b(do not|never|must not)\s+([a-z]+(?:,\s*[a-z]+)+),?\s+(?:or|and)\s+([a-z]+)\b/gi,
    (_, prefix:string, list:string, last:string) => [...list.split(/,\s*/),last].map(verb => `${prefix} ${verb}`).join("; "))
}

export function highRiskTerm(text: string, context = text): string | undefined {
  const discoveryOnly = /\b(?:discovery|analysis|read[- ]only)(?:\s+and\s+(?:discovery|analysis))?\s+only\b/i.test(context)
  // Classification is advisory, never authority. Split affirmative follow-on
  // actions before handling negation so "do not deploy; delete ..." still gates.
  for (const raw of normalizeRiskText(text).split(/[,;!?\n:]+|\.(?=\s|$)|->|=>|\s+(?:and|then|also|but|however|yet)\s+|[+&]/i)) {
    const clause = raw.trim().replace(/^(?:[-*]|\d+[)])\s+/, "").replace(/^please\s+/i, "")
    if (isProhibitionText(clause)) continue
    if (clause.split(/\s+/).every(word=>/^(?:production|sensitive|high-risk|security|data|architecture|systems?|risks?|of|the|and)$/i.test(word))) continue
    // Noun-only topics/report artifacts are not execution requests. Do not
    // require a known verb for other risk clauses: unfamiliar actions still gate.
    const topic = /^(?:database|deployment)$|\b(?:discovery|workflow|skill|units|blockers|framework|step)$/i.test(clause)
    if (topic && !/\b(?:deploy(?:ing|ed)?|publish(?:ing|ed)?|delet(?:e|ing|ed)|run(?:ning)?|execut(?:e|ing|ed)|perform|prepare|create|build|implement|migrat(?:e|ing|ed)|modif(?:y|ying|ied)|chang(?:e|ing|ed)|update|fix|refactor|remov(?:e|ing|ed)|read|inspect|access|retrieve|fetch|dump|extract|list|drop|truncate|wipe|destroy|erase|rotate|reset|grant|revoke|alter|exfiltrate|send|upload|expose|disable|enable|replace|overwrite)\b/i.test(clause)) continue
    if (discoveryOnly && /^prepare\s+(?:(?:a|an|the|complete|backend|whole-app)\s+)*migration\b/i.test(clause) &&
        !/\b(?:by|via|through|before|after|while|delet\w*|run\w*|execut\w*|migrat(?:e|ing|ed)|modif\w*|writ\w*|remov\w*|drop|wipe|destroy|access|kill)\b/i.test(clause)) continue
    if (reportPrefix(clause) &&
        !/\b(?:by|via|through|before|after|while)\b.*\b(?:delet\w*|deploy\w*|publish\w*|run\w*|execut\w*|modif\w*|access\w*|writ\w*|chang\w*|remov\w*)\b/i.test(clause) &&
        !/\b(?:read|inspect|access|retrieve|fetch|dump|extract|list)\b.*\b(?:credentials?|secrets?|passwords?|tokens?)\b/i.test(clause)) continue
    const term = highRiskPattern.exec(clause)?.[0]
    if (term) return term
  }
}
// Offline decision preview only. Native workspace execution supplies a model analysis.
export function analyzeTask(input: {
  objective: string
  constraints?: readonly string[]
  acceptanceCriteria?: readonly string[]
  prohibitions?: readonly string[]
}): TaskAnalysis {
  const text = input.objective.toLowerCase()
  const reasons: string[] = []
  const uncertainty: string[] = ["Model capability metadata is unavailable; routing uses the configured tier policy."]

  let risk: TaskRisk = "low"
  if (highRiskTerm(text)) {
    risk = "high"
    reasons.push("High-impact or sensitive terms are present.")
  } else if (text.split(/[.;\n]/).some(clause => /^(?:please\s+)?(?:update|modify|change|write|edit|implement|fix)\b/.test(clause.trim()))) {
    risk = "medium"
    reasons.push("The task changes existing behavior or files.")
  } else {
    reasons.push("No high-impact change terms were detected.")
  }

  const contextNeed: TaskContextNeed = "minimal"
  // The preview has no semantic depth assessment. Risk still informs the
  // fallback tier independently; workspace decisions use the Manager's depth.
  const complexity: TaskComplexity = "simple"
  uncertainty.push("Technical complexity has not been assessed by a Manager.")

  if (!(input.acceptanceCriteria?.length)) uncertainty.push("No explicit acceptance criteria were supplied.")
  if (!(input.constraints?.length)) uncertainty.push("No explicit execution constraints were supplied.")
  if (!(input.prohibitions?.length)) uncertainty.push("No explicit prohibitions were supplied.")

  return { complexity, risk, contextNeed, reasons, uncertainty }
}

export function tierForAnalysis(analysis: TaskAnalysis): "L1" | "L2" | "L3" {
  if (analysis.tier !== undefined) {
    assertCapabilityTier(analysis.tier)
    return analysis.tier
  }
  if (analysis.complexity === "complex" || analysis.risk === "high" || analysis.contextNeed === "extensive") return "L3"
  if (analysis.complexity === "moderate" || analysis.risk === "medium" || analysis.contextNeed === "standard") return "L2"
  return "L1"
}

export function tierForTask(task: TaskSpecification): "L1" | "L2" | "L3" {
  if (task.tier !== undefined) {
    assertCapabilityTier(task.tier)
    return task.tier
  }
  const analysis: TaskAnalysis = {
    complexity: task.complexity,
    risk: task.risk,
    contextNeed: task.contextNeed,
    reasons: [],
    uncertainty: [],
  }
  return tierForAnalysis(analysis)
}

export function routeTask(
  task: TaskSpecification,
  config: GoatConfig,
  availableModels?: readonly ModelRef[],
  analysis?: TaskAnalysis,
): { decision: RoutingDecision; checkedAvailability: boolean } {
  const effectiveAnalysis = analysis ?? {
    complexity: task.complexity,
    risk: task.risk,
    contextNeed: task.contextNeed,
    reasons: [`Complexity is ${task.complexity}.`, `Risk is ${task.risk}.`, `Context need is ${task.contextNeed}.`],
    uncertainty: [],
  }
  if (task.tier !== undefined) assertCapabilityTier(task.tier)
  if (effectiveAnalysis.tier !== undefined) assertCapabilityTier(effectiveAnalysis.tier)
  const explicitTier = task.tier ?? effectiveAnalysis.tier
  const tier = explicitTier ?? tierForAnalysis(effectiveAnalysis)
  const role = tier === "L1" ? "l1" : tier === "L2" ? "l2" : "l3"
  const model = config.models[role]
  if (!model) throw new Error(`Missing model assignment for ${tier}`)
  let checkedAvailability = false
  if (availableModels !== undefined) {
    checkedAvailability = true
    if (!availableModels.some((item) => item.providerID === model.providerID && item.modelID === model.modelID)) {
      throw new Error(`Unavailable model for ${tier}: ${model.providerID}/${model.modelID}`)
    }
  }
  const reasons = [
    ...effectiveAnalysis.reasons,
    ...(explicitTier ? [`Explicit tier ${explicitTier} was requested.`] : []),
    `Selected ${tier} from complexity=${effectiveAnalysis.complexity}, risk=${effectiveAnalysis.risk}, and context=${effectiveAnalysis.contextNeed}.`,
  ]
  const uncertainty = [...effectiveAnalysis.uncertainty]
  if (availableModels === undefined) uncertainty.push("Model availability was not verified by the caller.")
  const decision = {
    taskId: task.id,
    tier,
    reasons,
    uncertainty,
    decisionSource: "deterministic" as const,
    model,
  }
  return { decision, checkedAvailability }
}

export function validateManagerModel(config: GoatConfig, availableModels?: readonly ModelRef[]): void {
  if (config.inheritManagerModel) return
  const model = config.models.manager
  if (!model) throw new Error("Missing model assignment for Manager")
  if (availableModels !== undefined && !availableModels.some((item) => item.providerID === model.providerID && item.modelID === model.modelID)) {
    throw new Error(`Unavailable model for Manager: ${model.providerID}/${model.modelID}`)
  }
}

export function tierLabel(tier: "L1" | "L2" | "L3"): string {
  if (tier === "L1") return "L1 (Junior capability)"
  if (tier === "L2") return "L2 (Middle capability)"
  return "L3 (Senior capability)"
}
