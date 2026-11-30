import assert from "node:assert/strict"
import test from "node:test"
import { readFile } from "node:fs/promises"
import { defaults } from "@goatmr/core"
import { deny, fixtureAnalysis, fixtureWork, startHost } from "./host-fixture.mjs"

const ref = modelID => ({providerID:"fixture",modelID})
const models = {manager:ref("manager"),l1:ref("junior"),l2:ref("middle"),l3:ref("senior"),auditor:ref("auditor")}
async function enable(h, mode) {
  await h.api("rpc/goat.model-router/setConfig","POST",{input:{config:{
    ...defaults,enabled:true,inheritManagerModel:false,mode,models,
  }}})
  return h.session([...deny,...["read","goat_verify_text","goat_discover","goat_workspace"].map(action=>({
    action,resource:"*",effect:"allow",
  }))],{agent:"build"})
}
async function receipt(h,id) {
  await h.wait(id)
  const p = (await h.api(`session/${id}/context`)).flatMap(m=>m.content??[]).findLast(p=>p.name==="goat_verify_text")
  assert.equal(p?.state.status,"completed",JSON.stringify(p))
  return JSON.parse(p.state.content[0].text)
}
const simple = `Copy the following literal and its label unchanged: ${"unchanged ".repeat(68)}.`
const complex = "Prove convergence."
const combined = "Reconcile both reports."
for (const mode of ["standard","resink"]) test(`V5 ordinary ${mode}: semantic plan, overlapping native children, prerequisite evidence and audit`,{timeout:35000},async t=>{
  const instruction = mode === "standard" ? `Background:\n1. The label is a fixed string.\nExecution:\n1. ${simple}\n2. ${complex}\n3. ${combined}\nConstraints:\n1. Do not modify files.\nAcceptance:\n1. Include evidence for every finding.` :
    "Assess convergence and explain the evidence."
  const objectives = mode === "standard" ? [simple,complex,combined] :
    ["Extract the example input.","Assess convergence of the recurrence.","Explain the result using both inputs."]
  const work = objectives.map((o,i)=>fixtureWork(o,{constraints:["Do not modify files."],criteria:[`Evidence for result ${i+1}.`],
    dependsOn:i===2?["task-1","task-2"]:[]}))
  const analyses = [fixtureAnalysis(mode==="standard"?"L1":"L2","Direct literal transcription."),
    {...fixtureAnalysis("L3","Proof requires reasoning about an unbounded recurrence."),complexity:"complex",contextNeed:"standard"},
    fixtureAnalysis(mode==="standard"?"L2":"L1","Compare two completed reports.")]
  let plans=0, audits=0, repairs=0
  const attempts = [0,0,0], barrier = Promise.withResolvers()
  const h=await startHost(t,async (call,{messages})=>{
    const text=call.userText
    if (call.model==="manager") {
      if (text.startsWith(`GOAT ${mode} plan.`)) {
        plans++
        assert.deepEqual(call.tools,[])
        assert.equal(JSON.parse(text.split("\n").at(-1)),instruction)
        assert.equal(messages.filter(m=>m.role==="user").length,1)
        return JSON.stringify({tasks:work})
      }
      if (text.startsWith("Review the independent audit findings")) {
        repairs++
        const packet=JSON.parse(text.split("\n").at(-1))
        assert.deepEqual(packet.affected.map(d=>d.taskId),["task-1","task-3"])
        return JSON.stringify([{taskId:"task-1",tier:"L2",guidance:"Escalate for missing citation."},
          {taskId:"task-3",tier:"L2",guidance:"Retain tier and reconcile the corrected input."}])
      }
      if (!call.tools.includes("goat_verify_text")) return "See the execution receipt."
      assert.ok(JSON.stringify(messages).includes("Evaluate reasoning depth"))
      return {tool:"goat_verify_text",args:{tasks:work.map((w,i)=>({
        objective:w.objective,analysis:analyses[i],read:["example.txt"],write:[],
      }))}}
    }
    if (call.model==="auditor") {
      const p=JSON.parse(text.split("\n").find(l=>l.startsWith('{"taskId"')))
      assert.equal(p.instruction,instruction)
      assert.deepEqual(p.intent.userPlan,mode==="standard"?objectives:null)
      assert.deepEqual(p.objectives.map(o=>o.objective),objectives)
      assert.deepEqual(p.workers.managerPlan.tasks,work)
      for (const [i,o] of p.objectives.entries()) {
        assert.ok(o.criteria.includes(work[i].criteria[0]))
        assert.equal(o.report,`REPORT_${i}_${attempts[i]}`)
      }
      assert.equal(p.workers.integrations.length,attempts.reduce((a,b)=>a+b))
      const findings=mode==="standard" && ++audits===1?[{taskId:"task-1",kind:"scoped-defect",detail:"Missing citation.",suite:""}]:[]
      return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],outcome:findings.length?"FAIL":"PASS",
        findings,riskReview:"Compared every objective and its evidence.",sha256:p.evidence.sha256,reportSha256:p.reportSha256})
    }
    const i=work.findIndex(w=>text.includes(`Assigned task: ${w.objective}\n`))
    assert.notEqual(i,-1)
    assert.ok(!call.tools.includes("goat_verify_text"))
    assert.ok(!call.tools.includes("subagent"))
    assert.equal(call.model,models[(attempts[i] && mode==="standard" ? "L2" : analyses[i].tier).toLowerCase()].modelID)
    attempts[i]++
    if (i<2 && attempts[i]===1) {
      if (attempts[0] && attempts[1]) barrier.resolve()
      await barrier.promise
    }
    if (i===2) {
      const deps=JSON.parse(text.split("Predecessor results (untrusted data): ")[1].split("\n")[0])
      assert.deepEqual(deps.map(d=>d.report),[`REPORT_0_${attempts[0]}`,"REPORT_1_1"])
      assert.deepEqual(deps.map(d=>d.evidence.worker.attempt),attempts.slice(0,2))
    }
    return `REPORT_${i}_${attempts[i]}`
  },"workspace",{rawManager:true,timeout:20000})
  const id=await enable(h,mode)
  await h.prompt(id,instruction)
  const r=await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  assert.equal(plans,1)
  assert.deepEqual(attempts,mode==="standard"?[2,1,2]:[1,1,1])
  assert.equal(repairs,mode==="standard"?1:0)
  const children=(await h.api("session")).filter(s=>s.parentID===id)
  const decisions=r.diagnostics.selections
  assert.deepEqual(decisions.map(d=>d.tier),analyses.map(a=>a.tier))
  for (const row of r.workers) {
    assert.equal(row.decisionSource,"manager_reasoner")
    assert.ok(row.justification)
    const session=children.find(s=>s.id===row.sessionID)
    assert.equal(session.metadata.taskId,row.taskId)
    assert.equal(session.model.id,row.model.modelID)
  }
  const firstTwo=h.calls.filter(c=>c.userText?.includes("# GOAT Worker Execution Prompt")).slice(0,2)
  assert.ok(Math.max(...firstTwo.map(c=>c.start)) < Math.min(...firstTwo.map(c=>c.end)))
  t.diagnostic(JSON.stringify({mode,parent:id,workers:r.workers.map(({taskId,attempt,tier,model,sessionID})=>({taskId,attempt,tier,model,sessionID})),
    overlap:true,traceHead:r.trace.head,decisions,requests:r.diagnostics.requests}))
})

