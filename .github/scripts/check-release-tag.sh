#!/usr/bin/env bash
# 릴리스해도 되는 태그인지 확인한다. 사용법: check-release-tag.sh v0.2.0
# 체크아웃한 커밋이 origin/main 에 있고, 태그 · package.json · package-lock.json 의 버전이 모두 같아야 통과한다.
set -euo pipefail

tag="$1"
fail() {
  echo "::error::$1"
  exit 1
}

# 쓰기 권한이 있으면 병합하지 않은 커밋에도 태그를 올릴 수 있다
git merge-base --is-ancestor HEAD origin/main ||
  fail "$tag 태그의 커밋이 main 에 없습니다. PR 을 병합한 커밋에 태그를 올리세요."

# package.json 만 바꿔도 npm ci 가 통과하므로 잠금 파일의 버전도 따로 비교한다
package=$(node -p "require('./apps/extension/package.json').version")
lock=$(node -p "require('./package-lock.json').packages['apps/extension'].version")
if [[ "$tag" != "v$package" || "$package" != "$lock" ]]; then
  fail "버전이 다릅니다. 태그 $tag · apps/extension/package.json $package · package-lock.json $lock"
fi

echo "릴리스할 버전: $package"
