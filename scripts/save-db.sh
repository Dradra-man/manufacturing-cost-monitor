#!/usr/bin/env bash
# データベースを data ブランチへ保存する。履歴が肥大化しないよう、常に最新の1コミットだけにする。使い方: save-db.sh <リモート> <データベース>
set -euo pipefail
remote=$1 db=$2
gzip -t <(gzip -c "$db")
blob=$(gzip -nc "$db" | git hash-object -w --stdin)
tree=$(printf '100644 blob %s\tmci.sqlite.gz\n' "$blob" | git mktree)
commit=$(git commit-tree "$tree" -m "データ更新 $(TZ=Asia/Tokyo date '+%Y-%m-%d %H:%M')")
git push -q --force "$remote" "$commit:refs/heads/data"
echo "保存: $commit"
