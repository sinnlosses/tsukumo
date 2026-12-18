// hook の mode（log-only / block）を読む口。log-only の hook は拒む形を記録するだけで、ツールの実行を止めない。

type HookMode = "log-only" | "block"

const LOG_ONLY_HOOKS: readonly string[] = [
  "deny-foreign-restore",
  "deny-external-send",
  "deny-web-fetch-host",
  "deny-background-verify",
]

/**
 * hook のうち、一部の規則のキーだけを log-only にするもの。
 * 書き先を確定できない書き込み（`*-unresolved`）と、コードの中身を読んで当てる書き込み（`python-write`・`node-write`）。
 */
const LOG_ONLY_RULES: Readonly<Record<string, (rule: string) => boolean>> = {
  "deny-sed-in-place": (rule) =>
    rule.endsWith("-unresolved") || rule === "python-write" || rule === "node-write",
}

/**
 * `TSUKUMO_HOOK_LOG_ONLY` にカンマ区切りで hook の名前を渡すと、その hook も log-only になる。
 * `rule` を渡すと、規則のキー単位で log-only にする hook も見る。
 */
export function readHookMode(
  hook: string,
  env: NodeJS.ProcessEnv = process.env,
  rule?: string,
): HookMode {
  const fromEnv = (env["TSUKUMO_HOOK_LOG_ONLY"] ?? "").split(",").map((name) => name.trim())
  const ruleLogOnly = rule !== undefined && LOG_ONLY_RULES[hook]?.(rule) === true
  return LOG_ONLY_HOOKS.includes(hook) || fromEnv.includes(hook) || ruleLogOnly
    ? "log-only"
    : "block"
}
