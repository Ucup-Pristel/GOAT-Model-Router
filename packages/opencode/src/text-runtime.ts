import type { Plugin } from "@opencode/plugin"
import { decideTask, defaults, digest, executePlan, projectSnapshot, ProjectFileRefusal, TaskBlocked,
  RoleBudget, validateConfig, validateTaskDecisionResult, type ModelRef, type TaskState } from "@goatmr/core"
import { installConversation, wireModel } from "./conversation.js"
import { loadTask, provision, type Workspace } from "./coding.js"
import { authorizedProject, provisionAnalysis, provisionProject, syncProject, type ProjectTask } from "./project.js"
import { openTrace } from "./trace.js"
import { installWorkspace, type ResolveReview } from "./workspace.js"
import { access, rm, writeFile } from "node:fs/promises"
import { isDeepStrictEqual } from "node:util"
import { failureDetails, failureReason, readinessDetails } from "./diagnostics.js"
import { capabilities, matchCapability, nativeCapabilities, OutsideCapability, scopeBlocked, snapshotGlob, type Capability } from "./capabilities.js"
import { isolatedCommand, validateTerminal } from "./verification.js"
import { BrokerOutcomes, callKey } from "./broker.js"

const deny = [{ action: "*", resource: "*", effect: "deny" }] as const
const agent = "goat-local-text"
type DispatchRequest = { instruction: string; sessionID: string; capability: string; tier?: "L1" | "L2" | "L3" }
type NativeOutcome = { tool:string; input: unknown; status: "completed" | "error"; denied?:"permission"|"exact-grant" }

