import { ARCHIVE_NAME, BRAND } from '@pinproof/shared';
import { useState } from 'react';
import { LINKS } from '../model/links';

const FAQ = [
  {
    q: '서버를 연결하면 무엇이 전송되나요?',
    a: '에이전트에 넘긴 항목의 메모, 기대, 카테고리, 담은 대상의 글자와 태그 이름, 앞선 반려 사유가 내가 연결한 서버로 갑니다. 검수하면 승인 · 반려 결과와 반려 사유, 에이전트가 적은 원인 요약 한 문장, 적용한 규칙의 이름과 버전도 갑니다. 넘긴 시각과 방법, 에이전트 이름, 무작위 설치 번호도 함께 갑니다. 에이전트에도 서버를 연결하면, 에이전트가 고친 뒤 원인, 수정 요약, 바뀐 값과 변경 규모를 남깁니다. 페이지 주소, 스크린샷, 소스 위치, HTML은 보내지 않습니다.',
  },
  {
    q: 'React가 아니어도, 배포 주소에서도 되나요?',
    a: '됩니다. 요소, 영역, 텍스트 담기는 프레임워크와 무관합니다. 배포 주소는 패널에서 사이트별로 켭니다.',
  },
  {
    q: `${ARCHIVE_NAME}에서 삭제하면 실제 파일도 지워지나요?`,
    a: '네. 연결한 폴더의 항목 파일과 스크린샷을 직접 옮기고 지웁니다.',
  },
];

export function LocalFlow() {
  const [connected, setConnected] = useState(false);

  return (
    <section className='local'>
      <div className='wrap'>
        <h2>기록은 내 프로젝트 폴더에 남습니다</h2>
        <div className='flow' data-on={connected}>
          <div className='node'>
            <b>Chrome</b>
            <span>화면에서 담기</span>
          </div>
          <div className='wire'>
            <i />
          </div>
          <div className='node solid'>
            <b>.pinproof/</b>
            <span>내 프로젝트 폴더</span>
          </div>
          <div className='wire late'>
            <i />
          </div>
          <div className='node'>
            <b>에이전트</b>
            <span>읽고 고치기</span>
          </div>
          <div className='up l'>
            <i />
          </div>
          <div className='up r'>
            <i />
          </div>
          <div className='server'>
            <div>
              <b>{BRAND} 서버</b>
              <span>
                직접 띄우는 Docker 서버. 넘긴 메모를 모아 에이전트가 MCP로
                읽습니다. <a href={LINKS.serverGuide}>서버 설치 안내</a>
              </span>
            </div>
            <button
              type='button'
              role='switch'
              className='sw'
              aria-checked={connected}
              aria-label={`${BRAND} 서버 연결 예시`}
              onClick={() => setConnected((on) => !on)}
            >
              <i />
            </button>
          </div>
        </div>
        <div className='faq'>
          {FAQ.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
