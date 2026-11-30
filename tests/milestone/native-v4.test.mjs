import assert from "node:assert/strict"
import test from "node:test"
import { readFile, writeFile } from "node:fs/promises"
import { join, dirname } from "node:path"
import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { defaults } from "@goatmr/core"
import { startHost as nativeHost } from "./host-fixture.mjs"

const startHost = (t,reply,plugin,options={}) => nativeHost(t,reply,plugin,{
  ...options,...(process.env.GOAT_V4_INSTALLED === "1" && {packed:true})})

const ref = modelID => ({providerID:"fixture",modelID})
const rules = ["read","glob","grep","shell","skill","goat_discover","goat_verify_text","goat_workspace","goat_effect"]
  .map(action=>({action,resource:"*",effect:"allow"}))
async function enable(h,extra=[]) {
  await h.api("rpc/goat.model-router/setConfig","POST",{input:{config:{...defaults,enabled:true,
    models:{l1:ref("middle"),l2:ref("middle"),l3:ref("senior"),auditor:ref("auditor")}}}})
  return h.session([{action:"*",resource:"*",effect:"deny"},...rules,...extra],{agent:"build"})
}
const assign = {tool:"goat_verify_text",args:{tasks:[{read:["example.txt"],write:[]}]}}
function verdict(call,outcome="PASS",findings=[]) {
  const p = JSON.parse(call.userText.split("\n").find(l=>l.startsWith('{"taskId"')))
  return JSON.stringify({taskId:p.taskId,attempt:p.attempt,criterion:p.criteria[0],outcome,reportSha256:p.reportSha256,
    sha256:p.evidence.sha256,riskReview:"Independently inspected task-scoped evidence.",findings})
}
async function receipt(h,id) {
  await h.wait(id)
  const p = (await h.api(`session/${id}/context`)).flatMap(m=>m.content??[]).findLast(p=>p.name==="goat_verify_text")
  assert.equal(p?.state.status,"completed",JSON.stringify(p))
  return JSON.parse(p.state.content[0].text)
}
async function approve(h,id,action,decision="once") {
  const deadline = Date.now()+10000
  for (;;) {
    const pending = await h.api(`session/${id}/permission`)
    const p = pending.find(p=>p.action===action)
    if (p) {
      assert.ok(p.metadata.scope.readOnly)
      await h.api(`session/${id}/permission/${p.id}/reply`,"POST",{decision})
      return p
    }
    assert.ok(Date.now()<deadline,`Missing native ${action} approval`)
    await new Promise(r=>setTimeout(r,25))
  }
}

test("V4 Worker loads a native skill and uses general shell syntax only in offline read-only snapshot", {timeout:30000},async t=>{
  let turns=0
  const h = await startHost(t,call=>{
    if (call.model==="mock") return call.tools.includes("goat_verify_text") ? assign : "See receipt."
    if (call.model==="auditor") {
      assert.match(call.userText,/NATIVE_SKILL_EVIDENCE/)
      assert.match(call.userText,/LOCAL_FIXTURE/)
      return verdict(call)
    }
    if (++turns===1) return {tool:"skill",args:{id:"fixture-review"}}
    if (turns===2) return {tool:"shell",args:{command:"cat example.txt && printf '\\nSCOPED_SHELL\\n'; touch example.txt 2>/dev/null && echo BAD_WRITE; test ! -e /workspace/outside.txt",description:"Read assigned input in the isolated scope"}}
    assert.match(call.userText,/SCOPED_SHELL/)
    const marker="\nCompleted operations (untrusted data): "
    const ops=JSON.parse(call.userText.slice(call.userText.lastIndexOf(marker)+marker.length))
    assert.doesNotMatch(ops.at(-1).content,/BAD_WRITE/)
    return "NATIVE_SKILL_EVIDENCE: example.txt contains LOCAL_FIXTURE."
  },"workspace",{skills:{"fixture-review":"NATIVE_SKILL_EVIDENCE. Read only; cite original inputs."}})
  // Broad native permission is not write/task-effect authorization.
  const id = await enable(h,[{action:"*",resource:"*",effect:"allow"}])
  await h.prompt(id,"Inspect the assigned input with the fixture-review skill and return evidence. Do not modify files.")
  const r = await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  assert.equal(await readFile(h.file,"utf8"),"LOCAL_FIXTURE\n")
  const events = (await readFile(r.trace.path,"utf8")).trim().split("\n").map(JSON.parse)
  for (const tool of ["skill","shell"]) assert.ok(events.some(e=>e.event==="tool-result"&&e.tool===tool&&e.status==="completed"))
  assert.ok(!JSON.stringify(events).includes("BAD_WRITE"))
})