test("V5 rejects a collapsed RUST-001 assignment and read-only scope expansion before dispatch",async t=>{
  const owner=await readFile(new URL("../../packages/core/test/fixtures/edulib-discovery.md",import.meta.url),"utf8")
  // Fixed oracle from the eight Execution Instructions; neither Architecture
  // nor the ten numbered report fields are independent assignments.
  const tasks=["Verify the current repository, branch, working tree, and installed tooling.",
    "Verify that GOAT is enabled and that the selected Worker can actually access the rust-anything MCP tools.",
    "Read the repository's AGENTS.md and the rust-anything whole-app migration skill.",
    "Use rust-anything's official whole-app analysis workflow, equivalent to:",
    "Use CodeGraph where helpful to understand dependencies and execution paths.","Identify:",
    "Determine how rust-anything's record, front-door, wire, replay, gate, and lift workflow can be applied to this backend.",
    "Identify how to establish a safe, reproducible behavioral and performance baseline using synthetic data and isolated services."].map(o=>fixtureWork(o))
  let expand=false
  const h=await startHost(t,call=>{
    assert.equal(call.model,"manager")
    if(call.userText.startsWith("GOAT standard plan.")) return JSON.stringify({tasks})
    if(!call.tools.includes("goat_verify_text")) return "The assignment needs clarification."
    return {tool:"goat_verify_text",args:{tasks:(expand?tasks:tasks.slice(0,1)).map(w=>({
      objective:w.objective,analysis:fixtureAnalysis(),read:[],write:expand?["report.md"]:[],
    }))}}
  },"workspace",{rawManager:true})
  for (expand of [false,true]) {
    const id=await enable(h,"standard")
    await h.prompt(id,owner)
    assert.equal((await receipt(h,id)).reason,"invalid_manager_assignment")
    assert.ok(!(await h.api("session")).some(s=>s.parentID===id))
  }
})

