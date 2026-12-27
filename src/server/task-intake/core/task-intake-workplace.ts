// 受付の作業先の候補を、セッションの作業場所から組む。

import { unique } from "remeda"
import { z } from "zod"

import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { TaskIntakeWorkplace } from "../../../shared/task-intake/task-intake.ts"
import { parseJsonWith } from "../../../shared/utils/parse-json.ts"

export type SessionPlace = { readonly slot: SessionSlot; readonly cwd: string }

export type WorkplaceRefreshPorts = {
  readonly sessions: () => readonly SessionPlace[]
  /** `cwd` の課題を持つ本体の作業ツリー。`.beads` が無ければ undefined。 */
  readonly homeOf: (cwd: string) => Promise<string | undefined>
  /** `home` の `tw config --json` の出力。読めなければ undefined。 */
  readonly readConfig: (home: string) => Promise<string | undefined>
  readonly apply: (workplaces: readonly TaskIntakeWorkplace[]) => void
}

/** 候補を引き直して渡す関数を作る。引き直しが重なったら、最後に始めたものだけを渡す。 */
export function createWorkplaceRefresh(ports: WorkplaceRefreshPorts): () => Promise<void> {
  let latest = 0
  return async () => {
    latest += 1
    const own = latest
    const workplaces = await workplaceListOf(ports)
    if (own === latest) {
      ports.apply(workplaces)
    }
  }
}

async function workplaceListOf({
  sessions,
  homeOf,
  readConfig,
}: WorkplaceRefreshPorts): Promise<readonly TaskIntakeWorkplace[]> {
  const placed = await Promise.all(
    sessions().map(async ({ slot, cwd }) => ({ slot, home: await homeOf(cwd) })),
  )
  const homes = unique(placed.flatMap(({ home }) => home ?? []))
  const listed = await Promise.all(
    homes.map(async (home): Promise<readonly TaskIntakeWorkplace[]> => {
      const { repoNames, publishesToIssue } = settingsOf(await readConfig(home))
      const homeName = home.split("/").findLast((part) => part !== "") ?? home
      const shared = { home, homeName, publishesToIssue }
      return [
        { ...shared, slots: placed.filter((one) => one.home === home).map((one) => one.slot) },
        ...repoNames.map((workRepo) => ({ ...shared, workRepo, slots: [] })),
      ]
    }),
  )
  return listed.flat()
}

const configSchema = z.object({
  keys: z.array(z.object({ key: z.string(), value: z.unknown() })),
  // 作業先の登録簿が無ければ欄が出ない。
  repos: z.array(z.object({ name: z.string().min(1) })).optional(),
})

function settingsOf(output?: string): {
  readonly repoNames: readonly string[]
  readonly publishesToIssue: boolean
} {
  const config = output === undefined ? undefined : parseJsonWith(configSchema, output)
  return {
    repoNames: config?.repos?.map((repo) => repo.name) ?? [],
    publishesToIssue:
      config?.keys.some(({ key, value }) => key === "tracker" && value === "github") ?? false,
  }
}
