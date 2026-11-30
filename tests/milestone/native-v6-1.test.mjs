import assert from "node:assert/strict"
import test from "node:test"
import { defaults } from "@goatmr/core"
import { startHost, fixtureAnalysis, fixtureWork } from "./host-fixture.mjs"

const ref = modelID => ({providerID:"fixture",modelID})
const models = {manager:ref("manager"),l1:ref("junior"),l3:ref("senior"),auditor:ref("auditor")}
const first = "Conduct a comprehensive security review of the production deployment architecture."
const second = "Summarize the evidence."
const duty = "The Auditor must independently evaluate the result against the original requirements."
const owner = `${first}\n${second}\n${duty}`
const installed = {rawManager:true,packed:true}
const valid = [fixtureWork(first),fixtureWork(second,{dependsOn:["task-1"]})]
const proposal = {tool:"goat_verify_text",args:{tasks:[
  {objective:first,read:["example.txt"],write:[],analysis:{...fixtureAnalysis("L3","A mistaken architectural conclusion could mislead the reader."),complexity:"complex",risk:"high"}},
  {objective:second,read:[],write:[],analysis:fixtureAnalysis()}]}}

async function enable(h,mode="standard") {
  await h.api("rpc/goat.model-router/setConfig","POST",{input:{config:{...defaults,enabled:true,inheritManagerModel:false,mode,models}}})
  return h.session([{action:"*",resource:"*",effect:"allow"}],{agent:"build"})
}
function verdict(call) {
  const p=JSON.parse(call.userText.split("\n").at(-1))
  assert.equal(p.intent.instruction,owner)
  return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],outcome:"PASS",
    findings:[],riskReview:"Compared the report to the source.",sha256:p.evidence.sha256,reportSha256:p.reportSha256})
}
// One scripted host per scenario: `plans` are the successive inventory responses.
async function run(t,mode,plans) {
  const seen={inventories:[],receipt:undefined,dispatchedAfter:undefined}
  const h=await startHost(t,call=>{
    if (call.userText.startsWith(`GOAT ${mode} plan.`)) {
      seen.inventories.push(call.userText)
      const plan=plans[seen.inventories.length-1]
      return typeof plan==="string" ? plan : JSON.stringify(plan)
    }
    if (call.model==="manager" && call.tools.includes("goat_verify_text")) return proposal
    if (call.model==="manager") {
      const text=call.userText.split("\nReceipt: ")[1]
      if (text) seen.receipt=JSON.parse(text)
      return "Reported the host receipt."
    }
    if (["junior","senior","auditor"].includes(call.model)) seen.dispatchedAfter ??= seen.inventories.length
    if (call.model==="auditor") return verdict(call)
    return "See the cited evidence."
  },"workspace",installed)
  const id=await enable(h,mode)
  await h.prompt(id,owner)
  await h.wait(id)
  const context=await h.api(`session/${id}/context`)
  const tool=context.flatMap(m=>m.content??[]).findLast(p=>p.name==="goat_verify_text")
  if (tool) seen.receipt=JSON.parse(tool.state.content[0].text)
  seen.children=(await h.api("session")).filter(s=>s.parentID===id)
  seen.outcome=(await h.api(`session/${id}`)).outcome
  seen.calls=h.calls
  return seen
}

for (const mode of ["standard","resink"]) {
  test(`V6.1 ${mode}: invalid inventory, including an incomplete Auditor directive, is corrected once by the Manager and keeps every Owner subtask`,{timeout:60000},async t=>{
    const r=await run(t,mode,[
      {tasks:[fixtureWork(first),fixtureWork(second,{dependsOn:["task-1"],criteria:[],readOnly:"yes"}),
        {objective:duty,constraints:[],deliverables:[],criteria:[],dependsOn:[]}]},
      {tasks:valid}])
    assert.equal(r.inventories.length,2)
    const feedback=r.inventories[1]
    for (const text of ["Correction required.","tasks[1].criteria is empty","tasks[1].readOnly is invalid","tasks[2].objective is reserved for the configured Independent Auditor",
      "never drop or merge an Owner subtask",JSON.stringify(owner)]) assert.ok(feedback.includes(text),text)
    assert.equal(r.receipt.reason,"analysis_accepted",JSON.stringify(r.receipt))
    assert.deepEqual(r.receipt.workers.map(w=>[w.taskId,w.tier]),[["task-1","L3"],["task-2","L1"]])
    assert.deepEqual(r.children.map(s=>s.metadata.goatRole).sort(),["auditor","worker","worker"])
    assert.equal(r.dispatchedAfter,2,"no Worker or Auditor request before the corrected plan validated")
    t.diagnostic(`${mode}: corrected after ${r.inventories.length} inventories; ${r.children.length} children`)
  })
}

test("V6.1 a repeated invalid inventory blocks with the exact structural problem and dispatches nothing",{timeout:60000},async t=>{
  const broken={tasks:[fixtureWork(first),fixtureWork(second,{criteria:[]})]}
  const r=await run(t,"standard",[broken,broken])
  assert.equal(r.inventories.length,2)
  assert.equal(r.outcome,"succeeded")
  assert.equal(r.children.length,0)
  assert.equal(r.dispatchedAfter,undefined)
  assert.equal(r.receipt.status,"blocked")
  assert.equal(r.receipt.reason,"invalid_manager_plan")
  assert.equal(r.receipt.diagnostics.code,"GOAT_INVALID_MANAGER_PLAN")
  assert.deepEqual(r.receipt.planIssues,[{task:1,field:"criteria",code:"empty"}])
  assert.deepEqual(r.receipt.problems,["tasks[1].criteria is empty; expected an array with at least one non-blank acceptance criterion"])
  assert.match(r.receipt.nextStep,/acceptance criteria/)
  assert.match(r.receipt.summary,/after 2 attempts/)
  t.diagnostic(`repeated: ${r.receipt.diagnostics.code}; ${JSON.stringify(r.receipt.planIssues)}`)
})

test("V6.1 a correction that drops an Owner subtask is rejected, not accepted as a smaller plan",{timeout:60000},async t=>{
  const r=await run(t,"standard",[{tasks:[fixtureWork(first),fixtureWork(second,{deliverables:[]})]},{tasks:[fixtureWork(first)]}])
  assert.equal(r.inventories.length,2)
  assert.equal(r.children.length,0)
  assert.equal(r.receipt.reason,"invalid_manager_plan")
  assert.deepEqual(r.receipt.planIssues,[{task:1,field:"objective",code:"omitted"}])
})

test("V6.1 non-JSON planning output is a structural plan failure, distinct from provider stream errors",{timeout:60000},async t=>{
  const r=await run(t,"standard",["not a plan","still not a plan"])
  assert.equal(r.inventories.length,2)
  assert.equal(r.children.length,0)
  assert.equal(r.receipt.diagnostics.code,"GOAT_INVALID_MANAGER_PLAN")
  assert.deepEqual(r.receipt.planIssues,[{task:null,field:"response",code:"not_json"}])
})
