import assert from "node:assert/strict"
import test from "node:test"
import { defaults } from "@goatmr/core"
import { writeFile } from "node:fs/promises"
import { startHost, fixtureAnalysis, fixtureWork } from "./host-fixture.mjs"

const ref = modelID => ({providerID:"fixture",modelID})
const models = {manager:ref("manager"),l1:ref("junior"),l3:ref("senior"),auditor:ref("auditor")}
const objective = "Conduct a comprehensive security review of the production deployment architecture."
const assignment = {objective,read:["example.txt"],write:[],
  analysis:{...fixtureAnalysis("L3","A mistaken architectural conclusion could mislead the reader."),complexity:"complex",risk:"high"}}
const issue = "The sources differ. Use example.txt as the source for the report?"
async function enable(h, mode="standard", rules=[]) {
  await h.api("rpc/goat.model-router/setConfig","POST",{input:{config:{...defaults,enabled:true,inheritManagerModel:false,mode,models}}})
  return h.session([{action:"*",resource:"*",effect:"allow"},...rules],{agent:"build"})
}
async function pending(h,id,type) {
  const until = Date.now()+8000
  while (Date.now()<until) {
    const [request] = await h.api(`session/${id}/${type}`)
    if (request) return request
    await new Promise(done=>setTimeout(done,25))
  }
  const context = await h.api(`session/${id}/context`)
  assert.fail(`No native ${type}: ${JSON.stringify(context.flatMap(m=>m.content??[]).filter(p=>p.type==="tool").map(p=>p.state))}`)
}
async function answer(h,id,form,reply) {
  const field = form.fields[0]
  await h.api(`session/${id}/form/${form.id}/reply`,"POST",{answer:{[field.key]:field.type==="multiselect"?[reply]:reply}})
}
async function receipt(h,id) {
  await h.wait(id)
  const p=(await h.api(`session/${id}/context`)).flatMap(m=>m.content??[]).findLast(p=>p.name==="goat_verify_text")
  assert.equal(p?.state.status,"completed",JSON.stringify(p))
  return JSON.parse(p.state.content[0].text)
}
function verdict(call,instruction) {
  const p=JSON.parse(call.userText.split("\n").at(-1))
  assert.equal(p.intent.instruction,instruction)
  assert.equal(p.objectives[0].objective,objective)
  return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],outcome:"PASS",
    findings:[],riskReview:"Compared the report to the source.",sha256:p.evidence.sha256,reportSha256:p.reportSha256})
}
const installed = {rawManager:true,packed:true}
test("V6 native clarification and permission resume one bound mixed-tier plan; rejection and OFF dispatch nothing", {timeout:90000},async t=>{
  const second = "Summarize the evidence."
  const owner = `${objective}\n${second}`
  const work = [fixtureWork(objective),fixtureWork(second,{dependsOn:["task-1"]})]
  let clarify=false,plans=0,proposals=0
  const h=await startHost(t,call=>{
    if (call.userText.startsWith("GOAT standard plan.")) { plans++;return JSON.stringify({tasks:work}) }
    if (call.model==="manager" && call.tools.includes("goat_verify_text")) {
      proposals++
      return {tool:"goat_verify_text",args:{tasks:[{...assignment,...(clarify && {clarification:{decision:issue,
        unresolvedBecause:"The Owner named two conflicting sources without specifying precedence.",materialDifference:"The source of record changes the report's conclusion."}})},
        {objective:second,read:[],write:[],analysis:fixtureAnalysis()}]}}
    }
    if (call.model==="auditor") return verdict(call,owner)
    if (call.model==="senior" && clarify) assert.ok(call.userText.includes(issue))
    if (call.model==="junior") assert.ok(call.userText.includes("Predecessor results"))
    return "See the cited evidence."
  },"workspace",installed)
  for (const action of ["already_allowed","confirm","cancel","dismiss","expand","reject","deny","stale","off"]) {
    const before = h.calls.length
    clarify = ["confirm","cancel","dismiss","off","stale","expand"].includes(action)
    const permission = ["confirm","reject"].includes(action) ? "ask" : action==="deny" ? "deny" : "allow"
    const id=await enable(h,"standard",[{action:"goat_workspace",resource:"*",effect:permission}])
    await h.prompt(id,owner)
    if (permission==="ask") {
      const req=await pending(h,id,"permission")
      assert.equal(req.action,"goat_workspace")
      assert.deepEqual(req.metadata.scope.schedule.tasks.map(t=>t.objective),[objective,second])
      await h.api(`session/${id}/permission/${req.id}/reply`,"POST",{decision:action==="reject"?"reject":"once"})
    }
    if (clarify) {
       const form=await pending(h,id,"form")
       const status=await h.api("rpc/goat.model-router/command","POST",{input:{input:"status"}})
       assert.match(status.output.text,/pending_review.*same parent session/)
      for (const text of [issue,"task-1","example.txt","Confirm","Cancel"]) assert.ok(JSON.stringify(form).includes(text),text)
      assert.equal((await h.api("session")).filter(s=>s.parentID===id).length,0)
      if (action==="stale") await writeFile(h.file,"Changed during Owner review.")
      if (action==="off") await h.api("rpc/goat.model-router/command","POST",{input:{input:"off"}})
      if (action==="dismiss") await h.api(`session/${id}/form/${form.id}`,"DELETE")
      else if (action!=="off" || (await h.api(`session/${id}/form`)).length) {
        await answer(h,id,form,action==="cancel"?"Cancel":action==="expand"?"Also write outside the reviewed scope":"Confirm")
      }
    }
    const r=await receipt(h,id)
    const children=(await h.api("session")).filter(s=>s.parentID===id)
    if (action==="confirm" || action==="already_allowed") {
      assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
      assert.deepEqual(r.workers.map(w=>[w.taskId,w.tier,w.model.modelID]),[["task-1","L3","senior"],["task-2","L1","junior"]])
      assert.deepEqual(children.filter(s=>s.metadata.goatRole==="auditor").map(s=>s.model.id),["auditor"])
      assert.ok(h.calls.slice(before).filter(c=>c.model==="auditor").length===1)
    } else {
      assert.equal(children.length,0)
      const expected=action==="deny" || action==="reject" ? "authorization_rejected" : action==="stale" ? "blocked" : "cancelled"
      assert.equal(r.status,expected,JSON.stringify(r))
    }
    assert.equal(plans,proposals)
    assert.equal(h.calls.slice(before).filter(c=>c.userText.startsWith("GOAT standard plan.")).length,1)
    t.diagnostic(`${action}: ${r.status} / ${r.reason}; ${children.length} children`)
  }
})

