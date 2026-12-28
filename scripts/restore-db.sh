#!/usr/bin/env bash
# data ブランチから蓄積済みのデータベースを復元する。使い方: restore-db.sh <リモート> <保存先>
set -euo pipefail
remote=$1 db=$2
mkdir -p "$(dirname "$db")"

# 「ブランチがない」（終了コード2）と「確認できない」を区別する。確認できないまま進むと、空のデータで上書きしてしまう
code=0
git ls-remote --exit-code --heads "$remote" refs/heads/data >/dev/null || code=$?
if [ "$code" = 2 ]; then
  echo "data ブランチがないため、初回として全期間を取得します"
  exit 0
elif [ "$code" != 0 ]; then
  echo "data ブランチを確認できないため中止します" >&2
  exit 1
fi
git fetch -q --depth=1 "$remote" refs/heads/data
git cat-file blob FETCH_HEAD:mci.sqlite.gz | gunzip > "$db"
echo "復元: $(wc -c < "$db") バイト"
