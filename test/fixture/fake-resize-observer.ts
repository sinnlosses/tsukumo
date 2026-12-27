/**
 * `ResizeObserver` の偽物。
 * 作った順に `instances` へ控えるので、テストが好きなときに `callback` を呼んで寸法の変化を知らせる。
 * 控えを数えるテストは `instances.length = 0` で始める。
 */
export class FakeResizeObserver {
  static readonly instances: FakeResizeObserver[] = []
  readonly callback: () => void

  constructor(callback: () => void) {
    this.callback = callback
    FakeResizeObserver.instances.push(this)
  }

  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
