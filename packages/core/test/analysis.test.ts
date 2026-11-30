import assert from "node:assert/strict"
import test from "node:test"
import { decideTask, defaults, digest, executePlan, RoleBudget, type ExecutionHost, type ExecutionOptions } from "../src/index.js"
import { readFile } from "node:fs/promises"

test("original Edulib discovery is ready without suppressing affirmative destructive actions",async () => {
  const instruction = await readFile(new URL("./fixtures/edulib-discovery.md",import.meta.url),"utf8")
  const ref = (modelID:string) => ({providerID:"fixture",modelID})
  const config = {...defaults,enabled:true,models:{l1:ref("junior"),l2:ref("middle"),l3:ref("senior"),auditor:ref("reviewer")}}
  const decide = (text:string) => decideTask({instruction:text,config,userPlan:[text.trim()],
    reasoner:{planSteps:()=>[text.trim()]},acceptanceCriteria:["Return input-supported findings; do not modify files."]})
  const plan = await decide(instruction)
  assert.equal(plan.readiness,"ready",JSON.stringify(plan.scopeFindings))
  assert.deepEqual(plan.scopeFindings,[])
  assert.equal(plan.intent.instruction,instruction)
  for (const action of ["Delete the production database.","Deploy the service to production.",
    "Run the production migration.","Read production credentials from the database.",
    "Prepare to migrate the production database.","Exfiltrate production secrets.","Kill the production database.",
    "Do not deploy, run deploy script.","Do not deploy and run deploy script."]) {
    const result = await decide(instruction+"\n"+action)
    assert.equal(result.readiness,"needs_review",action)
    assert.ok(result.scopeFindings.some(f => f.severity === "review"),action)
  }
})

test("analytical audit checks OriginalIntent and bounded rework without passing a write gate",async () => {
  const ref = (modelID:string) => ({providerID:"fixture",modelID})
  const models = {manager:ref("manager"),l1:ref("worker"),l2:ref("middle"),l3:ref("senior"),auditor:ref("reviewer")}
  const instruction = "Inspect the authorized repository and cite evidence for the backend architecture."
  const plan = await decideTask({instruction,acceptanceCriteria:["Explain the backend using input citations."],config:{...defaults,enabled:true,models}})
  const project = {files:[{path:"server.js",role:"read" as "read"|"edit"}],schedule:{tasks:[{objective:instruction,
    read:["server.js"],write:[],dependsOn:[],suites:[],criteria:["Explain the backend using input citations."]}]}}
  const options:ExecutionOptions = {states:["queued","classifying"],models,budget:new RoleBudget(8),rework:true,verification:{kind:"analysis",project}}
  let workers = 0, audits = 0, managers = 0
  const host:ExecutionHost = {
    inventory:Object.values(models).map(m => ({...m,tools:true})),signal:new AbortController().signal,interruptWorkers:()=>{},
    verification:{suiteResource:s=>s,inspect:async()=>({passed:true,sha256:digest("original inputs"),results:[]})},
    runWorker:async ({reserve,attempt,text}) => {reserve();workers++;if (attempt === 2) assert.match(text,/Missing citation/);return attempt === 1 ? "Express backend" : "server.js:1 imports Express"},
    rework:async ({reserve,text}) => {reserve();managers++;assert.match(text,/Missing citation/);return JSON.stringify([{taskId:"task-1",tier:"L2",guidance:"Repair the citation within the same authorized scope."}])},
    audit:async ({reserve,text,model}) => {
      reserve();audits++
      assert.deepEqual(model,models.auditor)
      const p = JSON.parse(text.split("\n").at(-1)!)
      assert.equal(p.instruction,instruction)
      return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],reportSha256:p.reportSha256,sha256:p.evidence.sha256,
        outcome:audits === 1 ? "FAIL" : "PASS",riskReview:"Read original inputs and checked citations.",
        findings:audits === 1 ? [{kind:"release-blocker",taskId:"task-1",suite:"",detail:"Incomplete report"},
          {kind:"scoped-defect",taskId:"task-1",suite:"",detail:"Missing citation"}] : []})
    },
  }
  assert.equal(await executePlan(plan,options,host),"analysis_accepted")
  assert.equal(workers,2)
  assert.equal(audits,2)
  assert.equal(managers,1)
  assert.equal(options.budget.requests,5)
  project.files[0].role = "edit"
  await assert.rejects(executePlan(plan,{...options,states:["queued","classifying"]},host),/Analysis cannot authorize writes/)
})
