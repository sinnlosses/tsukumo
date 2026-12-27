// 新しいサーバへ引き継ぐあいだ、セッションレジストリを変える頼みを断る封。

export type RegistrySeal = {
  readonly isSealed: () => boolean
  /** 封じていなければ `add` を始める。封じていれば始めずに投げる。 */
  readonly admit: <T>(add: () => Promise<T>) => Promise<T>
  /** 以後の追加を断り、始まっている追加が終わるまで待つ。待たないと、保存の終わったあとに加わる件が失われる。 */
  readonly seal: () => Promise<void>
  readonly unseal: () => void
}

export function createRegistrySeal(): RegistrySeal {
  const adding = new Set<Promise<unknown>>()
  let sealed = false
  return {
    isSealed: () => sealed,
    admit: async (add) => {
      if (sealed) {
        throw new Error("セッションレジストリを封じている")
      }
      const added = add()
      adding.add(added)
      try {
        return await added
      } finally {
        adding.delete(added)
      }
    },
    seal: async () => {
      sealed = true
      await Promise.allSettled(adding)
    },
    unseal: () => {
      sealed = false
    },
  }
}
