// 作業ツリーを作る頼みを受けるか断り、受けたら作って（頼まれていれば）新規のセッションを加えるまでを、占有を持ったまま進める。

import type {
  CreateWorktreeReply,
  CreateWorktreeRequest,
  CreationStep,
} from "../../../shared/worktree/worktree-creation.ts"
import type { WorktreeRepository } from "../../../shared/worktree/worktree-list.ts"
import type { CreationOccupation, WorktreeActivities } from "./worktree-activity.ts"
import { type CreationFacts, creationRefusalOf } from "./worktree-creation-choice.ts"

/** 受けた頼みの、作る中身。`repository` は本体のチェックアウト、`place` は作る作業ツリーのパス。 */
export type CreationPlan = {
  readonly repository: string
  readonly place: string
  readonly branch: string
  readonly base: string
  readonly install: boolean
}

export type CreationOutcome =
  | { readonly kind: "created" }
  | { readonly kind: "failed"; readonly message: string }

export type WorktreeCreationPorts = {
  readonly activities: WorktreeActivities
  readonly readRepositories: () => Promise<readonly WorktreeRepository[]>
  /** 置き場の親が分からなければ undefined。投げない。 */
  readonly readFacts: (
    request: CreateWorktreeRequest,
    repository: WorktreeRepository,
  ) => Promise<CreationFacts | undefined>
  /** 投げない。 */
  readonly create: (
    plan: CreationPlan,
    onStep: (step: CreationStep) => void,
  ) => Promise<CreationOutcome>
  /** `cwd` に新規のセッションを1件加える。起こせなければ投げる。 */
  readonly addSession: (cwd: string) => Promise<unknown>
  readonly reportFailure: (error: unknown) => void
}

/** 受けたら、作り終わるのを待たずに答える。投げない。 */
export async function requestWorktreeCreation(
  request: CreateWorktreeRequest,
  ports: WorktreeCreationPorts,
): Promise<CreateWorktreeReply> {
  const { repository: path, name, branch, base, install, startSession } = request
  const repository = (await ports.readRepositories()).find((candidate) => candidate.path === path)
  const facts = repository && (await ports.readFacts(request, repository))
  if (facts === undefined) {
    return refused(`並べているリポジトリでない: ${path}`)
  }
  const refusal = creationRefusalOf(request, facts)
  if (refusal !== undefined) {
    return refused(refusal)
  }
  const { place } = facts
  const occupation = ports.activities.occupyForCreation(place, { name, repository: path })
  if (occupation === undefined) {
    return refused(`同じ置き場に作業ツリーを作っている最中: ${place}`)
  }
  if (facts.placeExists) {
    occupation.finish()
    return refused(`置き場が既にある: ${place}`)
  }
  const plan = { repository: path, place, branch, base, install }
  void runCreation(plan, startSession, occupation, ports)
  return { kind: "accepted", id: occupation.id, place }
}

async function runCreation(
  plan: CreationPlan,
  startSession: boolean,
  occupation: CreationOccupation,
  ports: WorktreeCreationPorts,
): Promise<void> {
  const outcome = await ports.create(plan, occupation.enter)
  if (outcome.kind === "failed") {
    occupation.fail(outcome.message)
    return
  }
  if (!startSession) {
    occupation.finish()
    return
  }
  occupation.enter("open")
  try {
    await ports.addSession(plan.place)
    occupation.finish()
  } catch (error) {
    ports.reportFailure(error)
    occupation.fail("セッションを起こせなかった。作業ツリーは残した")
  }
}

function refused(reason: string): CreateWorktreeReply {
  return { kind: "refused", reason }
}
