// 画面からの、プロジェクトを加える・外す頼みの受け付けと、最近のプロジェクト。

import type {
  AddProjectReply,
  RecentProjects,
  RemoveProjectReply,
} from "../../../shared/worktree/project.ts"
import type { ProjectList } from "./project-list.ts"
import { isInsideWorktree } from "./repository-worktree.ts"
import type { WorktreeActivities } from "./worktree-activity.ts"

const PROJECT_REFUSAL_REASON = {
  notAbsolute: "絶対パスか ~/ で始まるパスを入力する",
  missing: "そのディレクトリは無い",
  notWorktree: "git の作業ツリーの中でない",
  listed: "すでに一覧にある",
  unlisted: "一覧に無いプロジェクト",
  occupied: "セッションがあるあいだは外せない",
  creating: "作業ツリーを作っている最中は外せない",
  unsaved: "一覧を保存できなかった",
} as const

/** どの関数も投げない。 */
type ProjectAdditionPorts = {
  readonly projects: ProjectList
  /** 利用者のホーム。 */
  readonly home: string
  readonly isExistingDirectory: (path: string) => Promise<boolean>
  /** `directory` を含む作業ツリーのリポジトリの、本体の作業ツリーのパス。作業ツリーの中でなければ undefined。 */
  readonly readProjectPath: (directory: string) => Promise<string | undefined>
}

export async function addProject(
  input: string,
  { projects, home, isExistingDirectory, readProjectPath }: ProjectAdditionPorts,
): Promise<AddProjectReply> {
  const directory = input.startsWith("~/") ? `${home}/${input.slice("~/".length)}` : input
  if (!directory.startsWith("/")) {
    return refused(PROJECT_REFUSAL_REASON.notAbsolute)
  }
  if (!(await isExistingDirectory(directory))) {
    return refused(PROJECT_REFUSAL_REASON.missing)
  }
  const path = await readProjectPath(directory)
  if (path === undefined) {
    return refused(PROJECT_REFUSAL_REASON.notWorktree)
  }
  const added = await projects.add(path)
  return added === "added" ? { kind: "added", path } : refused(PROJECT_REFUSAL_REASON[added])
}

/** どの関数も投げない。 */
type ProjectRemovalPorts = {
  readonly projects: ProjectList
  readonly activities: WorktreeActivities
  /** 戻す途中と戻せなかった件を含む、全セッションの cwd。 */
  readonly sessionCwds: () => readonly string[]
  readonly resolve: (cwd: string) => Promise<string | undefined>
}

/** 記録だけを変え、リポジトリのファイルと作業ツリーには触れない。 */
export async function removeProject(
  path: string,
  { projects, activities, sessionCwds, resolve }: ProjectRemovalPorts,
): Promise<RemoveProjectReply> {
  const outcome = await projects.remove(path, async () => {
    if (activities.creationsOf(path).some(({ state }) => state.kind === "creating")) {
      return PROJECT_REFUSAL_REASON.creating
    }
    const occupied = await Promise.all(
      sessionCwds().map(async (cwd) => {
        const repository = await resolve(cwd)
        // 消えた cwd はリポジトリを引けないので、パスの内外で当てる。
        return repository === undefined ? isInsideWorktree(path, cwd) : repository === path
      }),
    )
    return occupied.includes(true) ? PROJECT_REFUSAL_REASON.occupied : undefined
  })
  switch (outcome.kind) {
    case "removed":
      return { kind: "removed" }
    case "refused":
      return { kind: "refused", reason: outcome.reason }
    case "unlisted":
    case "unsaved":
      return { kind: "refused", reason: PROJECT_REFUSAL_REASON[outcome.kind] }
  }
}

export async function readRecentProjects(projects: ProjectList): Promise<RecentProjects> {
  return (await projects.recentPaths()).map((path) => ({
    name: path.slice(path.lastIndexOf("/") + 1),
    path,
  }))
}

function refused(reason: string): AddProjectReply {
  return { kind: "refused", reason }
}
