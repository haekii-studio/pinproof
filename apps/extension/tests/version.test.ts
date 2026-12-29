import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readBuildCommit } from '../build-commit';
import { versionLabel } from '../lib/version';

describe('versionLabel', () => {
  it('버전과 커밋을 함께 보여준다', () => {
    expect(versionLabel('0.2.0', { hash: 'b80927f', dirty: false })).toBe(
      '0.2.0 · b80927f',
    );
  });

  it('커밋하지 않은 수정이 있으면 수정됨을 붙인다', () => {
    expect(versionLabel('0.2.0', { hash: 'b80927f', dirty: true })).toBe(
      '0.2.0 · b80927f · 수정됨',
    );
  });

  it('Git 정보가 없으면 버전만 보여준다', () => {
    expect(versionLabel('0.2.0', null)).toBe('0.2.0');
  });
});

describe('readBuildCommit', () => {
  let root: string;
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  };

  beforeEach(() => {
    // Git 훅 안에서 테스트하면 GIT_DIR 등이 실제 저장소를 가리킨다. 임시 저장소만 건드리도록 지운다
    for (const key of Object.keys(process.env))
      if (key.startsWith('GIT_')) vi.stubEnv(key, undefined);
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pinproof-version-'));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const commitAll = () => {
    write('apps/extension/a.ts', 'a');
    write('docs/guide.md', 'a');
    git('init', '-q');
    git('add', '.');
    git(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'init',
    );
  };

  it('커밋한 상태면 커밋 앞자리를 읽는다', () => {
    commitAll();
    expect(readBuildCommit(root)).toEqual({
      hash: git('rev-parse', '--short=7', 'HEAD'),
      dirty: false,
    });
  });

  it('빌드에 들어가는 파일을 고치거나 추가하면 수정된 상태로 본다', () => {
    commitAll();
    write('apps/extension/a.ts', 'b');
    expect(readBuildCommit(root)?.dirty).toBe(true);
    write('apps/extension/a.ts', 'a');
    expect(readBuildCommit(root)?.dirty).toBe(false);
    write('packages/shared/new.ts', 'new');
    expect(readBuildCommit(root)?.dirty).toBe(true);
  });

  it('추가한 파일을 숨기는 Git 설정이어도 수정된 상태로 본다', () => {
    commitAll();
    git('config', 'status.showUntrackedFiles', 'no');
    write('apps/extension/new.ts', 'new');
    expect(readBuildCommit(root)?.dirty).toBe(true);
  });

  it('문서만 고쳤으면 수정된 상태로 보지 않는다', () => {
    commitAll();
    write('docs/guide.md', 'b');
    expect(readBuildCommit(root)?.dirty).toBe(false);
  });

  it('Git 저장소가 아니면 null', () => {
    write('apps/extension/a.ts', 'a');
    expect(readBuildCommit(root)).toBeNull();
  });

  it('다른 Git 저장소 안에 풀어 둔 소스면 null', () => {
    commitAll();
    write('downloaded/apps/extension/a.ts', 'a');
    expect(readBuildCommit(path.join(root, 'downloaded'))).toBeNull();
  });
});
