import { isDeepStrictEqual } from "node:util"
import { digest } from "@goatmr/core"

// One journal per native turn. Only the executor records operations; session
// history can consume a record, never create one. Poison on duplicate even
// if OpenCode converts the recording exception into an ordinary tool error.
export class BrokerOutcomes {
  private records = new Map<string, {input:unknown; status:string; resultSha256:string}>()
  private duplicate = false

  checkUnused(key:string) {
    if (this.records.has(key)) this.duplicate = true
    if (this.duplicate) throw Error("Duplicate brokered file operation")
  }
  record(key:string, input:unknown, status:"completed"|"error", result:string) {
    this.checkUnused(key)
    this.records.set(key,{input:structuredClone(input),status,resultSha256:digest(result)})
  }
  consume(key:string, state:{input:unknown;status:string;error?:{message:string};content?:readonly {type:string;text?:string}[]}) {
    const record = this.records.get(key)
    const result = state.status === "error" ? state.error?.message :
      state.content?.length === 1 && state.content[0].type === "text" ? state.content[0].text : undefined
    if (this.duplicate || !record || record.status !== state.status || !isDeepStrictEqual(record.input,state.input) ||
      result === undefined || record.resultSha256 !== digest(result)) {
      throw Error("File tool result not confirmed by broker")
    }
    this.records.delete(key)
  }
  finish() {
    if (this.duplicate || this.records.size) throw Error("Assistant response missing brokered file operation")
  }
}

export const callKey = (messageID:string,callID:string) => JSON.stringify([messageID,callID])
