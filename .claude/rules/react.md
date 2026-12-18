---
paths:
  - "src/browser/**/*.{ts,tsx,css}"
  - "test/browser/**/*.{ts,tsx}"
---

# React とスタイルの書き方

- **条件付きの描画は `{条件 && <部品 />}` で書き、`? … : null` にしない。** 左辺は `boolean` に限る
- **生の `useEffect`・`useLayoutEffect` は呼ばず、`src/browser/hooks/` のラッパーを使う（`pnpm run lint` が落とす）。** 依存配列を手で間引かない
- **2つ以上の class 名をつなぐときは clsx を使う**。`components/ui/` の部品へ渡す className は除く（`composes` で畳む）
- **条件つきで上書きしたら宣言を列挙し戻す側も同数**（`browser.md`「CSS」）
