import versions from './versions.json';

// 소개 페이지(/)와 PINProof Archive(/archive)는 확장프로그램과 따로, 서로도 따로 버전을 매긴다.
// 값의 정본은 versions.json, 올리는 기준과 태그는 docs/guides/release.md 에 있다.
export const ONBOARDING_VERSION: string = versions.onboarding;
export const ARCHIVE_VERSION: string = versions.archive;
