import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import test from "node:test"
import type { Plugin } from "@opencode/plugin"
import { decideTask, defaults, executePlan, RoleBudget, type ExecutionHost } from "@goatmr/core"
import { installWorkspace } from "../src/workspace.js"
import { provisionAnalysis } from "../src/project.js"

// The real failed Manager scope, not a replacement miniature repository.
const read = [
  "AGENTS.md", "backend/AGENTS.md", "package.json", "knexfile.js", "backend/server.js",
  "backend/models/db.js", "backend/helpers/queryParser.js", "backend/helpers/contentUrls.js",
  "backend/helpers/readiness.js", "backend/utils/mailer.js", "backend/utils/r2Uploader.js",
  "backend/routes/activity.js", "backend/routes/subfields.js", "backend/routes/auth.js",
  "backend/routes/progress.js", "backend/routes/fields.js", "backend/routes/contents.js",
  "backend/routes/admin.js", "backend/middleware/auth.js", "backend/middleware/rateLimiters.js",
  "backend/middleware/authMiddleware.js", "database/migrations/20260923000002_baseline_schema.js",
  "database/migrations/20260923000003_drop_cover_image_url.js",
  "database/migrations/20261116000001_ensure_catalog_indexes.js",
  "database/migrations/20260926000001_password_reset.js",
  "database/migrations/20260923000001_fk_cascade.js", "scripts/import-sqlite-to-pg.js",
  "scripts/migrate-prod.js", "scripts/migrate-staging.js", "infra/README-portable.md",
  "infra/README-staging.md", "README.md", "docs/PROJECT_CONTEXT.md", "docs/TECHNICAL_CONTEXT.md",
  "frontend/AGENTS.md", "frontend/src/lib/api.js", "test/password-reset.test.js",
  "test/fields-boolean.sqlite.test.js", "test/insert-ids.sqlite.test.js",
  "test/import-sqlite-to-pg.test.js", "test/health-readiness.test.js", "test/migrate-prod.test.js",
  "test/readiness.sqlite.test.js", "test/baseline-indexes.test.js", "test/insert-ids.pg.test.js",
  "test/contents-search.pg.test.js", "test/upload-multer.test.js", "test/contents-search.sqlite.test.js",
  "test/audit.test.js", "test/api.test.js", "test/r2.test.js", "test/readiness.pg.test.js",
  "test/fields-boolean.pg.test.js", "test/frontend-api.test.js",
]

