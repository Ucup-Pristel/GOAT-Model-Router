# OpenCode 2.4.2: a native question opened by a plugin tool is missing from an already-open session TUI

**Upstream issue draft — not submitted.** Linux x86-64, OpenCode 2.4.2, full-screen TUI, Build agent. Reproduced with one question, a local plugin, and a loopback scripted model; no GOAT packages, MCP server, credentials for a model provider, or application repository required.

### Reproduction

1. In a disposable project, create `probe/package.json`:

   ```json
   {"name":"question-probe","version":"0.0.0","type":"module","exports":{"./server":"./index.ts"}}
   ```

   Create `probe/index.ts`:

   ```ts
   import { Plugin } from "@opencode/plugin"

   export default Plugin.define({
     id: "question-probe",
     async setup(ctx) {
       await ctx.tool.transform(editor => editor.add({
         name: "question_probe",
         description: "Ask the Owner one sample question.",
         input: { type: "object", properties: {}, additionalProperties: false },
         options: { codemode: false },
         async execute(_, call) {
           const question = (await ctx.tool.list()).find(t => t.id === "question")!
           return question.execute({ questions: [{
             header: "Choice", question: "Which sample?",
             options: [{ label: "Alpha", description: "First sample" },
                       { label: "Beta", description: "Second sample" }]
           }] }, call)
         }
       }))
     }
   })
   ```

2. Add `"plugins":["./probe"]` to the project's `opencode.json`. Use a local tool-capable model fixture: return a `question_probe` tool call with `{}` on the first request and text after its result. Allow the probe and the native question in the test session.
3. Start a private server and attach the ordinary TUI to the **top-level session before** submitting the prompt. Subscribe separately to `GET /api/event?types=form.created` on that server. Submit “Ask using question_probe.” in the TUI.
4. While the probe is waiting, inspect `GET /api/session/{sessionID}/form`. Keep it pending; do not answer through the API. Attach a second TUI to the same server, project and session.

### Expected / observed

The first TUI should display the native question when it is created. Instead it stays on **“Running question_probe…”** with the normal composer. The session API lists the pending form. The event is published with the correct session and outer tool identity, but **no top-level `location`**:

```json
{"id":"evt_…","created":1795966924477,"type":"form.created","data":{"form":{"id":"frm_…","sessionID":"ses_…","title":"Questions","metadata":{"kind":"question","tool":{"messageID":"msg_…","id":"goat_1_0"}},"fields":[{"key":"q0","type":"string","title":"Choice","description":"Which sample?","options":[{"value":"Alpha","label":"Alpha","description":"First sample"},{"value":"Beta","label":"Beta","description":"Second sample"}],"custom":true}]}}}
```

**Verified workaround:** `opencode --server <same-url> --session <same-session-id> <same-project>` in a fresh terminal. It immediately displayed “Which sample?” and “1. Alpha”; selecting Alpha with Enter settled the original form (pending count went to zero). No new prompt was needed.

**Controls:** In this minimal environment, a model calling the built-in `question` directly, and a form created by `POST /api/session/{sessionID}/form`, both emitted a location and rendered live. The larger integration also produced a locationless event with a first-class question part. The discriminating evidence is the event envelope, not question count or transcript labeling.

**Client behavior:** In the tested binary (SHA-256 `523b1502d1d556998b0904235cef65eb1d8cf8362b4e2faa7ae7a170c9a44cd4`), live event handling returns on `!i.location` before the `form.created` case. Fresh session hydration calls `session.form.list({sessionID})`. Handle session-scoped creation by session ID, or supply location consistently; global forms still require location isolation.
