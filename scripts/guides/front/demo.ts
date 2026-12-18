import { starterCopy } from '../../../src/utils/firstAsk';
import { copy } from './copy';

type Demo = [tryIt:string, close:string, reveal:string, log:string, cellar:string, chest:string, grace:string, pack:string, hammer:string, description:string];
const labels: Record<keyof typeof starterCopy, Demo> = {
  en: ['Try the demo','Close','Show answer','Quest Log','Find the cellar','Open the chest','Rest at a Site of Grace','Check your inventory','Place a warhammer on the pedestal','Add a screenshot to your question, then check off the steps as you play.'],
  de: ['Demo testen','Schließen','Antwort anzeigen','Questlog','Den Keller finden','Die Truhe öffnen','An einem Ort der Gnade rasten','Inventar prüfen','Einen Kriegshammer auf den Sockel legen','Füge deiner Frage einen Screenshot hinzu und hake die Schritte beim Spielen ab.'],
  es: ['Probar la demo','Cerrar','Ver respuesta','Registro de misiones','Encuentra el sótano','Abre el cofre','Descansa en un lugar de Gracia','Revisa tu inventario','Coloca un martillo de guerra en el pedestal','Añade una captura a tu pregunta y marca los pasos a medida que juegas.'],
  pt: ['Testar a demo','Fechar','Ver resposta','Diário de missões','Encontre o porão','Abra o baú','Descanse em um Local de Graça','Confira seu inventário','Coloque um martelo de guerra no pedestal','Adicione uma captura de tela à pergunta e marque as etapas enquanto joga.'],
  fr: ['Essayer la démo','Fermer','Voir la réponse','Journal de quêtes','Trouver la cave','Ouvrir le coffre','Se reposer à un site de grâce','Vérifier votre inventaire','Poser un marteau de guerre sur le piédestal','Joignez une capture d’écran à votre question et cochez les étapes en jouant.'],
  ru: ['Попробовать демо','Закрыть','Показать ответ','Журнал заданий','Найдите подвал','Откройте сундук','Отдохните у места благодати','Проверьте инвентарь','Положите боевой молот на постамент','Прикрепите к вопросу снимок экрана и отмечайте выполненные шаги во время игры.'],
  ja: ['デモを試す','閉じる','回答を見る','クエストログ','地下室を探す','宝箱を開ける','祝福で休む','持ち物を確認する','台座にウォーハンマーを置く','質問にスクリーンショットを添えて、プレイしながら完了した手順にチェックを入れましょう。'],
  ko: ['데모 체험','닫기','답변 보기','퀘스트 기록','지하실 찾기','상자 열기','축복에서 쉬기','소지품 확인하기','받침대에 전쟁 망치 놓기','질문에 스크린샷을 첨부하고 플레이하면서 완료한 단계를 체크하세요.'],
  zh: ['体验演示','关闭','查看回答','任务日志','找到地窖','打开宝箱','在赐福处休息','检查背包','将战锤放在基座上','提问时附上截图，边玩边勾选已完成的步骤。'],
};
const escape = (s:string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const language = (lang:string) => Object.hasOwn(labels,lang) ? lang as keyof typeof labels : 'en';

function links(lang:string, up:string, source:'demo'|'guide'){
  // Never prefill ?ask here. The web app immediately sends such questions.
  return `<a href="https://apps.microsoft.com/detail/9NN4DDKMD1X3">Windows</a>
    <a href="${up}steam-deck/?from=${source}">Steam Deck</a>
    <a href="https://quest-compendium-890629309063.us-east1.run.app/?from=${source}">${escape(copy[lang][8])}</a>`;
}

export function guideActions(lang:string, up:string, game:string){
  const locale=language(lang);
  const key=game.toLowerCase().replace(/[^a-z0-9]/g,'');
  const demo=key==='eldenring'?'elden':key==='baldursgate3'||key==='baldursgateiii'?'bg3':'';
  const home=up+(locale==='en'?'':locale+'/');
  const trial=demo ? `<a href="${home}?from=guide#demo-${demo}">▷ ${escape(labels[locale][0])}</a>` : '';
  return `<p class="text-zinc-300 text-sm mb-4">${escape(labels[locale][9])}</p>
    <div class="flex flex-wrap gap-3 items-center">${(trial+links(locale,up,'guide')).replaceAll('<a href=', '<a class="inline-block border border-[#a87ffb]/30 rounded-full px-4 py-2 text-sm font-semibold text-[#a87ffb] hover:underline" href=')}</div>`;
}

export function withDemo(html:string, lang:string, up:string){
  const locale=language(lang);
  const { free, erDemo, bgDemo }=starterCopy[locale];
  const [tryIt,close,reveal,log,cellar,chest,grace,pack,hammer]=labels[locale];
  const scene=(id:string, image:string, [question,answer]:string[], steps:string[])=>`
    <div data-scene="${id}" hidden>
      <div class="trial-shot"><img data-src="${up}assets/${image}.webp" alt=""></div>
      <div class="trial-copy">
        <h2>${escape(question)}</h2>
        <button type="button" data-reveal>${escape(reveal)} →</button>
        <div data-answer hidden tabindex="-1">
          <p>${escape(answer)}</p>
          <h3>${escape(log)} <span aria-live="polite">0 / ${steps.length}</span></h3>
          ${steps.map(s=>`<label><input type="checkbox"><span>${escape(s)}</span></label>`).join('')}
        </div>
      </div>
    </div>`;
  const block=`<!-- QC-DEMO:START --><button type="button" hidden class="trial-open" aria-haspopup="dialog"><span aria-hidden="true">▶</span> ${escape(tryIt)}</button>
    <dialog id="qc-trial" aria-label="${escape(tryIt)}">
      <div class="trial-head"><span>✦ &nbsp;${escape(free)}</span><button type="button" data-close aria-label="${escape(close)}">×</button></div>
      <div class="trial-games"><button type="button" data-game="elden">Elden Ring</button><button type="button" data-game="bg3">Baldur’s Gate 3</button></div>
      ${scene('elden','er',erDemo,[cellar,chest,grace])}
      ${scene('bg3','rosymorn-monastery',bgDemo,[pack,hammer])}
      <div class="trial-links">${links(locale,up,'demo')}</div>
    </dialog><!-- QC-DEMO:END -->`;
  const old=/<!-- QC-DEMO:START -->[\s\S]*?<!-- QC-DEMO:END -->/;
  // Keep the existing translated manual instructions available without making
  // Developer Mode look like a prerequisite for people who use DeckyHub.
  if(!html.includes('data-deck-install')){
    html=html.replace(/(<div id="steam-deck"[^>]*>[\s\S]*?<\/p>\s*)(<ol\b[^>]*>[\s\S]*?<\/ol>\s*<code\b[^>]*>[^<]*quest-compendium-decky\.zip<\/code>)/,
      (_,intro,manual)=>intro+`<a data-deck-install class="text-[#a87ffb] font-semibold mb-3" href="https://deckyhub.com/plugins/quest-compendium-decky.html">DeckyHub → Discover → Quest Compendium ↗</a>
          <details class="mb-4"><summary class="mb-2 cursor-pointer">Decky Loader · ZIP / URL</summary>${manual}</details>`);
  }
  return old.test(html) ? html.replace(old,()=>block) : html.replace('<header class="front-hero">',s=>s+block);
}
