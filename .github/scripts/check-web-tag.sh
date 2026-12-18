#!/usr/bin/env bash
# 웹 버전 태그가 맞는지 확인한다. 사용법: check-web-tag.sh onboarding-v0.2.0 | archive-v0.2.0
# 체크아웃한 커밋이 origin/main 에 있고, 태그의 버전이 apps/web/src/shared/config/versions.json 의 값과 같아야 통과한다.
set -euo pipefail

tag="$1"
fail() {
  echo "::error::$1"
  exit 1
}

case "$tag" in
  onboarding-v*) key=onboarding ;;
  archive-v*) key=archive ;;
  *) fail "$tag 는 웹 버전 태그가 아닙니다. onboarding-v<버전> 이나 archive-v<버전> 을 쓰세요." ;;
esac

git merge-base --is-ancestor HEAD origin/main ||
  fail "$tag 태그의 커밋이 main 에 없습니다. PR 을 병합한 커밋에 태그를 올리세요."

version=$(node -p "require('./apps/web/src/shared/config/versions.json').$key")
[[ "$tag" == "$key-v$version" ]] ||
  fail "버전이 다릅니다. 태그 $tag · versions.json 의 $key $version"

echo "$key 버전: $version"
