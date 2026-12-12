import { swallowedCatch } from "../../../../scripts/lint/lib/swallowed-catch.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

const error = (line: number) => ({ messageId: "swallowedCatch", line }) as const

testLintRule("swallowed-catch", swallowedCatch, {
  valid: [
    "p.catch(() => [1])",
    "// 理由\np.catch(() => undefined)",
    "try { f() } catch { reportFailure(place, undefined) }",
    "try { f() } catch {\n  // 無視してよい理由\n  g(1)\n}",
    "// 無視してよい理由\ntry { f() } catch {\n  g(1)\n}",
    "try { f() } catch (error) { g(1) }",
    "p.catch((e) => {})",
    "p.catch(() => UNAVAILABLE)",
    "p.catch(() => {\n  // 理由\n})",
    "p.catch(() => {\n  report(x)\n})",
  ],
  invalid: [
    { code: "try { f() } catch {}", errors: [error(1)] },
    { code: "try {\n  f()\n} catch {\n  g(undefined)\n}", errors: [error(3)] },
    { code: "p.catch(() => {})", errors: [error(1)] },
    { code: "p.then(f)\n  .catch(() => {\n    g()\n  })", errors: [error(2)] },
    { code: "p.catch(() => undefined)", errors: [error(1)] },
    { code: "p.catch(() => null)", errors: [error(1)] },
    { code: "p.catch(() => [])", errors: [error(1)] },
    { code: "p.catch((): string[] => [])", errors: [error(1)] },
    { code: 'try { f() } catch { g("http://x") }', errors: [error(1)] },
    { code: "try { f() } catch {\n  g(/\\/\\//)\n}", errors: [error(1)] },
    { code: "const a = 1 // 別の文\ntry { f() } catch {\n  g(1)\n}", errors: [error(2)] },
    { code: 'const u = "https://x"\ntry { f() } catch {\n  g(1)\n}', errors: [error(2)] },
  ],
})
