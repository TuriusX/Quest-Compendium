import React, { useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Camera, ChevronRight, Compass, Gem } from 'lucide-react';
import { useLocale, useT } from '../i18n';
import { starterCopy, starterGame } from '../utils/firstAsk';
import './firstAsk.css';

type Props = {
  name: string;
  appId: number;
  keys?: string;
  busy: boolean;
  choose: (question: string) => void;
};

export function FirstAsk({ name, appId, keys, busy, choose }: Props) {
  const copy = starterCopy[useLocale()];
  const t = useT();
  const game = starterGame(appId, name);
  const [demo, setDemo] = useState(false);
  const demoButton = useRef<HTMLButtonElement>(null);
  const er = game === 'elden';
  const [question, answer] = er ? copy.erDemo : copy.bgDemo;
  const changeExample = (next: boolean) => {
    setDemo(next);
    requestAnimationFrame(() => {
      const button = demoButton.current;
      const scroll = button?.closest('[data-qc-scroll]');
      if (scroll) scroll.scrollTop = 0;
      button?.focus({ preventScroll: true });
    });
  };
  return (
    <section className="first-ask">
      {!demo && <>
        <h2>{copy.title}</h2>
        <p role="status">{busy ? copy.busy : copy.hint}</p>
        {copy[game].map((template, i) => {
          const text = template.replace('{game}', () => name);
          const Icon = i ? Gem : Compass;
          return <button type="button" key={template} className="first-pick" data-pad-stop="quick"
            onClick={() => choose(text)}>
            <Icon size={19} aria-hidden="true" /><span>{text}</span><ArrowUpRight size={16} aria-hidden="true" />
          </button>;
        })}
      </>}
      <button ref={demoButton} type="button" className="first-demo" data-pad-stop="quick"
        aria-expanded={demo} onClick={() => changeExample(!demo)}>
        {demo ? <><ArrowLeft size={16} />{copy.back}</> : <>
          <img src={er ? './folio/er.webp' : './folio/rosymorn-monastery.webp'} alt="" />
          <span><Camera size={19} />{copy.demo}</span>
          <ChevronRight size={18} />
        </>}
      </button>
      {demo && <div className="first-example">
        <figure>
          <img alt="" src={er ? './folio/er.webp' : './folio/rosymorn-monastery.webp'} />
          <figcaption>{er ? 'ELDEN RING' : 'Baldur’s Gate 3'}</figcaption>
        </figure>
        <strong>{copy.free}</strong>
        <h2>{question}</h2>
        <p>{answer}</p>
        <p className="first-shortcut">{t('tour2.shotB', { keys: keys || 'Ctrl+Shift+S' })}</p>
      </div>}
    </section>
  );
}
