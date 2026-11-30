import { isDeepStrictEqual } from "node:util"
import type { Plugin } from "@opencode/plugin"
import { digest } from "@goatmr/core"
import { randomUUID } from "node:crypto"
import { isAbsolute, join } from "node:path"

export type Capability = {tool:string; input:Record<string,unknown>; effect:"read"; roles:("worker"|"auditor")[]; command?:string[]}

// Host/operator options only. A proposal or child prompt cannot create grants.
// MCP declarations are an explicit trust decision about the server implementation,
// not an inference from its name or its readOnlyHint.
export function capabilities(options: Record<string,unknown>): Capability[] {
  const value = options.capabilities ?? []
  if (!Array.isArray(value)) throw Error("Invalid host capabilities")
  const grants = value.map(v => {
    if (!v || typeof v !== "object" || Object.keys(v).some(k => !["tool","input","effect","roles","command"].includes(k)) ||
        typeof v.tool !== "string" || !/^[\w-]{1,128}$/.test(v.tool) ||
        /^(?:goat|opencode)[_-]|^(?:execute|subagent|skill|question|automation|patch|write|edit|read|glob|grep)$/.test(v.tool) ||
        v.effect !== "read" || !v.input || typeof v.input !== "object" || Array.isArray(v.input) ||
        !Array.isArray(v.roles) || !v.roles.length || v.roles.some((r:unknown) => r !== "worker" && r !== "auditor") ||
        v.tool !== "shell" && v.command !== undefined ||
        v.tool === "shell" && (!Array.isArray(v.command) || !v.command.length)) throw Error("Invalid host capability; explicit read effects and role grants required")
    return structuredClone(v) as Capability
  })
  for (const [i,g] of grants.entries()) {
    if (grants.slice(0,i).some(p => p.tool === g.tool && isDeepStrictEqual(p.input,g.input))) throw Error("Ambiguous duplicate host capability")
  }
  return grants
}

export class OutsideCapability extends Error {}

export function matchCapability(grants: readonly Capability[], tool:string, input:unknown) {
  const grant = grants.find(g => g.tool === tool && isDeepStrictEqual(g.input,input))
  if (!grant) throw new OutsideCapability("Tool invocation outside exact host capability")
  return grant
}

// Scope is GOAT's responsibility; tool registration and permission decisions
// are the host's. Unknown effects need an explicit native, per-call review,
// never an inferred grant from a name, description or MCP readOnlyHint.
export const scopeBlocked = (tool:string) =>
  /^(?:goat[_-]|subagent$|execute$|patch$|edit$|write$|automation[_-]|opencode_session_move$|opencode_worktree_(?:create|remove)$)/.test(tool)

export async function nativeCapabilities(ctx: Plugin.Context) {
  const pending = new Set<string>()
  let registration: Promise<unknown> | undefined
  const register = () => registration ??= ctx.permission.hook("evaluate", e => {
    if (e.action === "goat_effect" && e.resources.some(r => pending.has(r)) && e.effect !== "deny") {
      e.effect = "ask"
      e.message = "Confirm this exact tool call has only task-scoped read effects. Reject if it can mutate, access credentials, production or external services outside the original intent."
    }
  })
  return async (sessionID:string, tool:string, input:unknown, scope:unknown, confined = false) => {
    if (scopeBlocked(tool)) throw Error("Outside task scope: mutation or recursive orchestration")
    const definition = (await ctx.tool.list()).find(t => t.id === tool)
    if (!definition) throw Error("Native capability unavailable")
    const args = input as Record<string,unknown>
    const root = (scope as {root?:string})?.root
    const path = typeof args?.path === "string" ? args.path : "."
    const resources = ["read","glob","grep"].includes(tool) ? [path,...(root && !isAbsolute(path) ? [join(root,path)] : [])] :
      tool === "skill" && typeof args?.id === "string" ? [args.id] :
      tool === "shell" && typeof args?.command === "string" ? [args.command] : [JSON.stringify(input)]
    await ctx.permission.assert({sessionID,agent:"build",action:definition.options?.permission ?? tool,resources,
      metadata:{tool,input,scope}})
    if (confined || tool === "skill") return
    await register()
    const resource = `${tool}:${digest(JSON.stringify({input,scope}))}:${randomUUID()}`
    pending.add(resource)
    try {
      await ctx.permission.assert({sessionID,agent:"build",action:"goat_effect",resources:[resource],
        metadata:{tool,input,scope,requirement:"Owner must confirm read-only effects confined to OriginalIntent. Tool registration and parent allow are not effect authorization."}})
    } finally { pending.delete(resource) }
  }
}

// O(pattern.length * path.length), bounded by the input/path limits. A model
// pattern must never become a backtracking regex on the host event loop.
export function snapshotGlob(pattern:string, path:string) {
  let p = 0, n = 0, star = -1, retry = 0
  while (n < path.length) {
    if (pattern[p] === "?" || pattern[p] === path[n]) { p++; n++ }
    else if (pattern[p] === "*") { star = p++; retry = n }
    else if (star < 0) return false
    else { p = star+1; n = ++retry }
  }
  while (pattern[p] === "*") p++
  return p === pattern.length
}