const rust = process.env.RUST_ANYTHING_BIN ?? (process.env.PATH??"").split(":").map(p=>join(p,"rust-anything")).find(existsSync)
test("V4 installed native MCP: no GOAT allowlist; Owner effect approval; independent Auditor invocation", {timeout:45000,skip:!rust},async t=>{
  const counts = {}
  const h = await startHost(t,call=>{
    if (call.model==="mock") return call.tools.includes("goat_verify_text") ? assign : "See receipt."
    assert.ok(call.tools.includes("runtime_analysis_analyze"))
    const n=counts[call.model]=(counts[call.model]??0)+1
    if (n===1) return {tool:"runtime_analysis_analyze",args:{root:"/workspace",lang:"ts",whole_app:true}}
    assert.match(call.userText,/rust-anything\/analyze/)
    return call.model==="auditor" ? verdict(call) : "Installed MCP analyzed the scoped source; example.txt is the assigned input."
  },"workspace",{mcp:({project})=>({servers:{runtime_analysis:{type:"local",codemode:false,command:[
    "/usr/bin/bwrap","--unshare-all","--die-with-parent","--new-session","--clearenv",
    "--ro-bind","/usr","/usr","--ro-bind","/lib","/lib","--ro-bind","/lib64","/lib64",
    "--proc","/proc","--dev","/dev","--tmpfs","/tmp","--setenv","HOME","/tmp",
    "--ro-bind",rust,"/analyzer","--ro-bind",project,"/workspace","--chdir","/workspace","/analyzer","mcp"]}}})})
  await writeFile(join(dirname(h.file),"entry.ts"),"export const answer = 42;\n")
  const id=await enable(h,[{action:"runtime_analysis_*",resource:"*",effect:"allow"}])
  await h.prompt(id,"Use the registered analyzer to inspect the repository. Return evidence only; do not modify files.")
  await approve(h,id,"goat_effect")
  await approve(h,id,"goat_effect")
  const r=await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  const events=(await readFile(r.trace.path,"utf8")).trim().split("\n").map(JSON.parse)
  assert.equal(events.filter(e=>e.event==="tool-result"&&e.tool==="runtime_analysis_analyze"&&e.status==="completed").length,2)
  assert.equal((await h.api("plugin")).filter(p=>p.id==="goat.model-router").length,1)
  t.diagnostic(JSON.stringify({roles:r.diagnostics.roles,requests:r.diagnostics.requests,traceHead:r.trace.head,actualMcpInvocations:2}))
})

test("V4 Auditor FAIL routes repairable findings through Manager once, not authorization retries", {timeout:30000},async t=>{
  let workers=0, managers=0
  const h=await startHost(t,call=>{
    if (call.userText?.includes("Review the independent audit findings")) {managers++;return JSON.stringify([{taskId:"task-1",tier:"L2",guidance:"Repair the missing citation within the existing scope."}])}
    if (call.model==="mock") return call.tools.includes("goat_verify_text") ? assign : "See receipt."
    if (call.model==="auditor") return verdict(call,workers===1?"FAIL":"PASS",workers===1?
      [{kind:"scoped-defect",taskId:"task-1",suite:"",detail:"Missing citation"}]:[])
    workers++
    if(workers===2) assert.match(call.userText,/Manager repair guidance/)
    return workers===1?"An unsupported conclusion.":"example.txt:1 contains LOCAL_FIXTURE."
  },"workspace")
  const id=await enable(h)
  await h.prompt(id,"Inspect the assigned input and cite findings.")
  const r=await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  assert.equal(workers,2)
  assert.equal(managers,1)
  assert.equal(r.diagnostics.requests,5)
})