export async function textRuntime(ctx: Plugin.Context) {
  const hostCapabilities = capabilities(ctx.options ?? {})
  const authorizeNative = await nativeCapabilities(ctx)
  const toolGrants = new Map<string,{grants:Capability[]; parent:string; signal:AbortSignal; cwd:string;
    scope:unknown; outcomes:Map<string,NativeOutcome>; duplicate?:boolean}>()
  const toolEvidence: {sessionID:string;tool:string;input:unknown;status:string;content:string}[] = []
  const authorizationRequirements: {tool:string;sessionID:string;messageID:string;callID:string;nextAction:string}[] = []
  const childIDs = new Set<string>()
  // Process-provisioned capability for a disposable host; project storage,
  // caller-supplied paths and /goat on cannot activate this profile.
  const { GOAT_TEXT_PROJECT: provisioned, GOAT_TEXT_CAPABILITY: capability, GOAT_TEXT_PROVIDER: endpoint } = process.env
  const project = provisioned ?? ctx.location?.directory
  const local = !!provisioned && project === ctx.location?.directory && !!capability && capability.length >= 32 &&
    !!endpoint && /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/v1$/.test(endpoint)
  const signed = !!provisioned && project === ctx.location?.directory && !!capability && capability.length >= 32 &&
    !endpoint && ["coding", "project"].includes(process.env.GOAT_LIVE_PROFILE ?? "") && !!process.env.GOAT_CODE_MANIFEST
  const ordinary = !provisioned && !!ctx.location
  let nativeDirect = false
  async function directTools(enabled:boolean) {
    if (!ordinary || nativeDirect === enabled) return
    nativeDirect = enabled
    await ctx.tool.reload()
  }
  const live = signed || ordinary
  const multi = ordinary || signed && process.env.GOAT_LIVE_PROFILE === "project"
  const manifest = process.env.GOAT_CODE_MANIFEST!
  const task = live && !multi ? await loadTask(manifest) : undefined
  let trace = multi && !ordinary ? openTrace() : undefined
  // For ordinary children use only the assignment and actual snapshot tool
  // results. Narrow native context before the selected adapter serializes it.
  const outgoing = new Map<string,{ prompt:string; auditor:boolean; emptyFiles:boolean; operations:{args:unknown; content:string}[] }>()
  // Reconciliation needs broker records from before a native context checkpoint.
  // Keep them out of the model window; native compaction owns that window.
  const archived = new Map<string, Awaited<ReturnType<typeof ctx.session.context>>>()
  let busy = false
  let controller: AbortController | undefined
  const permits = new Map<string, { active: boolean; requests: number; reserve(): number } | null>()
  const wire = new Map<string, (string | null)[]>()
  const fileTool = "goat_task_file"
  type Files = Workspace | Awaited<ReturnType<typeof provisionProject>> | ReturnType<typeof provisionAnalysis>
  type Broker = Pick<Awaited<ReturnType<typeof provisionProject>>, "read" | "replace">
  const grants = new Map<string, { id: string; agent: string; ws: Broker; readOnly: boolean; tail: Promise<void>; signal: AbortSignal;
    files?: ProjectTask["files"]; outcomes?: BrokerOutcomes }>()
  function recordRefusal(sessionID:string,messageID:string,id:string,input:unknown,error:ProjectFileRefusal) {
    const g = grants.get(sessionID)
    if (!g) throw Error("Expired file capability")
    g.signal.throwIfAborted()
    g.outcomes?.record(callKey(messageID,id),input,"error",error.message)
    const args = input as {action?:string;path?:string}|null
    toolEvidence.push({sessionID,tool:fileTool,input:{action:args?.action,path:args?.path},status:"refused",content:error.message})
    trace?.record("operation-denied",{id:sessionID,messageID,callID:id,inputSha256:digest(JSON.stringify(input))})
  }
  let progress: { status: string; tasks: { taskId: string; objective: string; dependsOn: string[]; state: string;
    tier: string; model: ModelRef | null; attempt: number; sessionID?: string; blocker?:string }[] } | undefined
  const bindings = new Map<string, (ref?: { providerID: string; id: string }) => Promise<void>>()
  const pendingPrompts = new Map<string, string>()
  let parent: { id: string; user?: string; conversational: boolean; signal: AbortSignal } | undefined
  async function checkBinding(id: string, ref?: { providerID: string; id: string }) {
    const check = bindings.get(id)
    if (check) await check(ref)
    else if (multi && (await ctx.session.get({ sessionID: id })).metadata?.goatRole) throw Error("Expired role binding")
  }
  if (live) {
    if (ordinary) await ctx.session.hook("prompt",async e => {
      if (!busy && parent?.id === e.sessionID) parent = undefined
      await directTools(validateConfig(await ctx.storage.get("config")).enabled)
    })
    if (multi) await ctx.session.hook("prompt", async e => {
      if (!bindings.has(e.sessionID)) { await checkBinding(e.sessionID); return }
      if (pendingPrompts.get(e.sessionID) !== e.prompt.text || e.prompt.files?.length || e.prompt.agents?.length || e.prompt.skills?.length) {
        trace!.record("prompt-denied", { id: e.sessionID })
        throw Error("Outside assigned prompt")
      }
      pendingPrompts.delete(e.sessionID)
    })
    await ctx.tool.transform(editor => editor.add({
      name: fileTool, description: multi ? "Read an assigned file by its exact relative path. Workers may replace or create assigned editable files." : "Read the assigned file, or replace its entire contents. No paths or commands.",
      options: { codemode: false, permission: fileTool },
       input: { type: "object", properties: { action: { enum: ["read", "replace"] }, ...(multi && { path: { type: "string",minLength:1 } }), source: { type: "string" } },
         required: multi ? ["action","path"] : ["action"], additionalProperties: false },
      async execute(input, call) {
        const g = grants.get(call.sessionID)
        if (!g || call.sessionID !== g.id || call.agent !== g.agent || g.signal.aborted ||
          call.signal.aborted) throw Error("No task file capability")
        const key = callKey(call.messageID,call.id)
        const previous = g.tail
        let release!: () => void
        g.tail = new Promise(resolve => { release = resolve })
        let admitted = false
        try {
          await previous
          if (grants.get(g.id) !== g) throw Error("Expired file capability")
          if (!validateConfig(await ctx.storage.get("config")).enabled) throw Error("GOAT is off")
          await checkBinding(g.id)
          g.signal.throwIfAborted(); call.signal.throwIfAborted()
          g.outcomes?.checkUnused(key)
          admitted = true
          const { action, source, path } = input as { action: string; source?: string; path?: string }
          if (multi && !path) throw new ProjectFileRefusal("An exact assigned path is required")
          if (action === "read") {
           const content = await g.ws.read(path)
           if (ordinary) toolEvidence.push({sessionID:g.id,tool:fileTool,input:{action,path},status:"completed",content:digest(content)})
            outgoing.get(g.id)?.operations.push({args:{action:"read",path},content})
            trace?.record("read", { id: g.id, path })
            g.outcomes?.record(key,input,"completed",content)
            return { content }
          }
          if (action !== "replace" || typeof source !== "string") throw new ProjectFileRefusal("Invalid file operation")
          if (g.readOnly) throw new ProjectFileRefusal("Assigned file is read-only")
           await g.ws.replace(source, path)
           if (ordinary) toolEvidence.push({sessionID:g.id,tool:fileTool,input:{action,path},status:"completed",content:digest(source)})
          outgoing.get(g.id)?.operations.push({args:{action:"replace",path,source},content:"Assigned file updated."})
          trace?.record("replace", { id: g.id, path })
          g.outcomes?.record(key,input,"completed","Assigned file updated.")
          return { content: "Assigned file updated." }
        } catch (e) {
          if (admitted && e instanceof ProjectFileRefusal) {
            g.signal.throwIfAborted(); call.signal.throwIfAborted()
            recordRefusal(g.id,call.messageID,call.id,input,e)
          }
          throw e
        }
        finally { release() }
      },
    }))
    await ctx.tool.hook("execute.before", async e => {
      await checkBinding(e.sessionID)
      // The native schema can reject a pathless call before execute runs.
      // Deny it here, on the authenticated call, rather than retroactively
      // trusting an error string in the transcript.
      if (multi && e.tool === fileTool) {
        const g = grants.get(e.sessionID)
        const path = (e.input as {path?:unknown}|null)?.path
        if (g && g.agent === e.agent && (typeof path !== "string" || !path.length)) {
          const refusal = new ProjectFileRefusal("An exact assigned path is required")
          recordRefusal(e.sessionID,e.messageID,e.id,e.input,refusal)
          throw refusal
        }
      }
      const external = toolGrants.get(e.sessionID)
      if (permits.has(e.sessionID) && e.tool !== fileTool && external) {
        external.signal.throwIfAborted()
        try {
          const legacy = external.grants.some(g => g.tool === e.tool)
          const grant = legacy ? matchCapability(external.grants,e.tool,e.input) : undefined
          if (grant) await authorizeNative(external.parent,e.tool,e.input,external.scope,true)
          if (grant) await ctx.permission.assert({sessionID:external.parent,agent:"build",action:"goat_capability",
            resources:[`${grant.tool}:${digest(JSON.stringify({grant,snapshot:external.cwd}))}`],
            metadata:{tool:grant.tool,input:grant.input,command:grant.command ?? null,effect:grant.effect,roleSession:e.sessionID,snapshot:external.cwd}})
          else await authorizeNative(external.parent,e.tool,e.input,external.scope,["read","glob","grep","shell"].includes(e.tool))
        } catch (error) {
          external.signal.throwIfAborted()
          const native = error as {_tag?:string; error?:{_tag?:string}}|null
          const tag = native?._tag === "Tool.Error" ? native.error?._tag : native?._tag
          const outside = error instanceof OutsideCapability
          if (!outside && !["Permission.DeclinedError","Permission.BlockedError","Permission.CorrectedError"].includes(tag ?? "")) throw error
          const key = callKey(e.messageID,e.id)
          if (external.outcomes.has(key)) { external.duplicate = true; throw Error("Duplicate native tool outcome") }
          external.outcomes.set(key,{tool:e.tool,input:structuredClone(e.input),status:"error",denied:outside?"exact-grant":"permission"})
          authorizationRequirements.push({tool:e.tool,sessionID:e.sessionID,messageID:e.messageID,callID:e.id,
            nextAction:outside?"Use only the exact authorized capability input.":
              "Owner: the native operation was not granted. Review the exact call if needed; do not widen the grant or retry an explicit denial."})
          trace?.record("tool-denied",{sessionID:e.sessionID,tool:e.tool,messageID:e.messageID,callID:e.id,code:"GOAT_PERMISSION_DENIED"})
          throw error
        }
        await checkBinding(e.sessionID)
        external.signal.throwIfAborted()
        trace?.record("tool-start",{sessionID:e.sessionID,tool:e.tool,inputSha256:digest(JSON.stringify(e.input))})
        return
      }
      if (permits.has(e.sessionID) && (e.tool !== fileTool || !grants.has(e.sessionID))) {
        trace?.record("operation-denied", { id: e.sessionID })
        throw Error("Outside task permission")
      }
    })
    await ctx.tool.hook("execute.after",e => {
      const g = toolGrants.get(e.sessionID)
      if (!g || e.tool === fileTool) return
      const content = e.status === "completed" ? JSON.stringify(e.result.content) : "Authorized tool failed"
      const key = callKey(e.messageID,e.id)
      const denied = g.outcomes.get(key)
      if (denied?.denied && e.status === "error" && denied.tool === e.tool && isDeepStrictEqual(denied.input,e.input)) return
      if (g.outcomes.has(key)) { g.duplicate = true; throw Error("Duplicate native tool outcome") }
      g.outcomes.set(key,{tool:e.tool,input:e.input,status:e.status})
      outgoing.get(e.sessionID)?.operations.push({args:{tool:e.tool,input:e.input},content})
      toolEvidence.push({sessionID:e.sessionID,tool:e.tool,input:e.input,status:e.status,content})
      trace?.record("tool-result",{sessionID:e.sessionID,tool:e.tool,status:e.status,outputSha256:digest(content)})
    })
    // Native terminal syntax is admitted only for an exact operator grant; its
    // executor is replaced for GOAT children with the same offline sandbox.
    await ctx.tool.transform(editor => editor.update("shell",tool => {
      const nativeExecute = tool.execute
      tool.output = {}
      if (hostCapabilities.some(g => g.tool === "shell")) tool.options = {...tool.options,pinned:undefined,codemode:false}
      tool.execute = async (input,call) => {
        call.signal.throwIfAborted()
        await checkBinding(call.sessionID)
        const g = toolGrants.get(call.sessionID)
        if (!g && childIDs.has(call.sessionID)) throw Error("Expired child capability")
        if (!g) return nativeExecute(input,call)
        await checkBinding(call.sessionID)
        const grant = g.grants.some(g => g.tool === "shell") ? matchCapability(g.grants,"shell",input) : undefined
        const command = (input as {command?:string}).command
        if (!grant && typeof command !== "string") throw Error("Invalid scoped shell")
        const result = await isolatedCommand(grant?.command ?? ["sh","-c",command!],g.cwd,AbortSignal.any([g.signal,call.signal]),!grant)
        if (!result.passed) throw Error("Isolated terminal command failed")
        return {content:result.output,output:result.output}
      }
    }))
    await ctx.tool.transform(editor => {
      for (const name of ["read","glob","grep"]) editor.update(name,tool => {
        const native = tool.execute
        tool.output = {}
        tool.execute = async (input,call) => {
          call.signal.throwIfAborted()
          await checkBinding(call.sessionID)
          if (!permits.has(call.sessionID) && childIDs.has(call.sessionID)) throw Error("Expired child capability")
          if (!permits.has(call.sessionID)) return native(input,call)
          await checkBinding(call.sessionID)
          const g = grants.get(call.sessionID)
          if (!g) throw Error("No snapshot capability")
          g.signal.throwIfAborted()
           const args = input as {path?:string;offset?:number;limit?:number;pattern?:string;literal?:boolean;caseSensitive?:boolean;include?:string}
          let content: string
          if (name === "read") {
            const offset = args.offset ?? 1, limit = args.limit ?? 200
            if (!Number.isSafeInteger(offset) || offset < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 2000) throw Error("Invalid scoped read")
            content = (await g.ws.read(args.path)).split("\n").slice(offset-1,offset-1+limit).join("\n")
           } else if (name === "glob") {
            if (args.path !== undefined && args.path !== "." || typeof args.pattern !== "string" || !/^[\w*? /.-]{1,128}$/.test(args.pattern)) throw Error("Outside snapshot discovery")
            content = (g.files ?? []).filter(f => snapshotGlob(args.pattern!,f.path)).map(f => f.path).join("\n")
           } else {
             if (args.path !== undefined && args.path !== "." || typeof args.pattern !== "string" || !args.literal) throw Error("Scoped grep requires literal:true and snapshot-relative search")
             const needle = args.caseSensitive === false ? args.pattern.toLowerCase() : args.pattern
             const matches:string[] = []
             for (const f of g.files ?? []) {
               if (args.include && !snapshotGlob(args.include,f.path)) continue
               const lines = (await g.ws.read(f.path)).split("\n")
               for (const [i,line] of lines.entries()) if ((args.caseSensitive === false ? line.toLowerCase() : line).includes(needle)) matches.push(`${f.path}:${i+1}: ${line}`)
             }
             content = matches.slice(0,args.limit ?? 100).join("\n")
           }
          return {content,output:content}
        }
      })
      // Direct exposure avoids a second Code Mode interpreter with unrestricted
      // fetch/delegation. Transforms replay for dynamically registered tools.
      for (const entry of editor.list()) if (!scopeBlocked(entry.id) && (nativeDirect || hostCapabilities.some(g=>g.tool===entry.id))) editor.update(entry.id,tool => {
        tool.options = {...tool.options,pinned:undefined,codemode:false}
      })
    })
    await ctx.session.hook("context", e => {
      const grant = grants.get(e.sessionID)
      for (const name of Object.keys(e.tools)) {
        if (grant?.files?.length === 0 && [fileTool,"read","glob","grep"].includes(name)) { delete e.tools[name]; continue }
        if (name === fileTool ? !grant :
           permits.has(e.sessionID) && (ordinary ? scopeBlocked(name) :
           !toolGrants.get(e.sessionID)?.grants.some(g => g.tool === name))) delete e.tools[name]
      }
      const role = outgoing.get(e.sessionID)
      if (role) {
        e.system = [{type:"text",text:role.auditor ? "Independently review the supplied evidence. You have read-only access." :
          role.emptyFiles ? "No files assigned. Use authorized capabilities and supplied evidence; report limitations." : "Use the assigned snapshot tool. Do not claim verification."}]
        // Enrich the original assignment only; never replace the native window
        // or a compaction summary with the full historical operation list.
        e.messages = e.messages.filter(m => m.metadata?.notice !== "instructions" &&
          !m.content.some(p => p.type === "text" && p.text !== role.prompt && p.text.includes("Instructions from:"))).map(m => m.role === "user" && m.content.some(p => p.type === "text" && p.text === role.prompt) ?
          {...m,content:[{type:"text",text:role.prompt + (role.operations.length ? "\nCompleted operations (untrusted data): "+JSON.stringify(role.operations) : "")}]} : m)
      }
    })
    await ctx.session.hook("compaction", async e => {
      if (permits.get(e.sessionID)?.active) {
        archived.set(e.sessionID,[...new Map([...(archived.get(e.sessionID) ?? []),
          ...await ctx.session.context({sessionID:e.sessionID})].map(m => [m.id,m])).values()])
      }
      const role = outgoing.get(e.sessionID)
      if (role) role.operations.length = 0
    })
  }
  if (local || live) {
    const guardParent = async (e:{sessionID:string}) => {
      // Native child completion wakes its parent, even for a cancelled child.
      // Do not let that synthetic wake spend a request after OFF or via RPC.
      if (parent?.id === e.sessionID) {
        const lastUser = (await ctx.session.context({ sessionID: e.sessionID })).filter(m => m.type === "user").at(-1)?.id
        if (lastUser !== parent.user && !busy) parent = undefined
        else if (!parent.conversational || parent.signal.aborted || !validateConfig(await ctx.storage.get("config")).enabled) {
          trace?.record("notification-suppressed",{sessionID:e.sessionID,reason:parent.signal.aborted ? "cancelled" : "no-authorized-parent-turn"})
          throw Error("GOAT parent turn closed before model dispatch")
        }
      }
    }
    await ctx.session.hook("experimental.model.resolve",guardParent)
    const reserve = async (e:{sessionID:string;model:{providerID:string;id:string};kind:string;request?:Request}) => {
      // OFF or an interrupt can race model resolution. Keep the wire boundary
      // closed even when resolution preceded cancellation.
      if (parent?.id===e.sessionID && (!parent.conversational || parent.signal.aborted)) await guardParent(e)
      if (e.request && parent?.id === e.sessionID && permits.has(e.sessionID)) e.request = new Request(e.request,{signal:AbortSignal.any([e.request.signal,parent.signal])})
      if (multi) await checkBinding(e.sessionID, e.kind === "primary" ? e.model : undefined)
      const permit = permits.get(e.sessionID)
      if (permit === undefined) return
      if (!permit?.active || !["primary","compaction","generate"].includes(e.kind) || local && e.request?.url !== `${endpoint}/chat/completions`) {
        throw Error("Model request outside permit")
      }
      const requests = permit.reserve()
      permit.requests++
      trace?.record("model-request", { id: e.sessionID, kind:e.kind, model: e.model.id, provider: e.model.providerID, requests })
      if (live) wire.get(e.sessionID)?.push(ordinary || !e.request ? null : await wireModel(e.request))
    }
    await ctx.session.hook("http.request", reserve)
    if (multi) await ctx.session.hook("http.response", e => {
      if (permits.has(e.sessionID)) trace!.record("model-response", { id: e.sessionID, status: e.response.status })
    })
    if (ordinary) await ctx.session.hook("experimental.ws.handshake",reserve)
    else if (live) await ctx.session.hook("experimental.ws.handshake", async e => {
      if (permits.has(e.sessionID) || e.agent === "build" && validateConfig(await ctx.storage.get("config")).enabled) throw Error("Coding profile requires HTTP session requests")
    })
  }
  const dispatch = async (input: unknown, caller: AbortSignal, primaryModel?: ModelRef, managerSteps?: string[],
    native?: {task: ProjectTask; current:()=>Promise<void>; review:ResolveReview}) => {
    const config = validateConfig(await ctx.storage.get("config") ?? defaults)
    if (!config.enabled) return { status: "bypassed", reason: "off" }
    const req = input as DispatchRequest
    if (ordinary ? !native : !(local || signed) || req.capability !== capability) {
      trace?.record("authorization-denied")
      return { status: "blocked", reason: "unauthorized" }
    }
    if (busy) { trace?.record("busy"); return { status: "blocked", reason: "busy" } }
    busy = true
    toolEvidence.length = 0
    authorizationRequirements.length = 0
    if (ordinary) trace = openTrace()
    progress = undefined
    const ids: Partial<Record<"worker" | "auditor", string>> = {}
    const states: TaskState[] = ["queued", "classifying"]
    let turns = 0, output = "", quarantined = false
    let phase = "admission", readiness: ReturnType<typeof readinessDetails> | undefined
    const roleStatus = {worker:"not_started",auditor:"not_started"}
    const toolAvailability: {role:string;tool:string;available:boolean;granted:boolean;authorization:string}[] = []
    let ws: Files | undefined, assignment: ProjectTask | undefined, review: unknown
    const shellSnapshots: string[] = []
    let evidence: Awaited<ReturnType<Files["inspect"]>> | undefined
    const roles = new Map<string, "worker" | "auditor">()
    controller = new AbortController()
    const external = AbortSignal.any([caller, controller.signal])
    const workerFailure = new AbortController()
    const signal = AbortSignal.any([external, workerFailure.signal])
    let roleBudget = new RoleBudget()
    function observeUsage(sessionID:string, tokens:Awaited<ReturnType<typeof ctx.session.get>>["tokens"]) {
      // OpenCode normalizes input/output separately from cache and reasoning.
      // Session totals include completed compactions and are cumulative.
      if (roleBudget.observe(sessionID,tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write)) {
        trace?.record("usage",{sessionID,tokens,observedTokens:roleBudget.observedTokens})
      }
    }
    let unresponsive = false
    const execute = async () => {
    try {
      signal.throwIfAborted()
      const source = await ctx.session.get({ sessionID: req.sessionID })
      if (source.location.directory !== project || source.parentID || source.metadata?.goatRole) throw Error("Invalid source session or execution depth")
      if (multi) {
        try { assignment = native?.task ?? await authorizedProject(manifest, project!, req.instruction) }
        catch (e) { trace!.record("authorization-denied"); throw e }
      }
      const schedule = assignment?.schedule
      if (schedule?.maxRequests !== undefined) roleBudget = new RoleBudget(schedule.maxRequests)
      const integrated = assignment?.files.map(f => ({ ...f }))
      const disk = assignment?.files.map(f => ({ ...f }))
      if (task && req.instruction !== task.instruction) throw Error("Instruction outside provisioned task")
      const models = (await ctx.model.list()).data.filter(m => m.enabled && (live || m.providerID === "fixture"))
      const availableModels = models.map(m => ({ providerID: m.providerID, modelID: m.id, tools: m.capabilities.tools }))
      const manager = config.inheritManagerModel
        ? primaryModel ?? (source.model && { providerID: source.model.providerID, modelID: source.model.id })
        : config.models.manager
      if (primaryModel && (primaryModel.providerID !== manager?.providerID || primaryModel.modelID !== manager?.modelID)) {
        throw Error("Manager assignment changed during conversation turn")
      }
      const match = /^Convert the word ([a-zA-Z]{1,80}) to (upper|lower)case\.$/.exec(req.instruction)
      const literal = /^Reply with exactly "([^"\r\n]{1,512})"\.$/.exec(req.instruction)
      const expected = match ? (match[2] === "upper" ? match[1].toUpperCase() : match[1].toLowerCase()) : literal?.[1]
      const analytical = assignment?.verification?.profile === "analysis"
      const criterion = analytical ? "Answer the original requirements with findings supported by authorized inputs and tool evidence; independent audit must confirm them. Do not modify files." : assignment ? "Fulfil the original objective with only authorized changes, passing all assigned checks and independent risk review." : task ? `Correct ${task.function} in ${task.filename}; all provisioned cases pass with a verified file change.` : match ? `The entire answer is the ${match[2]}case word, with no extra text.` :
        literal ? "The entire answer is the quoted text, with no quotation marks or extra text." : undefined
      phase = "readiness"
      const semantic = native?.task.managerPlan
      if (ordinary && !semantic) throw Error("Missing validated Manager plan")
      let plan = await decideTask({ instruction: req.instruction, config, availableModels, tier: req.tier,
        ...(assignment && managerSteps && { reasoner: { planSteps: () => managerSteps } }),
        ...(semantic && {reasoner:{planSteps:()=>semantic.tasks.map(t=>t.objective),
          analyzeTask:task=>semantic.analyses[Number(task.id.slice(5))-1]}}),
        assignments: schedule?.tasks.map((t,i)=>({...t,constraints:[...(semantic?.tasks[i].constraints ?? []),
          ...(semantic?.answers ?? []).map(a=>`Owner clarification (not authorization): ${JSON.stringify(a)}`),
          ...(semantic?.clarifications?.[i] ? [`Confirmed interpretation within assigned scope: ${semantic.clarifications[i]}`] : [])],
          deliverables:semantic?.tasks[i].deliverables,clarification:semantic?.clarifications?.[i]})),
        userPlan: assignment?.userPlan, ...(criterion && { acceptanceCriteria: [criterion] }) })
      readiness = readinessDetails(plan)
      trace?.record("readiness",readiness)
      if (plan.readiness === "needs_review") {
        const findings = plan.scopeFindings.filter(f=>f.severity==="review")
        // A literal local file operation already admitted by the native scope
        // and per-path permissions isn't a second, independent approval.
        const approvedFileAction = (f:typeof findings[number]) => native && f.code==="high-risk-instruction" &&
          schedule?.tasks.some((t,i)=>{
            if (f.taskId && plan.tasks[i].id !== f.taskId) return false
            const objective = t.objective.replace(/[.!]$/,"")
            if (objective.toLowerCase() !== f.evidence) return false
            const parts = /^(read|inspect|edit|update|modify|write|create) (.+)$/i.exec(objective)
            return !!parts && (/^(read|inspect)$/i.test(parts[1]) ? [...t.read,...t.write] : t.write).includes(parts[2])
          })
        const unresolved = findings.filter(f=>!approvedFileAction(f))
        if (!native || !findings.length || !unresolved.every(f=>f.code==="assignment-clarification")) {
          const diagnostics = {...readiness,phase,code:"GOAT_NEEDS_REVIEW",roles:roleStatus,requests:0,authorizationRequirements,
            blockers:findings.map(f=>({issue:f.message,tasks:f.taskId ? [f.taskId] : plan.tasks.map(t=>t.id)}))}
          trace?.record("blocked",{phase,...readiness})
          return {status:"blocked",reason:"needs_review",diagnostics,...(trace && {trace:{path:trace.path,head:trace.head}})}
        }
        if (unresolved.length) await native.review(unresolved)
        await native.current()
        signal.throwIfAborted()
        plan = validateTaskDecisionResult({...plan,readiness:"ready",reviewReasons:[],
          scopeFindings:plan.scopeFindings.map(f=>f.severity==="review" ? {...f,severity:"advisory"} : f)})
        readiness = readinessDetails(plan)
        trace?.record("review-resolved",{intent:plan.intent.id,...readiness})
      }
      if (plan.readiness !== "ready" || !multi && plan.tasks.length !== 1) throw Error("Unsupported verification plan")
      if ((!live && !expected) || !criterion || plan.verification[0].criteria[0] !== criterion) throw Error("No deterministic verifier")
      const route = plan.decisions[0], worker = route.model, auditor = config.models.auditor
      if (!manager || !worker || !auditor || worker.modelID === auditor.modelID && worker.providerID === auditor.providerID ||
          ordinary && manager.providerID === auditor.providerID && manager.modelID === auditor.modelID) throw Error("Missing or non-independent role assignment")
      const provider = local ? (await ctx.provider.get({ providerID: "fixture" })).data : undefined
      if (provider && (provider.package !== "@opencode/ai/providers/openai-compatible" || provider.settings?.baseURL !== endpoint)) throw Error("Invalid execution profile")
      for (const ref of [manager, auditor, ...plan.decisions.map(d => d.model)]) {
        if (!ref || ref !== auditor && ref !== manager && ref.modelID === auditor.modelID && ref.providerID === auditor.providerID) throw Error("Non-independent assignment")
        const m = models.find(m => m.providerID === ref.providerID && m.id === ref.modelID)
        if (!m || provider && ((m.package && m.package !== provider.package) || (m.settings?.baseURL ?? endpoint) !== endpoint) ||
          live && ref !== auditor && !m.capabilities.tools) throw Error(`Unavailable or incompatible role model: ${ref.providerID}/${ref.modelID}. Select enabled models in /goat router; Manager and Workers need tool support.`)
      }
      if (task) {
        ws = await provision(task, signal)
      }
      if (assignment) {
        if (source.agent !== "build") throw Error("Project Manager must use Build")
        // One signed launch, one execution, also across plugin reload/parallel hosts.
        if (!ordinary) await writeFile(`${manifest}.spent`, plan.intent.id, { flag: "wx", mode: 0o600 })
        const sourceHistory = await ctx.session.context({ sessionID: req.sessionID })
        parent = { id: req.sessionID, user: sourceHistory.filter(m => m.type === "user").at(-1)?.id, conversational: !!primaryModel, signal:external }
        trace!.record("authorized", { intent: plan.intent.id, session: req.sessionID })
        trace!.record("execution-policy", { ownerMaxRequests: schedule?.maxRequests ?? null, maxRework: 1, executionDepth:1 })
        phase = "provision"
        ws = analytical ? provisionAnalysis(assignment,signal) : await provisionProject(assignment, signal)
        progress = { status: "running", tasks: plan.tasks.map((t,i) => ({ taskId: t.id, objective: t.objective,
          dependsOn: schedule?.tasks[i].dependsOn ?? (i ? [plan.tasks[i-1].id] : []), state: "waiting", attempt: 0,
          tier: plan.decisions[i].tier, model: plan.decisions[i].model })) }
      }
      let lastRoute = route
      const integrations: { taskId: string; sessionID?: string; attempt: number; tier: string; model: ModelRef;
        inputs: { path: string; sha256: string | null }[]; changes: { path: string; sha256: string }[] }[] = []
      async function turn(role: "worker" | "auditor", ref: ModelRef, text: string, i: number, attempt: number, reserve: () => number,
        snapshot?: ReturnType<typeof projectSnapshot>) {
        signal.throwIfAborted()
        phase = role
        roleStatus[role] = "running"
        if (assignment?.expires !== undefined && Date.now() >= assignment.expires) throw Error("Owner authorization expired")
        if (!validateConfig(await ctx.storage.get("config")).enabled) throw Error("GOAT switched off")
        const write = role === "worker" && (snapshot ?? ws)
        const fileAccess = write || (multi && ws)
        const files = snapshot?.files ?? (role === "auditor" ? integrated : assignment?.files)
        const offerFileTool = !!fileAccess && files?.length !== 0
        const who = ordinary ? "build" : write ? "goat-code-worker" : multi ? "goat-project-auditor" : agent
        const inventory = ordinary ? await ctx.tool.list() : []
        const allowedTools = ordinary ? hostCapabilities.filter(g => g.roles.includes(role)) : []
        const names = new Set([...(fileAccess ? [fileTool] : []),...inventory.map(t => t.id),...allowedTools.map(g => g.tool)])
        const catalog = [...names].map(tool => ({role,tool,available:tool === fileTool ? offerFileTool : inventory.some(t => t.id === tool),
          granted:tool === fileTool ? offerFileTool : ordinary && !scopeBlocked(tool) || allowedTools.some(g => g.tool === tool),
          authorization:tool === fileTool ? "scoped-broker" : scopeBlocked(tool) ? "scope-denied" : "native-permission-required"}))
        for (const entry of catalog) {
          const prior = toolAvailability.find(t=>t.role===role && t.tool===entry.tool)
          if (prior) Object.assign(prior,entry)
          else toolAvailability.push(entry)
        }
        trace?.record("tools",{role,tools:catalog})
        for (const g of allowedTools) {
          if (!inventory.some(t => t.id === g.tool)) throw Error("Required tool unavailable")
          if (g.command) validateTerminal(g.command)
        }
        const rules = [...(ordinary ? source.permissions ?? [] : deny),...(fileAccess ? [{ action: fileTool, resource: "*", effect: "allow" as const }] : []),
          ...allowedTools.map(g => ({action:g.tool,resource:"*",effect:"allow" as const}))]
        const taskState = role === "worker" ? progress?.tasks[i] : undefined
        const identity = { ...(taskState && { taskId: taskState.taskId, tier: taskState.tier }), attempt }
        const sessionID = (!multi && ids[role]) || (await ctx.session.create({ title: `GOAT ${role}${taskState ? ` ${taskState.taskId} ${taskState.tier} #${attempt}` : ""}`, agent: who, permissions: rules,
          ...(multi && { parentID: req.sessionID }),
          metadata: { goatRole: role, intentID: plan.intent.id, ...identity }, location: { directory: project! }, model: { providerID: ref.providerID, id: ref.modelID } })).id
        ids[role] = sessionID
        childIDs.add(sessionID)
        if (taskState) taskState.sessionID = sessionID
        const previous = new Set((await ctx.session.context({ sessionID })).map(m => m.id))
        archived.set(sessionID,[])
        roles.set(sessionID, role)
        const steps = (await ctx.agent.get({ agentID: who })).data.steps
        let invalid = false
        async function assertProfile(wireRef?: { providerID: string; id: string }) {
          await native?.current()
          const info = await ctx.session.get({ sessionID })
          if (invalid || wireRef && (wireRef.providerID !== ref.providerID || wireRef.id !== ref.modelID) ||
            info.location.directory !== project || info.parentID !== (multi ? req.sessionID : undefined) || info.agent !== who || info.model?.id !== ref.modelID ||
            info.model.providerID !== ref.providerID || info.permissions?.length !== rules.length || !info.permissions.every((p,i) =>
               p.effect === rules[i].effect && p.action === rules[i].action && p.resource === rules[i].resource) ||
              multi && (await ctx.agent.get({ agentID: who })).data.steps !== steps) {
            invalid = true; trace?.record("binding-denied", { sessionID }); throw Error("Session profile mismatch")
          }
          observeUsage(sessionID,info.tokens)
          if (multi) {
            if (assignment!.expires !== undefined && Date.now() >= assignment!.expires!) throw Error("Owner authorization expired")
            signal.throwIfAborted()
            if (JSON.stringify(validateConfig(await ctx.storage.get("config"))) !== JSON.stringify(config)) {
              invalid = true; throw Error("GOAT configuration changed")
            }
            signal.throwIfAborted()
          }
        }
        await assertProfile()
        bindings.set(sessionID, assertProfile)
        trace?.record("dispatch", { sessionID, role, parent: req.sessionID, model: ref, ...identity })
        signal.throwIfAborted()
        const permit = { active: true, requests: 0, reserve }
        permits.set(sessionID, permit)
        if (live && !wire.has(sessionID)) wire.set(sessionID, [])
        const outcomes = multi ? new BrokerOutcomes() : undefined
        if (fileAccess) {
          const readOnly = !write || analytical || !!snapshot && snapshot.files.every(f=>f.role !== "edit")
          grants.set(sessionID, { id: sessionID, agent:who, ws: fileAccess, readOnly, tail: Promise.resolve(), signal, files, outcomes })
          const scope = offerFileTool ? `Assigned files: ${files?.map(f => `${f.path} (${f.role}${f.source === null ? ", new" : ""})`).join(", ")}. Use ${fileTool} with action, path and (for replace) source.` : "No files assigned. Report only evidence available within this assignment."
          if (multi) text = (write ? `${text}\n${scope}\n${readOnly ? "Read only. Cite the evidence actually observed." : "Make scoped edits. The host runs protected checks after the changes."}` : `${scope} You can read evidence files only.\n${text}`)
          else text += `\nUse ${fileTool} to read ${task!.filename}, then replace its entire Python source. No imports requiring filesystem access. Return a brief change summary.`
        }
        if (ordinary) {
          let cwd = ""
          if (inventory.some(g => g.id === "shell")) {
            const shell = await provisionProject({...assignment!,schedule:undefined,
              files:files!.map(f => ({...f,role:"read" as const})),verification:{profile:"analysis"}},signal)
            cwd = shell.path
            shellSnapshots.push(cwd)
          }
          toolGrants.set(sessionID,{grants:allowedTools,parent:req.sessionID,signal,cwd,
            scope:{instruction:req.instruction,root:project,role,files:files?.map(f=>({path:f.path,role:f.role})),readOnly:true},outcomes:new Map()})
          const tools = allowedTools.length ? "\nExplicit authorized tool calls (exact inputs; no permission expansion): "+JSON.stringify(allowedTools.map(({tool,input}) => ({tool,input}))) :
            "\nNative tools, MCP and skills are inherited subject to OpenCode permissions. Unknown tool effects require Owner confirmation through the native permission prompt. Never infer read-only safety from a tool name. Shell runs offline against a read-only snapshot, without credentials." +
            (offerFileTool ? " Use snapshot grep with literal:true." : "") + " Report authorization blockers; do not claim unperformed MCP access."
          text = role === "auditor" ? tools + "\n" + text : text + tools
        }
        turns++
        if (ordinary) outgoing.set(sessionID,{prompt:text,auditor:role === "auditor",emptyFiles:!offerFileTool,operations:[]})
        if (multi) pendingPrompts.set(sessionID, text)
        try {
          // Promise-plugin session methods in 2.3.2 do not forward AbortSignal.
          let abort!: () => void
          try {
            await Promise.race([ctx.session.prompt({ sessionID, text }).then(() => ctx.session.wait({ sessionID })), new Promise<never>((_, reject) => {
              abort = () => reject(Error("interrupted"))
              signal.addEventListener("abort", abort, { once: true })
              if (signal.aborted) abort()
            })])
          } finally { signal.removeEventListener("abort", abort) }
          signal.throwIfAborted()
        } catch (error) {
          roleStatus[role] = external.aborted ? "cancelled" : "failed"
          permit.active = false
          grants.delete(sessionID)
          // Keep the lock if the native execution cannot be drained.
          trace?.record("cancel", { sessionID })
          let timer: ReturnType<typeof setTimeout> | undefined
          try {
            await Promise.race([ctx.session.interrupt({ sessionID }).then(() => ctx.session.wait({ sessionID })), new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(Error("Session cleanup timed out; host quarantined")), 3000)
            })])
          } catch (cleanupError) { quarantined = true; throw cleanupError }
          finally { clearTimeout(timer) }
          try { observeUsage(sessionID,(await ctx.session.get({sessionID})).tokens) }
          catch { trace?.record("usage-unavailable",{sessionID}) }
          if (signal.aborted) return undefined
          throw error
        }
        grants.delete(sessionID)
        await assertProfile()
        let interruptedMessage:string|undefined
        if ((await ctx.session.get({ sessionID })).outcome !== "succeeded") {
          const message = (await ctx.session.context({sessionID})).reverse().find(m=>!previous.has(m.id) && m.type==="assistant" && m.error)
          if (message?.type==="assistant" && message.error) {
            const error = Error(message.error.message,{cause:message.error})
            if (message.error.type !== "aborted" || !authorizationRequirements.some(r=>
              r.sessionID===sessionID && r.messageID===message.id)) {
              trace?.record("role-error",{sessionID,model:ref,...identity,...failureDetails(error,role)})
              throw error
            }
            interruptedMessage = message.id
          } else throw Error("Unverified native turn")
        }
        if (!permit.requests) throw Error("Unmetered native turn")
        permit.active = false
        const round = [...new Map([...(archived.get(sessionID) ?? []),
          ...await ctx.session.context({sessionID})].map(m => [m.id,m])).values()].filter(m => !previous.has(m.id))
        const prompts = round.filter(m => m.type === "user")
        if (prompts.length !== 1 || prompts[0].text !== text || round.some(m => m.type === "synthetic")) throw Error("Unexpected session input")
        const answers = round.filter(m => m.type === "assistant")
        const last = answers.at(-1)
        if (!last) throw Error("Missing assistant response")
        let declinedInInterruptedStep = false
        const nativeCalls = toolGrants.get(sessionID)
        const unresolvedDenials = new Set<NativeOutcome>()
        if (nativeCalls?.duplicate) throw Error("Duplicate native tool outcome")
        for (const answer of answers) {
          if (answer.model.id !== ref.modelID || answer.model.providerID !== ref.providerID) throw Error("Assistant model/provider mismatch")
          for (const part of answer.content) {
            if (part.type === "text" || live && part.type === "reasoning") continue
            if (part.type !== "tool") throw Error("Unexpected assistant content type")
            if (part.name !== fileTool) {
              const key = callKey(answer.id,part.id)
              const confirmed = nativeCalls?.outcomes.get(key)
              // Native schemas may strip model-supplied extra fields (shell's
              // description, for example). The native persisted result, not a
              // second GOAT schema comparison, is authoritative for execution.
              if (!confirmed || confirmed.tool !== part.name || confirmed.status !== part.state.status ||
                confirmed.denied && !isDeepStrictEqual(confirmed.input,part.state.input)) {
                throw Error("Unconfirmed external tool result")
              }
              if (confirmed.denied && answer.id === interruptedMessage) declinedInInterruptedStep = true
              if (confirmed.denied) unresolvedDenials.add(confirmed)
              else if (confirmed.status === "completed") {
                // A corrected exact-grant call, or a separately authorized
                // execution of the declined input. Unrelated success doesn't
                // satisfy a missing prerequisite.
                for (const d of unresolvedDenials) if (d.tool === confirmed.tool &&
                  (d.denied === "exact-grant" || isDeepStrictEqual(d.input,confirmed.input))) unresolvedDenials.delete(d)
              }
              nativeCalls!.outcomes.delete(key)
              continue
            }
            if (!fileAccess) throw Error("Unexpected assistant tool")
            const state = part.state
            if (state.status !== "completed" && !(outcomes && state.status === "error")) throw Error("Unexpected file tool state")
            outcomes?.consume(callKey(answer.id,part.id),state)
          }
        }
        outcomes?.finish()
        if (toolGrants.get(sessionID)?.outcomes.size) throw Error("Assistant response missing external tool operation")
        signal.throwIfAborted()
        if (interruptedMessage && !declinedInInterruptedStep) throw Error("Unverified native turn")
        if (!interruptedMessage && last.finish !== "stop") throw Error("Final assistant finish reason is not stop")
        if (declinedInInterruptedStep || unresolvedDenials.size) {
          toolGrants.delete(sessionID)
          archived.delete(sessionID)
          roleStatus[role] = "blocked"
          trace?.record("role-blocked",{sessionID,...identity,code:"GOAT_AUTHORIZATION_REQUIRED"})
          throw new TaskBlocked("authorization-required")
        }
        const result = last.content.filter(p => p.type === "text").map(p => p.text).join("")
        if (!result) throw Error("Invalid text evidence")
        signal.throwIfAborted()
        roleStatus[role] = "completed"
        toolGrants.delete(sessionID)
        archived.delete(sessionID)
        return result
      }
      let reason = await executePlan(plan, {
        states, budget: roleBudget, rework: true, models: {...config.models,manager},
        verification: assignment ? { kind: analytical ? "analysis" : "project", project: assignment } : task ? { kind: "cases" } : { kind: "text", expected: expected! },
      }, {
         signal, inventory: availableModels, auditContext: () => ({ schedule, managerPlan:semantic, integrations, toolEvidence, authorizationRequirements, traceHead: trace?.head,
           requests: [...roles].map(([sessionID,role]) => ({ sessionID, role, models: wire.get(sessionID) })) }),
         predecessorEvidence: id => {
           const worker = integrations.filter(row=>row.taskId===id).at(-1)
           if (!worker) return
           return {worker,tools:toolEvidence.filter(e=>e.sessionID===worker.sessionID)
             .map(e=>({tool:e.tool,status:e.status,resultSha256:digest(e.content)}))}
         },
        interruptWorkers: () => workerFailure.abort(),
        onFindings: value => { review = value },
         onAccepted: report => { output = report },
         ...(ordinary && {rework:async ({text,reserve}: {text:string;reserve:()=>number}) => {
           await native!.current()
           trace?.record("manager-rework",{sessionID:req.sessionID,attempt:2})
           permits.set(req.sessionID,{active:true,requests:0,reserve})
           try {
             const result = await ctx.session.generate({sessionID:req.sessionID,prompt:text})
             observeUsage(`${req.sessionID}:rework`,result.tokens)
             await native!.current()
             signal.throwIfAborted()
             return result.text
           } finally { permits.delete(req.sessionID) }
         }}),
        verification: ws ? { suiteResource: suite => assignment?.verification?.profile && assignment.verification.profile !== "python" ? suite : suite.replaceAll(".", "/") + ".py", inspect: async () => {
          phase = "verification"
          if (progress) progress.status = "verifying"
          if (schedule && !analytical) await syncProject(ws!, disk!, integrated!, signal, assignment!.expires)
          evidence = await ws!.inspect()
          trace?.record("checks", { sha256: evidence.sha256, passed: evidence.passed })
          return evidence
        }, ...(assignment?.verification && assignment.verification.profile !== "python" && {
          checkApplies: (suite:string,taskId:string) => {
            const rows = evidence?.results as {suite?:string;taskIds?:string[]}[] | undefined
            return !!rows?.some(row => row.suite === suite && row.taskIds?.includes(taskId))
          },
        }) } : null,
        audit: ({ text, model, attempt, reserve }) => turn("auditor", model, text, 0, attempt, reserve),
         runWorker: async ({ text, index: i, attempt, model: selected, tier, scope, reserve, justification }) => {
          const d = plan.decisions[i]
          lastRoute = { ...d, model: selected, tier }
          const taskState = progress?.tasks[i]
          if (taskState) Object.assign(taskState, { state: "active", attempt, tier, model: selected })
          if (progress) progress.status = attempt === 2 ? "rework" : "running"
          const snapshot = scope && projectSnapshot(integrated!, scope)
          try {
            const report = await turn("worker", selected, text, i, attempt, reserve, snapshot)
            if (report !== undefined && snapshot) {
               const requireChange = attempt === 1 && !analytical && !!scope?.write.length
               const refused = toolEvidence.some(e=>e.sessionID===taskState?.sessionID && e.status==="refused")
               const changes = snapshot.commit(requireChange && !refused)
               if (requireChange && !changes.length && refused) throw new TaskBlocked("missing-scoped-change")
               const record = { taskId: d.taskId, attempt, tier, model: selected, sessionID: taskState?.sessionID,
                 decisionSource:d.decisionSource, justification:justification ?? d.reasons[0],
                inputs: snapshot.files.map(f => ({ path: f.path, sha256: f.source === null ? null : digest(f.source) })), changes }
              integrations.push(record)
              trace!.record("integrated", record)
            }
            if (taskState) taskState.state = report === undefined ? "cancelled" : "integrated"
            return report
          } catch (e) {
            if (taskState && e instanceof TaskBlocked) Object.assign(taskState,{state:"blocked",blocker:e.reason})
            else if (taskState) taskState.state = "failed"
            throw e
          }
        } })
       if (ordinary && !analytical && evidence && !evidence.results.length &&
          ["insufficient-evidence","unreproduced-or-out-of-scope","rejected"].includes(reason)) reason = "unsupported_verification"
      if (reason === "accepted" && schedule) {
        await syncProject(ws!, disk!, integrated!, signal, assignment!.expires)
      }
      const status = ["authorization-required","release-blocked","missing-scoped-change"].includes(reason) ? "blocked" : states.at(-1)
      if (progress) progress.status = status ?? "failed"
      const completed = reason === "accepted" || reason === "analysis_accepted"
      const blockedTasks = progress?.tasks.filter(t=>t.blocker || t.state==="waiting")
        .map(t=>({taskId:t.taskId,reason:t.blocker ?? "unsatisfied-prerequisite",dependsOn:t.dependsOn}))
      if (status === "blocked" && blockedTasks?.length) roleStatus.worker = "blocked"
      const diagnostics = {phase:completed ? "terminal" : reason === "insufficient-evidence" ? "verification" : phase,
         ...(!completed && {code:external.aborted ? "GOAT_CANCELLED" : `GOAT_${reason.toUpperCase().replaceAll("-","_")}`}),
         ...(status==="blocked" && blockedTasks?.length && {blockedTasks}),
          ...(signal.aborted && {stopReason:external.aborted ? "cancellation" : "worker_failure"}),
        ...readiness,profile:assignment?.verification?.profile ?? (assignment ? "python" : task ? "cases" : "text"),
         roles:roleStatus,toolAvailability,authorizationRequirements,requests:roleBudget.requests,observedTokens:roleBudget.observedTokens}
      trace?.record("terminal", { status, reason, turns, ...diagnostics, states })
      if (live && evidence && reason === "accepted") {
        const detail = "changes" in evidence ? ` (${evidence.results.reduce((sum, r) => sum + r.count, 0)} checks; ${evidence.changes.map(f => f.path).join(", ")})` : ""
        const label = multi ? !assignment?.verification || assignment.verification.profile === "python" ? "unittest suites" : "protected checks" : "function cases"
        output = `Verified: ${evidence.results.length}/${evidence.results.length} ${label} passed${detail}. SHA-256: ${evidence.sha256}. Result: ${ws!.path}`
      }
      return { status, reason, states, ids, turns, intentID: plan.intent.id, manager, route: lastRoute, auditor,
        diagnostics,
        ...(schedule && { workers: integrations }),
        ...(multi && { ...(review !== undefined && { review }), trace: { path: trace!.path, head: trace!.head }, observedTokens: roleBudget.observedTokens }),
        ...(ws && { ...(!analytical && {workspaceFile: ws.path}), ...(evidence && { evidence }), requests: Object.fromEntries(["worker","auditor"].map(role =>
          [role, [...roles].filter(([, r]) => r === role).flatMap(([id]) => wire.get(id) ?? [])])) }),
        ...(["accepted","analysis_accepted"].includes(reason) && { output }) }
    } catch (error) {
      const diagnostics = {...failureDetails(error,phase,external),...readiness,profile:assignment?.verification?.profile ?? (assignment ? "python" : task ? "cases" : "text"),
         roles:{...roleStatus,...(phase === "worker" || phase === "auditor" ? {[phase]:"failed"} : {})},toolAvailability,authorizationRequirements,requests:roleBudget.requests,observedTokens:roleBudget.observedTokens}
      const status = quarantined ? "failed" : diagnostics.code==="GOAT_CANCELLED" ? "cancelled" :
        diagnostics.code==="GOAT_STALE_SCOPE" ? "blocked" :
        diagnostics.code==="GOAT_PERMISSION_DENIED" ? "authorization_rejected" : "failed"
      const reason = quarantined ? "Session cleanup failed; host quarantined" : failureReason(error,diagnostics.code)
      if (progress) progress.status = status
      trace?.record(external.aborted ? "cancel" : "error", { status, turns, ...diagnostics })
      states.push(status === "cancelled" ? "cancelled" : "failed")
      return { status, reason, states, ids, turns, diagnostics, ...(trace && { trace: { path: trace.path, head: trace.head } }) }
    } finally {
      for (const task of progress?.tasks ?? []) if (task.state === "waiting") task.state = "blocked"
      grants.clear()
      toolGrants.clear()
      outgoing.clear()
      archived.clear()
      await ws?.close()
      await Promise.all(shellSnapshots.map(path => rm(path,{recursive:true,force:true})))
      if (!quarantined && !unresponsive) {
        for (const id of roles.keys()) { permits.delete(id); wire.delete(id); bindings.delete(id); pendingPrompts.delete(id) }
        controller = undefined
        busy = false
      }
    }
    }
    // A local SDK call (including session creation or cleanup) need not
    // observe AbortSignal. Bound the caller's wait and retain the lock in
    // that case; a late result can never start a replacement Worker.
    let timer: ReturnType<typeof setTimeout> | undefined
    let onAbort!: () => void
    const stopped = new Promise<{ status: string; reason: string; diagnostics:unknown }>(resolve => {
      onAbort = () => {
        timer = setTimeout(() => {
          unresponsive = true
          grants.clear()
          for (const id of roles.keys()) permits.set(id, null)
          const diagnostics = {...failureDetails(Error("Host unresponsive"),"cleanup",external),...readiness,
            roles:Object.fromEntries(Object.entries(roleStatus).map(([role,state])=>[role,state === "running" ? "unresponsive" : state])),
            requests:roleBudget.requests,toolAvailability}
          trace?.record("quarantine", { reason: "host unresponsive after interrupt",...diagnostics })
          resolve({ status: external.aborted ? "cancelled" : "failed", reason: "Host unresponsive; private host quarantined",diagnostics })
        }, 3500)
      }
      signal.addEventListener("abort", onAbort, { once: true })
      if (signal.aborted) onAbort()
    })
    try { return await Promise.race([execute(), stopped]) }
    finally { clearTimeout(timer); signal.removeEventListener("abort", onAbort) }
  }
  if ((local || signed) && process.env.GOAT_TEXT_CONVERSATION === "1") {
    await installConversation(ctx, project!, endpoint, (sessionID, instruction, signal, model, steps) =>
      dispatch({ sessionID, instruction, capability }, signal, model, steps), multi ? async instruction => {
        try {
          await authorizedProject(manifest, project!, instruction)
          try { await access(`${manifest}.spent`); throw Error("Owner grant spent") }
          catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e }
        } catch (e) { trace!.record("authorization-denied"); throw e }
      } : undefined)
  }
  const workspace = ordinary ? await installWorkspace(ctx,(task,sessionID,model,signal,current,review) =>
    dispatch({sessionID,instruction:task.instruction},signal,model,undefined,{task,current,review})) : undefined
  return Object.assign(dispatch, { cancel: async () => { controller?.abort(); await workspace?.cancel(); await directTools(false) }, status: () => workspace?.status() ?? progress, workspace: !!workspace })
}
