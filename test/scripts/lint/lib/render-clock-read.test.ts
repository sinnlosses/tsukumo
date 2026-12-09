import { renderClockRead } from "../../../../scripts/lint/lib/render-clock-read.ts"
import { testLintRule } from "../../../fixture/lint-rule-tester.ts"

const header = 'import { nowEpochMilliseconds as clockNow } from "../utils/clock.ts"\n'

testLintRule("render-clock-read", renderClockRead, {
  valid: [
    {
      name: "useState に関数ごと渡す",
      code: "function Part() {\n  const [t] = useState(clockNow)\n}",
    },
    {
      name: "useEffect の中",
      code: "function Part() {\n  useEffect(() => {\n    clockNow()\n  }, [])\n}",
    },
    {
      name: "effect の中のタイマーの中の入れ子の手",
      code: "function Part() {\n  useEffect(() => {\n    const t = setInterval(() => {\n      const f = () => clockNow()\n      f()\n    }, 1)\n  }, [])\n}",
    },
    {
      name: "state の初期化関数の中",
      code: "function Part() {\n  const [t] = useState(() => clockNow())\n}",
    },
    {
      name: "on… の JSX 属性の手の中",
      code: "function Part() {\n  return <b onClick={() => clockNow()} />\n}",
    },
    { name: "on… の関数宣言の中", code: "function onOpen() {\n  clockNow()\n}" },
    { name: "on… のプロパティの手の中", code: "const handlers = { onSwitch: () => clockNow() }" },
    { name: "on… の変数の手の中", code: "const onTick = () => clockNow()" },
    { name: "リスナーの手の中", code: "target.addEventListener('x', () => clockNow())" },
    {
      name: "effect の中の再代入",
      code: "function Part() {\n  useEffect(() => {\n    let f = clockNow\n    f = other\n    f()\n  }, [])\n}",
    },
    { name: "同名の引数", code: "function Part(clockNow) {\n  return clockNow()\n}" },
    { name: "同名のプロパティ", code: "function Part(o) {\n  return o.clockNow()\n}" },
    { name: "メンバーの callee のタイマー", code: "window.setTimeout(clockNow, 1)" },
  ].map(({ name, code }) => ({ name, code: header + code, filename: "x.tsx" })),
  invalid: [
    ...[
      {
        name: "部品の本体",
        code: "function Part() {\n  const t = clockNow()\n  return t\n}",
        line: 3,
      },
      {
        name: "部品でない関数の本体",
        code: "function format() {\n  return clockNow()\n}",
        line: 3,
      },
      {
        name: "useState に読んだ値を渡す",
        code: "function Part() {\n  const [t] = useState(clockNow())\n}",
        line: 3,
      },
      {
        name: "useRef に読んだ値を渡す",
        code: "function Part() {\n  const r = useRef(clockNow())\n}",
        line: 3,
      },
      {
        name: "描画中の再代入",
        code: "function Part() {\n  let f = clockNow\n  f = other\n  return f()\n}",
        line: 3,
      },
      {
        name: "別名への写し",
        code: "function Part() {\n  const f = clockNow\n  return f()\n}",
        line: 3,
      },
      {
        name: "計算された callee",
        code: 'function Part() {\n  hooks["useEffect"](() => clockNow())\n}',
        line: 3,
      },
      { name: "計算されたキー", code: 'const handlers = { ["onX"]: () => clockNow() }', line: 2 },
    ].map(({ name, code, line }) => ({
      name,
      code: header + code,
      filename: "x.tsx",
      errors: [{ messageId: "renderClockRead", line }],
    })),
    {
      name: "名前空間の import",
      code: 'import * as clock from "../utils/clock.ts"\nexport const x = 1\n',
      errors: [{ messageId: "clockNamespaceImport", line: 1 }],
    },
  ],
})
