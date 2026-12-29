import { Link } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { mountFilm } from '../lib/film';
import { SCENES } from '../model/scenes';
import { PushPin } from './PushPin';

const TICKETS = [
  { no: '#024', kind: '요소', memo: '합계가 카드 밖으로 넘쳐요' },
  { no: '#025', kind: '영역', memo: '내보내기 버튼이 화면 밖으로 잘려요' },
  { no: '#026', kind: '텍스트', memo: '상태 글자가 다 안 보여요' },
];

const ROWS = [
  { name: '한빛마트', width: '82%', amount: '4,210,000' },
  { name: '서촌책방', width: '46%', amount: '1,980,000' },
  { name: '바다약국', width: '63%', amount: '2,930,000' },
  { name: '온유카페', width: '28%', amount: '640,000' },
];

const TICKET_SHAPE =
  'M2 0H76a8 8 0 0 0 16 0H338a2 2 0 0 1 2 2V130a2 2 0 0 1-2 2H92a8 8 0 0 0-16 0H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2Z';

/** 결함이 있는 예시 화면. 세 결함(data-flaw)은 모두 CSS 의 --g(여백) 하나에서 나온다 */
function SampleApp() {
  return (
    <div className='win' data-el='win'>
      <div className='bar'>
        <i />
        <i />
        <i />
        <span>localhost:3000/settlement</span>
      </div>
      <div className='app'>
        <div className='top'>
          <b>12월 정산</b>
          <span className='find'>가맹점 검색</span>
          <span className='exp' data-flaw='1'>
            내보내기
          </span>
        </div>
        <div className='cards'>
          <div>
            <small>거래</small>
            <strong>1,284건</strong>
          </div>
          <div>
            <small>환불</small>
            <strong>₩275,000</strong>
          </div>
          <div className='sum'>
            <small>합계</small>
            <strong data-flaw='0'>₩128,845,000</strong>
          </div>
        </div>
        <div className='rows'>
          {ROWS.map((row, i) => (
            <div key={row.name}>
              <span className='n'>{row.name}</span>
              <span className='b'>
                <i style={{ width: row.width }} />
              </span>
              <span className='a'>{row.amount}</span>
              <span className='s' data-flaw={i === 2 ? '2' : undefined}>
                <span>정산 완료</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function WorkflowFilm({ header }: { header: ReactNode }) {
  const ref = useRef<HTMLElement | null>(null);

  useEffect(() => (ref.current ? mountFilm(ref.current) : undefined), []);

  return (
    <section className='film' ref={ref} aria-label='담기부터 보관까지'>
      <div className='stage' data-el='stage'>
        <div className='ground' />
        <div className='night' data-el='night' />
        {header}

        <div className='words'>
          <div className='cap' data-in='-1' data-out='0.32'>
            <h1>AI가 놓친 디테일, 핀으로 꽂으세요</h1>
            <p>
              화면에서 짚으면 에이전트가 고치고, 고친 기록은 내 폴더에 쌓입니다.
            </p>
            <div className='acts'>
              <a className='btn' href='#start'>
                Chrome에 설치
              </a>
              <Link className='btn line' to='/archive'>
                Archive 열기
              </Link>
            </div>
          </div>
          <div className='cap' data-in='0.42' data-out='1.78'>
            <h2>눈에 걸린 그 자리에 꽂습니다</h2>
            <p>
              요소, 영역, 텍스트를 고르고 메모 한 줄. 화면 증거는 함께 담깁니다.
            </p>
          </div>
          <div className='cap onnight' data-in='2.05' data-out='3.22'>
            <h2>모아서 한&nbsp;번에 넘깁니다</h2>
            <p>
              프롬프트로 복사하거나 바로 보내면, 에이전트가 원인을 찾아 고치고
              처리 기록을 남깁니다.
            </p>
          </div>
          <div className='cap' data-in='3.45' data-out='4.28'>
            <h2>고쳐졌는지 직접 보고 승인합니다</h2>
            <p>
              담을 때 화면과 지금 화면을 견주고, 아니면 사유를 적어 반려합니다.
            </p>
          </div>
          <div className='cap' data-in='4.42' data-out='5.12'>
            <h2>고친 이유까지 보관됩니다</h2>
            <p>승인한 항목은 프로젝트 폴더 안 보관함으로 들어갑니다.</p>
          </div>
        </div>

        <ol className='rail' data-el='rail'>
          {SCENES.map((scene) => (
            <li key={scene.label}>
              <button type='button'>{scene.label}</button>
            </li>
          ))}
        </ol>

        <div className='view' data-el='view' aria-hidden='true'>
          <div className='scene' data-el='scene'>
            <div className='boxback' data-el='boxback' />
            <div className='world' data-el='world'>
              <SampleApp />
              <div className='stamp' data-el='stamp'>
                승인
              </div>
            </div>
            <div className='ab' data-el='compare'>
              부모 gap <del>44px</del> → <ins>12px</ins>
            </div>
            <div>
              {TICKETS.map((t) => (
                <div className='pin' key={t.no}>
                  <PushPin />
                </div>
              ))}
            </div>
            <svg className='string' data-el='string' viewBox='0 0 640 640'>
              <rect data-el='loop' x='126' width='388' rx='10' pathLength='1' />
            </svg>
            <div>
              {TICKETS.map((t) => (
                <div className='tk' key={t.no}>
                  <svg viewBox='0 0 340 132'>
                    <path d={TICKET_SHAPE} />
                    <path d='M84 14V118' strokeDasharray='4 5' />
                  </svg>
                  <div className='no'>
                    {t.no}
                    <small>{t.kind}</small>
                  </div>
                  <b>{t.memo}</b>
                  <em>승인</em>
                </div>
              ))}
            </div>
            <div className='issue' data-el='issue'>
              <div className='nums'>
                {TICKETS.map((t) => (
                  <span key={t.no}>{t.no}</span>
                ))}
              </div>
              <b>원인: 좁은 폭에서 여백이 줄지 않음</b>
              <div className='diff'>
                <code className='old' data-el='diffOld'>
                  - gap: 44px;
                </code>
                <code className='new' data-el='diffNew'>
                  + gap: clamp(12px, 2vw, 44px);
                </code>
              </div>
            </div>
            <div className='boxfront' data-el='boxfront'>
              <span>보관함</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
