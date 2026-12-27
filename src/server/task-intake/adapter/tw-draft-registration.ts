// `tw new --draft` を起こして、受付のドラフトを登録する。
//
// `execFile` の失敗は引数の依頼の文を含むので、理由の語に畳んで捨てる（stderr と `error.message` は読まない）。

import { execFile } from "node:child_process"

import type { TaskIntakeFailure } from "../../../shared/task-intake/task-intake.ts"
import type { IntakeDraft, IntakeJob, IntakeRegistrationResult } from "../core/task-intake-queue.ts"
import { draftBodyOf } from "../core/task-intake-registration.ts"

const REGISTRATION_TIMEOUT_MS = 60_000
const MAX_OUTPUT_BYTES = 1024 * 1024

/** `job` の作業先の `home` で `tw` を打つ。 */
export function registerTaskDraft(
  tw: string,
  job: IntakeJob,
  draft: IntakeDraft,
  timeoutMs: number = REGISTRATION_TIMEOUT_MS,
): Promise<IntakeRegistrationResult> {
  const args = [
    "new",
    "--draft",
    "--summary",
    draft.title,
    "--difficulty",
    draft.difficulty,
    "--loopable",
    draft.loopable,
    `--intake-request=${job.text}`,
    "--body-file",
    "-",
  ]
  return new Promise((resolve) => {
    const child = execFile(
      tw,
      args,
      {
        cwd: job.workplace.home,
        timeout: timeoutMs,
        maxBuffer: MAX_OUTPUT_BYTES,
        encoding: "utf8",
      },
      (error) => {
        resolve(
          error === null ? { kind: "registered" } : { kind: "failed", reason: failureOf(error) },
        )
      },
    )
    child.stdin?.on("error", () => {})
    child.stdin?.end(draftBodyOf(draft.purpose, job.workplace.workRepo))
  })
}

function failureOf(error: Error): TaskIntakeFailure {
  const code: unknown = Reflect.get(error, "code")
  if (typeof code === "number" || code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
    return "refused"
  }
  if (Reflect.get(error, "killed") === true) {
    return "timed-out"
  }
  const syscall: unknown = Reflect.get(error, "syscall")
  return typeof syscall === "string" && syscall.startsWith("spawn") ? "workflow-missing" : "refused"
}
