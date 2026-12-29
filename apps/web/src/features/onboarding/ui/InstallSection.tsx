import { BRAND } from '@pinproof/shared';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { LINKS } from '../model/links';
import { PushPin } from './PushPin';

interface DroppedPin {
  id: number;
  left: string;
  top: string;
  rotate: number;
  delayMs: number;
}

const FIRST_PINS: DroppedPin[] = [
  { id: 0, left: '9%', top: '34%', rotate: -11, delayMs: 0 },
  { id: 1, left: '88%', top: '28%', rotate: 9, delayMs: 150 },
  { id: 2, left: '19%', top: '62%', rotate: 13, delayMs: 300 },
  { id: 3, left: '80%', top: '60%', rotate: -6, delayMs: 450 },
];

const MAX_PINS = 24;

const STEPS = [
  { title: '압축 풀기', detail: 'pinproof-<버전>.zip 을 지우지 않을 폴더에' },
  { title: '개발자 모드 켜기', detail: 'chrome://extensions' },
  {
    title: '압축해제된 확장 프로그램 로드',
    detail: 'manifest.json 이 있는 폴더 고르기',
  },
  {
    title: '프로젝트 폴더 연결',
    detail: `개발 화면에서 ${BRAND} 아이콘 누르기`,
  },
];

export function InstallSection() {
  const ref = useRef<HTMLElement | null>(null);
  const nextId = useRef(FIRST_PINS.length);
  const [pins, setPins] = useState<DroppedPin[]>([]);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        setPins((current) => [...FIRST_PINS, ...current]);
      },
      { threshold: 0.35 },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  const dropPin = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as Element).closest('a')) return;
    const area = e.currentTarget.getBoundingClientRect();
    const pin: DroppedPin = {
      id: nextId.current++,
      left: `${e.clientX - area.left}px`,
      top: `${e.clientY - area.top}px`,
      rotate: Math.random() * 30 - 15,
      delayMs: 0,
    };
    setPins((current) => [...current, pin].slice(-MAX_PINS));
  };

  return (
    // 누른 자리에 핀이 꽂히는 장식. 기능이 아니므로 키보드 조작은 따로 두지 않는다
    <section className='start' id='start' ref={ref} onClick={dropPin}>
      <div className='drops' aria-hidden='true'>
        {pins.map((pin) => (
          <div
            key={pin.id}
            className='dp'
            style={{
              left: pin.left,
              top: pin.top,
              rotate: `${pin.rotate}deg`,
              animationDelay: `${pin.delayMs}ms`,
            }}
          >
            <PushPin />
          </div>
        ))}
      </div>
      <div className='wrap'>
        <h2>이제 내 화면에 꽂아 보세요</h2>
        <a className='btn big' href={LINKS.latestRelease}>
          최신 버전 내려받기
        </a>
        <ol className='steps'>
          {STEPS.map((step) => (
            <li key={step.title}>
              <b>{step.title}</b>
              <span>{step.detail}</span>
            </li>
          ))}
        </ol>
        <a className='guide' href={LINKS.installGuide}>
          소스 빌드와 에이전트 연결 안내
        </a>
      </div>
    </section>
  );
}
