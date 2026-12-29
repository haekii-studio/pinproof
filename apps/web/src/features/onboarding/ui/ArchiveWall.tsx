import { ARCHIVE_NAME } from '@pinproof/shared';
import { Link } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { prefersReducedMotion } from '@/shared/lib/motion';

const ITEMS = [
  {
    project: '정산 콘솔',
    no: '#024',
    category: 'UI·UX 개선',
    memo: '합계가 카드 밖으로 넘쳐요',
  },
  {
    project: '예약 앱',
    no: '#008',
    category: '버그',
    memo: '날짜를 바꾸면 인원이 초기화돼요',
  },
  {
    project: '사내 위키',
    no: '#041',
    category: '문구',
    memo: '저장과 등록이 섞여 있어요',
  },
  {
    project: '정산 콘솔',
    no: '#025',
    category: 'UI·UX 개선',
    memo: '내보내기 버튼이 화면 밖으로 잘려요',
  },
  {
    project: '사내 위키',
    no: '#042',
    category: 'UI·UX 개선',
    memo: '표 머리글이 스크롤에 가려요',
  },
  {
    project: '예약 앱',
    no: '#009',
    category: 'UI·UX 개선',
    memo: '선택한 날짜가 눈에 안 띄어요',
  },
  {
    project: '정산 콘솔',
    no: '#026',
    category: 'UI·UX 개선',
    memo: '상태 글자가 다 안 보여요',
  },
  {
    project: '예약 앱',
    no: '#011',
    category: '문구',
    memo: '취소 버튼이 두 개로 읽혀요',
  },
  {
    project: '정산 콘솔',
    no: '#031',
    category: '버그',
    memo: '필터를 지워도 목록이 그대로예요',
  },
  {
    project: '사내 위키',
    no: '#045',
    category: '버그',
    memo: '다크 모드에서 링크가 안 보여요',
  },
  {
    project: '예약 앱',
    no: '#014',
    category: '버그',
    memo: '뒤로 가면 결제창이 다시 떠요',
  },
  {
    project: '정산 콘솔',
    no: '#033',
    category: '문구',
    memo: '빈 화면에 안내가 없어요',
  },
];

const PROJECTS = [...new Set(ITEMS.map((item) => item.project))];
const EASE = 'cubic-bezier(.16,1,.3,1)';

export function ArchiveWall() {
  const [project, setProject] = useState<string | null>(null);
  const wallRef = useRef<HTMLDivElement | null>(null);
  const ghostsRef = useRef<HTMLDivElement | null>(null);
  const before = useRef<(DOMRect | null)[] | null>(null);

  const cards = () => [...(wallRef.current?.children ?? [])] as HTMLElement[];

  const choose = (next: string | null) => {
    const wall = wallRef.current;
    if (!wall || next === project) return;
    // 줄어든 목록 때문에 아래 구역이 튀어 오르지 않게 높이를 붙잡아 둔다
    wall.style.minHeight = `${wall.offsetHeight}px`;
    before.current = cards().map((card) =>
      card.hidden ? null : card.getBoundingClientRect(),
    );
    setProject(next);
  };

  // 거르기: 빠지는 티켓은 떨어지고, 남는 티켓은 새 자리로 미끄러진다
  useLayoutEffect(() => {
    const was = before.current;
    const wall = wallRef.current;
    const ghosts = ghostsRef.current;
    before.current = null;
    if (!was || !wall || !ghosts || prefersReducedMotion()) return;
    const origin = wall.getBoundingClientRect();
    const list = cards();
    list.forEach((card) => card.getAnimations().forEach((a) => a.cancel()));
    list.forEach((card, i) => {
      const old = was[i];
      if (card.hidden) {
        if (!old) return;
        const ghost = card.cloneNode(true) as HTMLElement;
        ghost.hidden = false;
        Object.assign(ghost.style, {
          left: `${old.left - origin.left}px`,
          top: `${old.top - origin.top}px`,
          width: `${old.width}px`,
          height: `${old.height}px`,
        });
        ghosts.append(ghost);
        ghost.animate(
          [
            {},
            {
              transform: `translateY(260px) rotate(${i % 2 ? 14 : -14}deg)`,
              opacity: 0,
            },
          ],
          { duration: 480, easing: 'cubic-bezier(.5,0,.9,.5)' },
        ).onfinish = () => ghost.remove();
        return;
      }
      const now = card.getBoundingClientRect();
      card.animate(
        old
          ? [
              {
                transform: `translate(${old.left - now.left}px,${old.top - now.top}px)`,
              },
              { transform: 'none' },
            ]
          : [
              { transform: 'translateY(-160px) rotate(-9deg)', opacity: 0 },
              { transform: 'none', opacity: 1 },
            ],
        {
          duration: 680,
          delay: old ? 0 : i * 22,
          easing: EASE,
          fill: 'backwards',
        },
      );
    });
  }, [project]);

  // 처음 보일 때 한 더미에서 흩어져 제자리를 찾는다
  useEffect(() => {
    const wall = wallRef.current;
    if (!wall || prefersReducedMotion()) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const area = wall.getBoundingClientRect();
        cards().forEach((card, i) => {
          const r = card.getBoundingClientRect();
          const x = area.left + area.width / 2 - r.left - r.width / 2;
          const y = area.top + 90 - r.top - r.height / 2;
          card.animate(
            [
              {
                transform: `translate(${x}px,${y}px) rotate(${((i * 47) % 60) - 30}deg) scale(.8)`,
              },
              { transform: 'none' },
            ],
            {
              duration: 1050,
              delay: 120 + i * 45,
              easing: EASE,
              fill: 'backwards',
            },
          );
        });
      },
      { threshold: 0.12 },
    );
    observer.observe(wall);
    return () => observer.disconnect();
  }, []);

  return (
    <section className='archive'>
      <div className='wrap'>
        <div className='archive-head'>
          <h2>쌓인 디테일을 한눈에, {ARCHIVE_NAME}</h2>
          <Link className='btn reversed' to='/archive'>
            Archive 열기
          </Link>
        </div>
        <div className='filters' role='group' aria-label='프로젝트'>
          {[null, ...PROJECTS].map((name) => (
            <button
              key={name ?? 'all'}
              type='button'
              aria-pressed={project === name}
              onClick={() => choose(name)}
            >
              {name ?? '모든 프로젝트'}
              <span>
                {ITEMS.filter((item) => !name || item.project === name).length}
              </span>
            </button>
          ))}
        </div>
        <div className='wall-area'>
          <div className='wall' ref={wallRef}>
            {ITEMS.map((item) => (
              <article
                key={item.no}
                className={cn('it', item.category === '버그' && 'dark')}
                hidden={project !== null && item.project !== project}
              >
                <div>
                  <span>{item.no}</span>
                  <span>{item.category}</span>
                </div>
                <b>{item.memo}</b>
                <div>
                  <span>{item.project}</span>
                  <span>보관</span>
                </div>
              </article>
            ))}
          </div>
          <div className='ghosts' ref={ghostsRef} aria-hidden='true' />
        </div>
        <p className='note'>화면 속 항목은 예시입니다.</p>
      </div>
    </section>
  );
}