test("real Edulib analysis scope reaches dispatch without tests, staging or checkout writes", {
  skip: !process.env.GOAT_EDULIB_CHECKOUT,
}, async () => {
  const root = process.env.GOAT_EDULIB_CHECKOUT!
  const git = (...args:string[]) => execFileSync("git",args,{cwd:root,env:{...process.env,GIT_OPTIONAL_LOCKS:"0"}}).toString()
  assert.equal(git("branch","--show-current").trim(),"test/goat-beta")
  const before = git("status","--porcelain=v1")
  const sources = await Promise.all(read.map(path => readFile(join(root,path),"utf8")))
  assert.ok(sources.some(s => Buffer.byteLength(s) > 16384))
  assert.ok(sources.reduce((n,s) => n+Buffer.byteLength(s),0) > 256*1024)
  const instruction = await readFile(new URL("../../core/test/fixtures/edulib-discovery.md",import.meta.url),"utf8")
  // Controlled model responses for this specific archived Owner plan.
  const steps = instruction.split("## Execution Instructions\n")[1].split("\nPrefer the existing")[0]
    .split(/^\d+\. /m).map(s=>s.trim()).filter(Boolean)
  assert.equal(steps.length,8)
  const analysis = {tier:"L3",complexity:"complex",contextNeed:"extensive",risk:"low",reasons:["Migration discovery across components."],uncertainty:[]}
  const planned = steps.map((objective,i)=>({objective,dependsOn:i?[`task-${i}`]:[],constraints:["Discovery only."],
    deliverables:[objective],criteria:[objective],readOnly:true}))
  const assignments = steps.map(objective=>({objective,analysis,read,write:[]}))
  const ref = (modelID:string) => ({providerID:"fixture",modelID})
  const models = {manager:ref("manager"),l1:ref("worker"),l2:ref("middle"),l3:ref("senior"),auditor:ref("auditor")}
  const config = {...defaults,enabled:true,models}
  const session = {id:"parent",agent:"build",location:{directory:root},permissions:[],model:{providerID:"fixture",id:"manager"}}
  const hooks = new Map<string,(e:any)=>Promise<void>>()
  const toolHooks = new Map<string,(e:any)=>Promise<void>>()
  const actions:string[] = []
  let tool:any, dispatched = 0, workers = 0, denyRead = false
  const ctx = {
    location:{directory:root}, storage:{get:async()=>config},
    session:{get:async()=>session,hook:async(name:string,fn:any)=>hooks.set(name,fn),generate:async()=>({text:JSON.stringify({tasks:planned})}),
      context:async()=>[{id:"user",type:"user",text:instruction},{id:"manager",type:"assistant",model:session.model}]},
    permission:{assert:async(e:any)=>{actions.push(e.action);if (denyRead && e.action === "read") throw Error("Read permission denied")}},
    tool:{hook:async(name:string,fn:any)=>toolHooks.set(name,fn),transform:async(fn:any)=>fn({update:()=>{},add:(definition:any)=>{tool=definition}})},
  } as unknown as Plugin.Context
  await installWorkspace(ctx,async task => {
    dispatched++
    assert.deepEqual(task.files.map(f => f.source),sources)
    assert.deepEqual(task.schedule!.tasks[0].suites,[])
    const ws = provisionAnalysis(task,new AbortController().signal)
    const evidence = await ws.inspect()
    assert.equal(ws.path,"")
    assert.deepEqual(evidence.results,[])
    assert.deepEqual(evidence.changes,[])
    await assert.rejects(ws.replace(),/read-only/)
    const plan = await decideTask({instruction,config,userPlan:task.userPlan,assignments:task.schedule!.tasks,
      reasoner:{analyzeTask:()=>task.managerPlan!.analyses[0]},
      acceptanceCriteria:["Answer the original requirements with findings supported by authorized inputs and tool evidence; independent audit must confirm them. Do not modify files."]})
    assert.equal(plan.readiness,"ready",JSON.stringify(plan.scopeFindings))
    const host:ExecutionHost = {
      inventory:Object.values(models).map(m => ({...m,tools:true})),
      signal:new AbortController().signal,interruptWorkers:()=>{},
      verification:{inspect:ws.inspect,suiteResource:s=>s},
      runWorker:async ({reserve,model,text}) => {
        reserve();workers++
        assert.deepEqual(model,models.l3)
        assert.ok(text.includes(instruction.trim()))
        return undefined // Stop at actual core Worker dispatch; no fabricated findings/audit.
      },
      audit:async()=>assert.fail("No completed Worker result to audit"),
    }
    assert.equal(await executePlan(plan,{states:["queued","classifying"],models,budget:new RoleBudget(48),
      rework:false,verification:{kind:"analysis",project:task}},host),"interrupted")
    return {reason:"dispatch_observed"}
  })
  // Replay both the submitted test list and the now-optional analysis tests field.
  for (const tests of [read.filter(p => p.startsWith("test/")),undefined]) {
    await hooks.get("prompt")!({sessionID:"parent",messageID:"user",prompt:{text:instruction}})
    for (const input of [{pattern:"*",hidden:false,limit:100},{pattern:"**/*.{json,js,yml,yaml,toml,md,conf}",limit:180},
      {path:join(root,"AGENTS.md"),limit:1800},{path:"backend/AGENTS.md",limit:220}]) {
      const name = "pattern" in input ? "glob" : "read"
      const id = JSON.stringify(input)
      await toolHooks.get("execute.before")!({sessionID:"parent",tool:name,id,input})
      await toolHooks.get("execute.after")!({sessionID:"parent",tool:name,id,status:"completed",result:{content:[]}})
    }
    const result = await tool.execute({tasks:assignments,...(tests && {tests}),verification:{profile:"analysis"}},
      {sessionID:"parent",messageID:"manager",agent:"build",signal:new AbortController().signal})
    assert.equal(JSON.parse(result.content).reason,"dispatch_observed",result.content)
  }
  assert.equal(dispatched,2)
  assert.equal(workers,2)
  denyRead = true
  await hooks.get("prompt")!({sessionID:"parent",messageID:"user",prompt:{text:instruction}})
  const denied = await tool.execute({tasks:assignments,verification:{profile:"analysis"}},
    {sessionID:"parent",messageID:"manager",agent:"build",signal:new AbortController().signal})
  assert.equal(JSON.parse(denied.content).diagnostics.code,"GOAT_PERMISSION_DENIED")
  assert.equal(workers,2,"Native permission denial must prevent Worker dispatch")
  assert.ok(!actions.some(a => ["edit","write","goat_check","goat_unittest","goat_apply"].includes(a)))
  assert.deepEqual(await Promise.all(read.map(path => readFile(join(root,path),"utf8"))),sources)
  assert.equal(git("status","--porcelain=v1"),before)
})