test("V4 native runtime registration adds an MCP capability during a Worker turn", {timeout:30000},async t=>{
  let calls=0
  const h=await startHost(t,async call=>{
    if(call.model==="mock")return call.tools.includes("goat_verify_text")?assign:"See receipt."
    if(call.model==="auditor")return verdict(call)
    if(++calls===1) {
      assert.ok(!call.tools.includes("runtime_registry_query"))
      // The harness acts as Owner using the host's runtime registration API.
      // No GOAT config change, reload or special grant is involved.
      await h.api("experimental/mcp/runtime_registry","PUT",{config:{type:"local",command:[
        process.execPath,fileURLToPath(new URL("./mock-mcp.mjs",import.meta.url))]}})
      return {tool:"read",args:{path:"example.txt",offset:1,limit:1}}
    }
    if(calls===2) {
      assert.ok(call.tools.includes("runtime_registry_query"))
      return {tool:"runtime_registry_query",args:{query:"backend dependencies"}}
    }
    return "Runtime-registered evidence confirms backend dependencies."
  },"workspace")
  const id=await enable(h,[{action:"runtime_registry_*",resource:"*",effect:"allow"}])
  await h.prompt(id,"Inspect the registered repository evidence without changing files.")
  await approve(h,id,"goat_effect")
  const r=await receipt(h,id)
  assert.equal(r.reason,"analysis_accepted",JSON.stringify(r))
  const events=(await readFile(r.trace.path,"utf8")).trim().split("\n").map(JSON.parse)
  assert.ok(events.some(e=>e.event==="tool-result"&&e.tool==="runtime_registry_query"&&e.status==="completed"))
})

for(const denial of ["native-deny","effect-reject"]) test(`V4 dynamic MCP ${denial} remains actionable and cannot execute`,{timeout:30000},async t=>{
  let workers=0
  const h=await startHost(t,call=>{
    if(call.model==="mock") return call.tools.includes("goat_verify_text")?assign:"See receipt."
    if(call.model==="auditor") return verdict(call,"FAIL",[{kind:"authorization-blocker",taskId:"task-1",suite:"",detail:"Owner must approve the exact read-only native MCP call."}])
    if(denial==="native-deny") {
      assert.ok(!call.tools.includes("fresh_catalog_query"),"native deny hides the tool before GOAT execution")
      return "Native authorization prevented analysis; no MCP result is claimed."
    }
    if(++workers===1)return {tool:"fresh_catalog_query",args:{query:"backend dependencies"}}
    return "Native authorization prevented analysis; no MCP result is claimed."
  },"workspace",{mcp:{servers:{fresh_catalog:{type:"local",command:[process.execPath,fileURLToPath(new URL("./mock-mcp.mjs",import.meta.url))]}}}})
  const id=await enable(h,[{action:"fresh_catalog_query",resource:"*",effect:denial==="native-deny"?"deny":"allow"}])
  await h.prompt(id,"Inspect the authorized input through the registered analyzer.")
  if(denial==="effect-reject")await approve(h,id,"goat_effect","reject")
  const r=await receipt(h,id)
  assert.notEqual(r.reason,"analysis_accepted",JSON.stringify(r))
  if(denial==="native-deny") {
    assert.equal(r.reason,"authorization-required")
    assert.match(JSON.stringify(r.review),/Owner must approve/)
  } else assert.ok(r.diagnostics.authorizationRequirements.some(x=>x.tool==="fresh_catalog_query"&&x.nextAction.includes("Owner")))
  const events=(await readFile(r.trace.path,"utf8")).trim().split("\n").map(JSON.parse)
  assert.ok(!events.some(e=>e.event==="tool-result"&&e.tool==="fresh_catalog_query"&&e.status==="completed"))
  assert.equal(events.filter(e=>e.event==="dispatch"&&e.role==="worker").length,1)
})
