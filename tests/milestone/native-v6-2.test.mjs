import assert from "node:assert/strict"
import test from "node:test"
import {readFile} from "node:fs/promises"
import {fileURLToPath} from "node:url"
import {setTimeout as delay} from "node:timers/promises"
import {defaults} from "@goatmr/core"
import {startHost,fixtureAnalysis,fixtureWork} from "./host-fixture.mjs"

const ref=modelID=>({providerID:"fixture",modelID})
const models={manager:ref("manager"),l1:ref("junior"),l2:ref("middle"),auditor:ref("auditor")}
const work=["Inspect the assigned evidence.","List observable capabilities.","Summarize the first finding."].map((s,i)=>
  fixtureWork(s,{dependsOn:i===2?["task-1"]:[]}))
const owner=work.map(t=>t.objective).join("\n")
const constraint="Distinguish observed capability from successful execution; report missing evidence."
const proposal={tool:"goat_verify_text",args:{tasks:work.map((t,i)=>({objective:t.objective,read:i===0?["example.txt"]:[],
  write:[],analysis:fixtureAnalysis(i===0?"L2":"L1"),constraints:[constraint]}))}}
const file=(action,path,source)=>({tool:"goat_task_file",args:{action,path,source}})

for(const mode of ["standard","resink","reject"]) test(`V6.2 installed runtime: ${mode}`,{timeout:45000},async t=>{
  const denied=mode==="reject"
  const counts={middle:0,audit:0}
  const h=await startHost(t,async (c,{tools})=>{
    if(c.userText.startsWith("GOAT ") && c.userText.includes(" plan."))return JSON.stringify({tasks:work})
    if(c.model==="manager")return c.tools.includes("goat_verify_text")?proposal:"Reported the receipt."
    if(c.model==="middle"){
      const attempt=counts.middle++
      assert.ok(c.userText.includes(constraint))
      if(denied)return attempt===0?{tool:"fixture_catalog_query",args:{query:"fixture evidence"}}:"No permission."
      const schema=tools.find(t=>t.function.name==="goat_task_file").function.parameters
      assert.ok(schema.required.includes("path"))
      if(attempt===0)return file("read")
      if(attempt===1)return file("read","other.txt")
      if(attempt===2)return file("replace","example.txt","refused")
      if(attempt===3)return file("read","example.txt")
      return "example.txt contains LOCAL_FIXTURE. Other access was refused."
    }
    if(c.model==="junior"){
      assert.ok(!c.tools.some(tool=>["goat_task_file","read","grep","glob"].includes(tool)))
      assert.match(c.userText,/No files assigned/)
      if(denied)await delay(800)
      return "Reported available evidence."
    }
    assert.equal(c.model,"auditor")
    assert.equal(denied,false)
    const packet=JSON.parse(c.userText.split("\n").at(-1))
    assert.equal(packet.workers.toolEvidence.filter(e=>e.status==="refused").length,3)
    if(!counts.audit++)return file("replace","example.txt","refused")
    return JSON.stringify({taskId:packet.taskId,attempt:packet.attempt,criterion:packet.criteria[0],
      outcome:"PASS",findings:[],riskReview:"Limitations distinguished from the successful assigned read.",
      sha256:packet.evidence.sha256,reportSha256:packet.reportSha256})
  },"workspace",{rawManager:true,packed:true,...(denied&&{mcp:{servers:{fixture_catalog:{type:"local",command:[
    process.execPath,fileURLToPath(new URL("./mock-mcp.mjs",import.meta.url))]}}}})})
  await h.api("rpc/goat.model-router/setConfig","POST",{input:{config:{...defaults,enabled:true,
    inheritManagerModel:false,mode:denied?"standard":mode,models}}})
  const id=await h.session([{action:"*",resource:"*",effect:"allow"}],{agent:"build"})
  await h.prompt(id,owner)
  if(denied){
    const end=Date.now()+8000
    let permission
    while(!permission&&Date.now()<end){[permission]=await h.api(`session/${id}/permission`);if(!permission)await delay(25)}
    assert.equal(permission?.action,"goat_effect")
    await h.api(`session/${id}/permission/${permission.id}/reply`,"POST",{decision:"reject"})
  }
  await h.wait(id)
  const part=(await h.api(`session/${id}/context`)).flatMap(m=>m.content??[]).find(p=>p.name==="goat_verify_text")
  const r=JSON.parse(part.state.content[0].text)
  const trace=(await readFile(r.trace.path,"utf8")).trim().split("\n").map(JSON.parse)
  assert.equal(r.reason,denied?"authorization-required":"analysis_accepted",JSON.stringify({reason:r.reason,diagnostics:r.diagnostics.code,
    events:trace.filter(e=>["role-error","tool-denied","error"].includes(e.event)).map(e=>[e.event,e.errorSha256])}))
  assert.ok(!trace.some(e=>e.event==="cancel"||e.event==="review-resolved"))
  assert.deepEqual(r.workers.map(w=>w.taskId).sort(),denied?["task-2"]:["task-1","task-2","task-3"])
  if(denied){
    assert.equal(r.status,"blocked")
    assert.deepEqual(r.diagnostics.blockedTasks.map(t=>[t.taskId,t.reason]),
      [["task-1","authorization-required"],["task-3","unsatisfied-prerequisite"]])
    const [blocker]=r.diagnostics.authorizationRequirements
    const m=(await h.api(`session/${blocker.sessionID}/context`)).find(m=>m.id===blocker.messageID)
    assert.ok(m.content.some(p=>p.id===blocker.callID&&p.name===blocker.tool&&p.state.status==="error"))
    assert.ok(!trace.some(e=>e.event==="dispatch"&&(e.taskId==="task-3"||e.role==="auditor")))
    assert.ok(!trace.some(e=>e.event==="tool-result"&&e.tool===blocker.tool&&e.status==="completed"))
  }else{
    assert.equal(trace.filter(e=>e.event==="operation-denied").length,4)
    assert.equal(await readFile(h.file,"utf8"),"LOCAL_FIXTURE\n")
  }
  t.diagnostic(`${r.reason}; integrated ${r.workers.map(w=>w.taskId)}; ${trace.filter(e=>e.event==="cancel").length} cancellations`)
})