test("V6 pre-inventory ambiguity uses native Owner answer with original instruction and fresh scope checks",async t=>{
  const owner="Explain its architecture."
  let plans=0
  const h=await startHost(t,(call,{messages})=>{
    if (call.userText.startsWith("GOAT resink plan.")) {
      if (++plans===1) return JSON.stringify({question:"Which architecture?"})
      assert.match(call.userText,/Use example.txt only/)
      return JSON.stringify({tasks:[fixtureWork(objective)]})
    }
    if (call.model==="manager" && call.tools.includes("question") && !call.tools.includes("goat_verify_text")) {
      const question=JSON.parse(call.userText.split("\nReceipt: ")[1]).question
      return {tool:"question",args:{questions:[{header:"Owner clarification",question,options:[{label:"Cancel",description:"Stop."}]}]}}
    }
    if (call.model==="manager" && call.tools.includes("goat_verify_text")) {
      assert.match(JSON.stringify(messages),/Use example.txt only/)
      return {tool:"goat_verify_text",args:{tasks:[assignment]}}
    }
    if (call.model==="auditor") return verdict(call,owner)
    return "Source reviewed."
  },"workspace",installed)
  const id=await enable(h,"resink")
  await h.prompt(id,owner)
  const form=await pending(h,id,"form")
  await answer(h,id,form,"Use example.txt only")
  const r=await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  assert.equal(plans,2) // no task identities existed before clarification
})

test("V6 native quota, broken stream and invalid verdict have distinct root causes",async t=>{
  let fault
  const h=await startHost(t,call=>{
    if (call.userText.startsWith("GOAT standard plan.")) return JSON.stringify({tasks:[fixtureWork(objective)]})
    if (call.model==="manager") return call.tools.includes("goat_verify_text") ?
      {tool:"goat_verify_text",args:{tasks:[assignment]}} : "Worker provider quota exhausted."
    if (fault==="verdict") return call.model==="senior" ? "Worker report." : "Invalid verdict."
    assert.equal(call.model,"senior")
    if (fault==="stream") return {brokenStream:true}
    return {providerError:{status:403,code:"insufficient_quota",message:"Free usage limit reached."}}
  },"workspace",installed)
  for (const [scenario,code] of [["quota","GOAT_PROVIDER_QUOTA"],["stream","GOAT_PROVIDER_STREAM"],["verdict","GOAT_INVALID_VERDICT"]]) {
    fault=scenario
    const id=await enable(h)
    await h.prompt(id,objective)
    const r=await receipt(h,id)
    const children=(await h.api("session")).filter(s=>s.parentID===id)
    const history=await h.api(`session/${children[0].id}/context`)
    assert.equal(r.diagnostics.code,code,JSON.stringify({r,errors:history.map(m=>m.error).filter(Boolean)}))
    assert.equal(r.diagnostics.roles.auditor,fault==="verdict"?"completed":"not_started")
    assert.equal((await h.api(`session/${id}`)).outcome,"succeeded")
    t.diagnostic(`${scenario}: ${code}; parent received receipt`)
  }
})

test("V6 corrects reserved Auditor objective before routing; workspace directory read directs discovery to glob",async t=>{
  const duty="The Auditor must independently evaluate the result against the original requirements."
  const owner=`${objective}\n${duty}`
  let inventories=0,discoveries=0
  const h=await startHost(t,(call,{messages})=>{
    if (call.userText.startsWith("GOAT standard plan.")) {
      if (++inventories===1) return JSON.stringify({tasks:[fixtureWork(objective),fixtureWork(duty)]})
      assert.ok(call.userText.includes("reserved for the configured Independent Auditor"))
      return JSON.stringify({tasks:[fixtureWork(objective)]})
    }
    if (call.model==="manager" && call.tools.includes("goat_verify_text")) {
      if (++discoveries===1) return {tool:"read",args:{path:"."}}
      if (discoveries===2) {
        assert.match(JSON.stringify(messages),/Workspace root is a directory/)
        return {tool:"glob",args:{pattern:"*.txt"}}
      }
      assert.match(JSON.stringify(messages),/example\.txt/)
      return {tool:"goat_verify_text",args:{tasks:[assignment]}}
    }
    if (call.model==="auditor") return verdict(call,owner)
    return "Report only."
  },"workspace",installed)
  const id=await enable(h)
  await h.prompt(id,owner)
  const r=await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  assert.deepEqual(r.workers.map(t=>t.taskId),["task-1"])
  assert.equal(inventories,2)
  assert.equal(h.calls.filter(c=>c.model==="auditor").length,1)
})
