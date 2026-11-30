import { workspacePlan } from "../src/workspace.js"
import { parseManagerPlan } from "../src/manager-plan.js"

export function atomicPlan(objective: string) {
  return {objective,readOnly:false,dependsOn:[],constraints:[],deliverables:[objective],criteria:[objective]}
}

// Supply the two Manager responses for isolated path/snapshot checks.
export function scopeFixture(root: string, instruction: string, proposal: {
  tasks: {objective?:string; read:string[]; write:string[]; dependsOn?:string[]}[]
  verification?: Parameters<typeof workspacePlan>[2]["verification"]; tests?: string[]
}, expires?: number) {
  const tasks = proposal.tasks.map(t=>({...t,objective:t.objective ?? instruction,analysis:{
    tier:"L1" as const, complexity:"simple" as const,risk:"low" as const,contextNeed:"minimal" as const,
    reasons:["Fixture decision"],uncertainty:[],
  }}))
  const plan = parseManagerPlan(JSON.stringify({tasks:tasks.map(t=>atomicPlan(t.objective))}),"standard",instruction)
  return workspacePlan(root,instruction,{...proposal,tasks},plan,"standard",expires)
}