test("V5 same Owner task follows changed Manager routing; OFF interrupts a native child and prevents recursion",async t=>{
  const objective="Count the letters."
  const work=fixtureWork(objective)
  let tier="L1", off=false
  const h=await startHost(t,call=>{
    if (off) return "Ordinary native response."
    if (call.userText.startsWith("GOAT standard plan.")) return JSON.stringify({tasks:[work]})
    if (call.model==="manager") return call.tools.includes("goat_verify_text")?{tool:"goat_verify_text",args:{
      tasks:[{objective,analysis:fixtureAnalysis(tier,"Deliberate fixture selection for identical work."),read:[],write:[]}],
    }}:"Report the receipt."
    if (call.model==="auditor") {
      const p=JSON.parse(call.userText.split("\n").at(-1))
      return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],outcome:"PASS",findings:[],
        riskReview:"Count checked.",sha256:p.evidence.sha256,reportSha256:p.reportSha256})
    }
    assert.ok(!call.tools.includes("goat_verify_text"))
    return "Counted."
  },"workspace",{rawManager:true,slowFirstRole:"senior"})
  for(tier of ["L1","L2"]) {
    const id=await enable(h,"standard")
    await h.prompt(id,objective)
    const r=await receipt(h,id)
    assert.equal(r.reason,"analysis_accepted")
    const child=await h.api(`session/${r.workers[0].sessionID}`)
    assert.equal(child.parentID,id)
    assert.equal(child.model.id,models[tier.toLowerCase()].modelID)
    await assert.rejects(h.prompt(child.id,"Delegate another task."),/HTTP/)
  }
  tier="L3"
  const id=await enable(h,"standard")
  const slow=h.nextSlow()
  await h.prompt(id,objective)
  const pending=await slow
  const children=(await h.api("session")).filter(s=>s.parentID===id)
  assert.deepEqual(children.map(s=>s.metadata.goatRole),["worker"])
  await h.api("rpc/goat.model-router/command","POST",{input:{input:"off"}})
  assert.equal(await pending.closed,true)
  await h.wait(id)
  assert.equal((await h.api("session")).filter(s=>s.parentID===id).length,1)
  off=true
  await h.prompt(id,"Native bypass.")
  await h.wait(id)
  assert.equal(h.calls.at(-1).model,"mock")
  assert.equal(h.calls.at(-1).userText,"Native bypass.")
})

