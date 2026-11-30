import assert from "node:assert/strict"
import test from "node:test"
import { AssignedFileAbsent, ProjectFileRefusal, projectSnapshot } from "@goatmr/core"
import { BrokerOutcomes, callKey } from "../src/broker.js"
import { syncProject } from "../src/project.js"

test("only one matching host record authenticates each persisted file result", () => {
  const input = {action:"read",path:"other"}
  const state = {input,status:"error",error:{message:"Outside assigned files"}}
  const key = callKey("message","call")
  const journal = () => {
    const records = new BrokerOutcomes()
    records.record(key,input,"error",state.error.message)
    return records
  }
  for (const wrong of [new BrokerOutcomes(),journal()]) {
    assert.throws(()=>wrong.consume(callKey("other","call"),state))
    assert.throws(()=>wrong.consume(callKey("message","other"),state))
  }
  assert.throws(()=>new BrokerOutcomes().consume(key,state),"no evidence in this session")
  assert.throws(()=>journal().consume(key,{...state,input:{...input,path:"allowed"}}))
  assert.throws(()=>journal().consume(key,{...state,status:"completed"}))
  assert.throws(()=>journal().consume(key,{...state,error:{message:"Different refusal"}}))
  const records = journal()
  assert.throws(()=>records.finish())
  records.consume(key,state)
  assert.throws(()=>records.consume(key,state))
  records.finish()
  const duplicate = journal()
  assert.throws(()=>duplicate.record(key,input,"error",state.error.message))
  assert.throws(()=>duplicate.consume(key,state))
  const success = new BrokerOutcomes()
  success.record(key,input,"completed","original")
  assert.throws(()=>success.consume(key,{input,status:"completed",content:[{type:"text",text:"altered"}]}))
})

test("only assigned absence stands for null at integration",async () => {
  const files = [{path:"new",source:null,role:"edit" as const}]
  const snapshot = projectSnapshot(files,{objective:"Create",read:[],write:["new"],criteria:["created"],suites:[],dependsOn:[]})
  await assert.rejects(snapshot.read("new"),AssignedFileAbsent)
  await assert.rejects(snapshot.read("other"),e=>e instanceof ProjectFileRefusal && !(e instanceof AssignedFileAbsent))
  for (const error of [new ProjectFileRefusal("Outside assigned files"),Error("disk failure")]) {
    await assert.rejects(syncProject({read:async()=>{throw error},replace:async()=>assert.fail("no writes")},
      files,files,new AbortController().signal),e=>e===error)
  }
})
