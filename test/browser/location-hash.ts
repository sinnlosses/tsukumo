import { act } from "@testing-library/react"

/**
 * hash を書き換えて `hashchange` を流す（ブラウザの戻る・進むの代わり）。
 * happy-dom が `location.hash` の代入でイベントを出すかは実装依存なので、ここで自分で流す（本物のブラウザは必ず出す）。
 */
export function goToHash(hash: string): void {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new Event("hashchange"))
  })
}