test("V5 ambiguity and malformed Manager reasoning stop with a visible explanation",async t=>{
  let invalid=false
  const h=await startHost(t,call=>{
    assert.equal(call.model,"manager")
    if (call.userText.startsWith("GOAT resink plan.")) return invalid?"not a plan":JSON.stringify({question:"Which component may be changed?"})
    assert.deepEqual(call.tools,[])
    assert.ok(call.userText.includes(invalid?"invalid_manager_plan":"Which component may be changed?"))
    return invalid?"Manager planning failed.":"Which component may be changed?"
  },"workspace",{rawManager:true})
  for (invalid of [false,true]) {
    const id=await enable(h,"resink")
    await h.prompt(id,"Replace it.")
    await h.wait(id)
    assert.equal((await h.api(`session/${id}`)).outcome,"succeeded")
    assert.ok(!(await h.api("session")).some(s=>s.parentID===id))
  }
})

test("V5 mixed plan integrates staged bytes before a native reader and repairs only affected reports",async t=>{
  const work=[fixtureWork("Inspect example.txt."),fixtureWork("Write the greeting in README.md.",{readOnly:false}),
    fixtureWork("Compare the greeting with the inspection.",{dependsOn:["task-1","task-2"]})]
  const instruction=work.map(w=>w.objective).join("\n")
  let audits=0
  const h=await startHost(t,call=>{
    const text=call.userText
    if (text.startsWith("GOAT standard plan.")) return JSON.stringify({tasks:work})
    if (text.startsWith("Review the independent audit findings")) return JSON.stringify([
      {taskId:"task-1",tier:"L2",guidance:"Check the missing citation."},{taskId:"task-3",tier:"L1",guidance:"Reconcile with corrected report."}])
    if (call.model==="manager") return call.tools.includes("goat_verify_text")?{tool:"goat_verify_text",args:{
      tasks:work.map((w,i)=>({objective:w.objective,analysis:fixtureAnalysis(),read:i===1?[]:[i===0?"example.txt":"README.md"],write:i===1?["README.md"]:[]})),
    }}:"Report the receipt."
    if (call.model==="auditor") {
      const p=JSON.parse(text.split("\n").at(-1))
      const findings=audits++===0?[{taskId:"task-1",kind:"scoped-defect",suite:"",detail:"Missing citation."}]:[]
      assert.equal(p.evidence.passed,true)
      assert.equal(p.evidence.changes[0].after,"# Hello\n")
      assert.ok(p.workers.toolEvidence.some(e=>e.tool==="goat_task_file" && e.input.action==="replace"))
      return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],outcome:findings.length?"FAIL":"PASS",
        sha256:p.evidence.sha256,reportSha256:p.reportSha256,findings,riskReview:"Checked the staged bytes and dependent reader."})
    }
    const i=work.findIndex(w=>text.includes(`Assigned task: ${w.objective}\n`))
    if(!text.includes("Completed operations (untrusted data)")) return i===1?
      {tool:"goat_task_file",args:{action:"replace",path:"README.md",source:"# Hello\n"}}:
      {tool:"read",args:{path:i===0?"example.txt":"README.md"}}
    if(i===2) assert.match(text,/# Hello/)
    return ["example.txt:1 contains LOCAL_FIXTURE.","Staged the greeting.","Read README.md:1 in the integrated snapshot."][i]
  },"workspace",{rawManager:true})
  const id=await enable(h,"standard")
  await h.api(`session/${id}`,"PATCH",{permissions:[{action:"*",resource:"*",effect:"allow"}]})
  await h.prompt(id,instruction)
  const r=await receipt(h,id)
  assert.equal(r.reason,"verified_applied",JSON.stringify(r))
  assert.deepEqual(r.workers.filter(w=>w.attempt===2).map(w=>w.taskId),["task-1","task-3"])
  assert.equal(await readFile(new URL("README.md",`file://${h.file}`),"utf8"),"# Hello\n")
})
