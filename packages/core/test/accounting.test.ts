import assert from "node:assert/strict"
import test from "node:test"
import { RoleBudget } from "../src/runtime.js"
import { projectSnapshot } from "../src/snapshot.js"

test("default accounting has no request/token ceiling and deduplicates cumulative observations", () => {
  const usage = new RoleBudget()
  for (let i = 1; i <= 100; i++) assert.equal(usage.reserve(),i)
  assert.equal(usage.observe("worker",146886),true)
  assert.equal(usage.observe("worker",146886),false)
  assert.equal(usage.observe("worker",100),false)
  assert.equal(usage.observe("auditor",20000),true)
  assert.equal(usage.observedTokens,166886)
  assert.throws(() => usage.observe("worker",NaN),/Invalid/)
})

test("an explicit owner request policy remains enforceable", () => {
  const usage = new RoleBudget(1)
  assert.equal(usage.reserve(),1)
  assert.throws(() => usage.reserve(),/exhausted/)
})

test("scoped snapshots accept edits beyond the former 16 KiB quota without expanding scope",async () => {
  const files = [{path:"source.txt",role:"edit" as const,source:"old"}]
  const snapshot = projectSnapshot(files,{objective:"Correct source",dependsOn:[],read:[],write:["source.txt"],criteria:["Correct"],suites:[]})
  const source = "correct\n".repeat(5000)
  await snapshot.replace(source,"source.txt")
  await assert.rejects(snapshot.replace(source,"outside.txt"),/Outside/)
  snapshot.commit(true)
  assert.equal(files[0].source,source)
})
