import { fileURLToPath } from 'node:url';
import { defineConfig } from 'wxt';
import { readBuildCommit } from './build-commit';

/**
 * 화면 캡처(chrome.tabs.captureVisibleTab)는 사이트 권한만으로는 안 되고 activeTab 또는 <all_urls>가 필요하다.
 * 동작 범위를 localhost로 지키기 위해 activeTab을 쓴다: 툴바 아이콘(또는 Alt+Shift+B)을 누르면
 * 그 탭에서 캡처가 허용되고, 같은 origin 안에서 이동해도 유지된다(background 가 클릭을 직접 받아야 허용된다).
 * E2E 테스트(run.mjs)는 아이콘을 누르지 않으므로 PINPROOF_E2E=1 빌드에만 <all_urls>를 추가한다.
 * 검수 촬영이 다른 주소(워크트리의 개발 서버)로 옮길 때마다 아이콘을 누르지 않도록, 사용자가 패널에서 고르면 <all_urls> 를 선택 권한으로 받는다.
 * 이 권한으로는 화면 찍기만 하고, 사이트 스크립트는 사용자가 켠 사이트에만 등록한다(background 의 syncSiteScripts).
 */
const e2e = process.env.PINPROOF_E2E === '1';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  outDir: e2e ? '.output-e2e' : '.output',
  // 패널이 보여줄 빌드 커밋. 버전 숫자는 package.json 의 값이 manifest 로 들어간다
  vite: () => ({
    define: { __BUILD_COMMIT__: JSON.stringify(readBuildCommit(fileURLToPath(new URL('../..', import.meta.url)))) },
  }),
  zip: { artifactTemplate: 'pinproof-{{packageVersion}}.zip' },
  hooks: {
    // MIT 라이선스는 사본에 저작권 표시와 전문을 넣도록 요구한다. 저장소 루트의 파일을 빌드 결과에 넣는다
    'build:publicAssets': (_wxt, files) => {
      files.push({ absoluteSrc: fileURLToPath(new URL('../../LICENSE', import.meta.url)), relativeDest: 'LICENSE' });
    },
  },
  manifest: {
    // 확장 ID 고정용 공개키(ID: cjhefepniacmcgnhmfheajiiehbbiclo). 폴더를 옮겨도 ID가 바뀌지 않아 폴더 연결·작성 중 기록이 유지된다.
    // Chrome 웹스토어에 올릴 때는 이 줄을 빼야 한다(스토어가 자체 키를 쓴다).
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEArH6+DfetCI2kANOkRcnNF7COzO2YWOB2pj/XVrPLWnlz5VxN5LvZORsr0VvP2GwiXprLWwnOE5o4hiYqRDLzblUvOBKHezTXQc04aKCcSco92ZzR+t7+etDdM7P9hDp9D4WeFSaIuokb7YANXAuXBvazU05x1WI5aXIPgrDE2jwlm0kED3p+U6alMj4ZdGVQX0q5N7aEPQu6603G1tx4PvxA7eRfXHdJm4YtJv8l/oOVNDqXHDraeRnlzt4RXxdUVMa9WSkRxMsGk+2cuVA354YJixLy0diEJuyXmvsUkm/GJiFJ2G8KeblpVc42uDRh4oysiP2pz7Ul5X9Y6bQg6wIDAQAB',
    name: 'PinProof',
    description: '화면 버그를 증거와 함께 기록해 Claude Code에 건별로 넘깁니다.',
    // nativeMessaging: 내 컴퓨터의 PinProof 러너(apps/runner)를 켜고 폴더를 연결한다. 러너를 설치하지 않았으면 쓰이지 않는다
    permissions: ['sidePanel', 'storage', 'unlimitedStorage', 'tabs', 'activeTab', 'scripting', 'nativeMessaging'],
    host_permissions: ['http://localhost/*', 'http://127.0.0.1/*', ...(e2e ? ['<all_urls>'] : [])],
    // 배포 주소 등 localhost 가 아닌 사이트는 사용자가 패널에서 [이 사이트에서 켜기]를 눌러 사이트별로 허용한다
    optional_host_permissions: ['http://*/*', 'https://*/*', ...(e2e ? [] : ['<all_urls>'])],
    action: { default_title: 'PinProof 열기 (Alt+Shift+B)' },
    commands: {
      _execute_action: {
        suggested_key: { default: 'Alt+Shift+B' },
        description: 'PinProof 사이드 패널 열기',
      },
    },
  },
  webExt: { disabled: true },
});
