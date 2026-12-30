// 作業ツリーの手続き。形は `worktreeContract`。照合は束ねる側のミドルウェアが済ませている。

import { implement } from "@orpc/server"

import { worktreeContract } from "../../../shared/contract/worktree.ts"
import type {
  AddProjectReply,
  ChooseProjectFolderReply,
  RecentProjects,
  RemoveProjectReply,
} from "../../../shared/worktree/project.ts"
import type {
  CreateWorktreeReply,
  CreateWorktreeRequest,
  CreationChoice,
} from "../../../shared/worktree/worktree-creation.ts"
import type { WorktreeList } from "../../../shared/worktree/worktree-list.ts"
import type {
  InspectWorktreeReply,
  RemoveWorktreeReply,
  RemoveWorktreeRequest,
} from "../../../shared/worktree/worktree-removal.ts"
import type { WorktreeState } from "../../../shared/worktree/worktree-state.ts"

/** この機能の手続きが使う関数（中身は配線が渡す）。例外を投げない。 */
export type WorktreeProcedurePorts = {
  readonly readWorktreeList: () => Promise<WorktreeList>
  readonly addProject: (path: string) => Promise<AddProjectReply>
  readonly removeProject: (path: string) => Promise<RemoveProjectReply>
  readonly chooseProjectFolder: () => Promise<ChooseProjectFolderReply>
  readonly readRecentProjects: () => Promise<RecentProjects>
  readonly readWorktreeStates: () => Promise<readonly WorktreeState[]>
  readonly hasNewVersion: () => Promise<boolean>
  readonly readCreationChoices: () => Promise<readonly CreationChoice[]>
  readonly createWorktree: (request: CreateWorktreeRequest) => Promise<CreateWorktreeReply>
  readonly dismissWorktreeCreation: (place: string) => void
  readonly inspectWorktree: (path: string) => Promise<InspectWorktreeReply>
  readonly removeWorktree: (request: RemoveWorktreeRequest) => Promise<RemoveWorktreeReply>
}

export function worktreeProcedure(ports: WorktreeProcedurePorts) {
  const procedure = implement(worktreeContract)
  return procedure.router({
    list: procedure.list.handler(() => ports.readWorktreeList()),
    addProject: procedure.addProject.handler(({ input }) => ports.addProject(input.path)),
    removeProject: procedure.removeProject.handler(({ input }) => ports.removeProject(input.path)),
    chooseProjectFolder: procedure.chooseProjectFolder.handler(() => ports.chooseProjectFolder()),
    recentProjects: procedure.recentProjects.handler(() => ports.readRecentProjects()),
    states: procedure.states.handler(() => ports.readWorktreeStates()),
    hasNewVersion: procedure.hasNewVersion.handler(() => ports.hasNewVersion()),
    creationChoices: procedure.creationChoices.handler(() => ports.readCreationChoices()),
    create: procedure.create.handler(({ input }) => ports.createWorktree(input)),
    dismissCreation: procedure.dismissCreation.handler(({ input }) => {
      ports.dismissWorktreeCreation(input.place)
    }),
    inspect: procedure.inspect.handler(({ input }) => ports.inspectWorktree(input.path)),
    remove: procedure.remove.handler(({ input }) => ports.removeWorktree(input)),
  })
}
