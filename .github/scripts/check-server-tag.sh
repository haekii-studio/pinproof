#!/usr/bin/env bash
# 서버를 릴리스해도 되는 태그인지 확인한다. 사용법: check-server-tag.sh server-v0.1.0
# 체크아웃한 커밋이 origin/main 에 있고,
# 태그 · apps/server/package.json · package-lock.json 의 버전이 모두 같아야 통과한다.
set -euo pipefail

tag="$1"
fail() {
  echo "::error::$1"
  exit 1
}

git merge-base --is-ancestor HEAD origin/main || fail "$tag 태그의 커밋이 main 에 없습니다. PR 을 병합한 커밋에 태그를 올리세요."

package=$(node -p "require('./apps/server/package.json').version")
lock=$(node -p "require('./package-lock.json').packages['apps/server'].version")
if [[ "$tag" != "server-v$package" || "$package" != "$lock" ]]; then
  fail "버전이 다릅니다. 태그 $tag · apps/server/package.json $package · package-lock.json $lock"
fi

echo "릴리스할 서버 버전: $package"
