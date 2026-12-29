import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILD_FILE, buildFileText, hasNewBuild } from '../lib/build';

/** text: 폴더에 있는 build.json 의 내용, null 이면 파일이 없다(빌드하는 중). running: 실행 중인 background 의 답 */
function setup(text: string | null, running: () => Promise<unknown>) {
  const read = vi.fn(async () => {
    if (text === null) throw new TypeError('Failed to fetch');
    return new Response(text);
  });
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: (file: string) => `chrome-extension://id/${file}`,
      sendMessage: running,
    },
  });
  vi.stubGlobal('fetch', read);
  return read;
}

describe('hasNewBuild', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('폴더의 빌드가 실행 중인 빌드와 다르면 새 빌드다', async () => {
    const read = setup(buildFileText('b'), async () => 'a');
    expect(await hasNewBuild()).toBe(true);
    expect(read).toHaveBeenCalledWith(`chrome-extension://id/${BUILD_FILE}`, {
      cache: 'no-store',
    });
  });

  it('같은 빌드면 새 빌드가 아니다', async () => {
    setup(buildFileText('a'), async () => 'a');
    expect(await hasNewBuild()).toBe(false);
  });

  it('background 가 답을 모르는 옛 빌드면 새 빌드가 있는 것이다', async () => {
    setup(buildFileText('b'), async () => undefined);
    expect(await hasNewBuild()).toBe(true);
  });

  it('background 에 묻지 못하면 새 빌드로 보지 않는다', async () => {
    setup(buildFileText('b'), async () =>
      Promise.reject(new Error('Receiving end does not exist')),
    );
    expect(await hasNewBuild()).toBe(false);
  });

  it('파일이 없거나 덜 쓰였으면 새 빌드로 보지 않는다', async () => {
    for (const text of [null, '', '{"id":"b', '{}', '{"id":""}']) {
      setup(text, async () => 'a');
      expect(await hasNewBuild()).toBe(false);
    }
  });
});
