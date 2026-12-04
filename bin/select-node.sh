# bin の sh が `.` で読む。読む前に root（リポジトリの根）と caller（案内の先頭に出す名前）を決めておくと、node に処理系のパスが入る。
# PATH の node は mise.toml の版とは限らないので、根の mise.toml が指す node を先に選ぶ。

node=""
if command -v mise >/dev/null 2>&1; then
  node=$(mise -C "$root" which node 2>/dev/null) || node=""
fi
if [ -z "$node" ]; then
  node=$(command -v node 2>/dev/null) || node=""
fi
if [ -z "$node" ]; then
  echo "$caller: node が見つからない（mise install を済ませたか確かめてください）" >&2
  exit 1
fi

# package.json の engines.node（>=<数>）を下限にする。.ts を直に実行するので、古い node では
# 起こす先の中に案内を書けず、構文に依らないここで止める。読めないときは比べずに通す。
have=$("$node" -p "process.versions.node" 2>/dev/null) || have=""
need=$("$node" -p "require('$root/package.json').engines.node" 2>/dev/null) || need=""
have_major=${have%%.*}
need_major=${need#>=}
need_major=${need_major%%.*}
case "$have_major" in '' | *[!0-9]*) have_major="" ;; esac
case "$need_major" in '' | *[!0-9]*) need_major="" ;; esac
if [ -n "$have_major" ] && [ -n "$need_major" ] && [ "$have_major" -lt "$need_major" ]; then
  echo "$caller: node $have が古い（$need が要る。mise install を済ませたか確かめてください）" >&2
  exit 1
fi
