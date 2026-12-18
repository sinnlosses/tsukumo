// 登録された hook ごとの拒否の回数を、期間を決めて数えて出す。
// 使い方: node scripts/hook/hook-denial-tally.ts [--days N]（既定 30）
// 登録された hook は `.claude/settings.json` の hooks から呼ばれる Bash の入口（束ねた判定の名前に展開する）と
// 単独の `deny-*` の入口。
// 記録にあって登録に無い名前（tw の関門など）は「（未登録）」を付けて続ける。
// 規則のキーごとに、呼び手（main / subagent / 呼び手の欄が無い旧い行の不明）の件数を添える。
// 末尾に deny-web-fetch-host のホストごとの件数を、log-only の行も含めて出す。

import { readFileSync } from "node:fs"
import { join } from "node:path"
import process from "node:process"

import { countBy, groupBy } from "remeda"

import { BASH_GUARD_HOOKS } from "./lib/bash-denial.ts"
import {
  readHookDenials,
  UNKNOWN_ACTOR,
  type RecordedHookDenial,
} from "./lib/hook-denial-record.ts"
import { readDays } from "./lib/read-period.ts"

const DEFAULT_DAYS = 30

const HOOK_SCRIPT = /scripts\/hook\/(bash-guard|deny-[\w-]+)\.ts/g

const WEB_FETCH_HOOK = "deny-web-fetch-host"

const ACTOR_ORDER = ["main", "subagent", UNKNOWN_ACTOR] as const

const days = readDays(process.argv.slice(2), DEFAULT_DAYS)
const projectDir = process.env["CLAUDE_PROJECT_DIR"] ?? process.cwd()
const since = Temporal.Now.instant().subtract({ hours: days * 24 })
const allDenials = readHookDenials(since)
const denials = allDenials.filter((denial) => !denial.logOnly)

process.stdout.write(
  formatTally(listRegisteredHooks(projectDir), denials, days) + formatFetchHosts(allDenials),
)

/** deny-web-fetch-host の記録（log-only を含む）をホストごとに数える。ホスト名の欄が無い旧い行は含めない。 */
function formatFetchHosts(records: readonly RecordedHookDenial[]): string {
  const hosts = countBy(
    records.flatMap((denial) =>
      denial.hook === WEB_FETCH_HOOK && denial.host !== undefined ? [denial.host] : [],
    ),
    (host) => host,
  )
  const lines = Object.entries(hosts)
    .toSorted(([, a], [, b]) => b - a)
    .map(([host, count]) => `  ${host}: ${count}`)
  return `${WEB_FETCH_HOOK} のホストごとの件数（log-only を含む）\n${lines.length > 0 ? lines.join("\n") : "  （記録なし）"}\n`
}

function formatTally(
  registered: readonly string[],
  records: readonly RecordedHookDenial[],
  periodDays: number,
): string {
  const byHook = groupBy(records, (denial) => denial.hook)
  const unregistered = Object.keys(byHook).filter((hook) => !registered.includes(hook))
  const lines = [...registered, ...unregistered].flatMap((hook) => {
    const own = byHook[hook] ?? []
    const rules = Object.entries(groupBy(own, (denial) => denial.rule)).map(([rule, group]) => {
      const actors = countBy(group, (denial) => denial.actor)
      const breakdown = ACTOR_ORDER.map((actor) => `${actor} ${actors[actor] ?? 0}`).join(" / ")
      return `  ${rule}: ${group.length}（${breakdown}）`
    })
    const note = registered.includes(hook) ? "" : "（未登録）"
    return [`${hook}${note}: ${own.length}`, ...rules]
  })
  return `直近 ${periodDays} 日の拒否の回数\n${lines.join("\n")}\n`
}

/** `.claude/settings.json` から呼ばれる拒否の hook の名前。 */
function listRegisteredHooks(directory: string): readonly string[] {
  const text = readTextOrEmpty(join(directory, ".claude", "settings.json"))
  const scripts = [...new Set([...text.matchAll(HOOK_SCRIPT)].map((match) => match[1]))].filter(
    (name) => name !== undefined,
  )
  const hooks = scripts.flatMap((name) => (name === "bash-guard" ? BASH_GUARD_HOOKS : [name]))
  return [...new Set(hooks)]
}

function readTextOrEmpty(path: string): string {
  try {
    return readFileSync(path, "utf8")
  } catch {
    return ""
  }
}
