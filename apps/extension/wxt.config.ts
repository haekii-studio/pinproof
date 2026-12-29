import { BRAND } from '../../packages/shared/src/brand.mjs';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';
import { readBuildCommit } from './build-commit';
import { BUILD_FILE, buildFileText } from './lib/build';

/**
 * 화면 캡처(chrome.tabs.captureVisibleTab)는 사이트 권한만으로는 안 되고 activeTab 또는 <all_urls>가 필요하다.
 * 동작 범위를 localhost로 지키기 위해 activeTab을 쓴다: 툴바 아이콘(또는 Alt+Shift+B)을 누르면
 * 그 탭에서 캡처가 허용되고, 같은 origin 안에서 이동해도 유지된다(background 가 클릭을 직접 받아야 허용된다).
 * E2E 테스트(run.mjs)는 아이콘을 누르지 않으므로 PINPROOF_E2E=1 빌드에만 <all_urls>를 추가한다.
 */
const e2e = process.env.PINPROOF_E2E === '1';

/** 이 빌드만의 값. 커밋이 같아도(수정 중 빌드) 다시 빌드하면 달라져, 패널이 폴더의 새 빌드를 알아본다 */
const buildId = randomUUID();

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  outDir: e2e ? '.output-e2e' : '.output',
  // 패널이 보여줄 빌드 커밋. 버전 숫자는 package.json 의 값이 manifest 로 들어간다
  vite: () => ({
    define: {
      __BUILD_COMMIT__: JSON.stringify(
        readBuildCommit(fileURLToPath(new URL('../..', import.meta.url))),
      ),
      __BUILD_ID__: JSON.stringify(buildId),
    },
  }),
  zip: { artifactTemplate: 'pinproof-{{packageVersion}}.zip' },
  hooks: {
    // MIT 라이선스는 사본에 저작권 표시와 전문을 넣도록 요구한다. 저장소 루트의 파일을 빌드 결과에 넣는다
    'build:publicAssets': (_wxt, files) => {
      files.push({
        absoluteSrc: fileURLToPath(new URL('../../LICENSE', import.meta.url)),
        relativeDest: 'LICENSE',
      });
    },
    // 다른 파일을 모두 쓴 뒤에 불린다. 개발 서버(wxt)는 스스로 다시 불러오므로 넣지 않는다
    'build:done': (wxt) => {
      if (wxt.config.command === 'build')
        writeFileSync(
          path.join(wxt.config.outDir, BUILD_FILE),
          buildFileText(buildId),
        );
    },
  },
  manifest: {
    // 확장 ID 고정용 공개키(ID: cjhefepniacmcgnhmfheajiiehbbiclo). 폴더를 옮겨도 ID가 바뀌지 않아 폴더 연결·작성 중 기록이 유지된다.
    // Chrome 웹스토어에 올릴 때는 이 줄을 빼야 한다(스토어가 자체 키를 쓴다).
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArH6+DfetCI2kANOkRcnNF7COzO2YWOB2pj/XVrPLWnlz5VxN5LvZORsr0VvP2GwiXprLWwnOE5o4hiYqRDLzblUvOBKHezTXQc04aKCcSco92ZzR+t7+etDdM7P9hDp9D4WeFSaIuokb7YANXAuXBvazU05x1WI5aXIPgrDE2jwlm0kED3p+U6alMj4ZdGVQX0q5N7aEPQu6603G1tx4PvxA7eRfXHdJm4YtJv8l/oOVNDqXHDraeRnlzt4RXxdUVMa9WSkRxMsGk+2cuVA354YJixLy0diEJuyXmvsUkm/GJiFJ2G8KeblpVc42uDRh4oysiP2pz7Ul5X9Y6bQg6wIDAQAB',
    name: BRAND,
    description:
      'AI 에이전트가 놓친 UI·UX 디테일과 화면 버그를 증거와 함께 담아 에이전트에 넘기고 검수합니다.',
    // nativeMessaging: 내 컴퓨터의 PINProof 러너(apps/runner)를 켜고 폴더를 연결한다. 러너를 설치하지 않았으면 쓰이지 않는다
    // offscreen: 패널을 닫아도 폴더 권한이 이어지게 숨은 문서(entrypoints/keeper)가 핸들을 쥔다
    permissions: [
      'sidePanel',
      'storage',
      'unlimitedStorage',
      'tabs',
      'activeTab',
      'scripting',
      'nativeMessaging',
      'offscreen',
    ],
    host_permissions: [
      'http://localhost/*',
      'http://127.0.0.1/*',
      ...(e2e ? ['<all_urls>'] : []),
    ],
    // 배포 주소 등 localhost 가 아닌 사이트는 사용자가 패널에서 [이 사이트에서 켜기]를 눌러 사이트별로 허용한다
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    action: { default_title: `${BRAND} 열기 (Alt+Shift+B)` },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+B' },
        description: `${BRAND} 사이드 패널 열기`,
      },
    },
  },
  webExt: { disabled: true },
});
