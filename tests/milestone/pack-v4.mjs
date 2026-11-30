// Build first. Stage review-only packages; never install over dist/node_modules.
import { cp, mkdir, readFile, writeFile } from "node:fs/promises"
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
import { join } from "node:path"

const root=fileURLToPath(new URL("../..",import.meta.url))
const revision=process.argv[2] ?? "v4"
if (!["v4","v5","v6","v6.1","v6.2"].includes(revision)) throw Error("Unknown candidate revision")
const target=join(root,`dist/runtime-patch-${revision}`)
const version=`0.1.0-beta.1-runtime-patch-${revision.includes(".") ? revision : revision+".0"}`
const hashes=[]
for(const name of ["core","opencode"]) {
  const source=join(root,"packages",name), stage=join(target,"staging",name)
  await mkdir(stage,{recursive:true})
  await cp(join(source,"dist"),join(stage,"dist"),{recursive:true})
  for(const file of ["LICENSE","NOTICE"])await cp(join(root,file),join(stage,file))
  const pkg=JSON.parse(await readFile(join(source,"package.json"),"utf8"))
  pkg.version=version
  pkg.private=true
  delete pkg.publishConfig
  if(name==="opencode")pkg.dependencies["@goatmr/core"]=version
  await writeFile(join(stage,"package.json"),JSON.stringify(pkg,null,2)+"\n")
  execFileSync("npm",["pack","--ignore-scripts","--pack-destination",target],{cwd:stage,stdio:"inherit"})
  const file=`goatmr-${name}-${version}.tgz`
  hashes.push(`${createHash("sha256").update(await readFile(join(target,file))).digest("hex")}  ${file}`)
}
await writeFile(join(target,"SHA256SUMS"),hashes.join("\n")+"\n")
