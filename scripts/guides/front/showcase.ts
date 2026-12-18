// A static preview of the actual clients. No question service, account or game lookup.
const text:Record<string,[string,string,string,string,string,string,string]> = {
  en:['From question to Quest Log','Find the Whetstone Knife at Gatefront Ruins. Keep the steps beside your game and check them off as you go.','Ask by voice in Quick Access. Select the gold Q to see what’s left, even after you close the panel.','Copy install URL','Copied','Copy the selected URL','Install on Steam Deck'],
  es:['De la pregunta al registro de misiones','Encuentra el Cuchillo de afilar en las ruinas de la puerta. Mantén los pasos junto al juego y márcalos al avanzar.','Pregunta por voz en el acceso rápido. Selecciona la Q dorada para ver qué te queda por hacer, incluso si cerraste el panel.','Copiar URL de instalación','Copiada','Copia la URL seleccionada','Instalar en Steam Deck'],
  pt:['Da pergunta ao diário de missões','Encontre a Faca de Amolar nas Ruínas do Portão. Mantenha os passos ao lado do jogo e marque cada um ao concluir.','Pergunte por voz no Acesso Rápido. Selecione o Q dourado para ver o que falta, mesmo depois de fechar o painel.','Copiar URL de instalação','Copiada','Copie a URL selecionada','Instalar no Steam Deck'],
  de:['Von der Frage zum Questlog','Finde das Schleifmesser in den Ruinen vor dem Tor. Lass die Schritte neben dem Spiel stehen und hake sie nach und nach ab.','Stelle deine Frage per Sprache im Schnellzugriff. Das goldene Q zeigt offene Schritte auch nach dem Schließen des Menüs.','Installations-URL kopieren','Kopiert','Markierte URL kopieren','Auf Steam Deck installieren'],
  fr:['De la question au journal de quêtes','Trouvez le couteau à aiguiser dans les ruines de la porte. Gardez les étapes à côté du jeu et cochez-les en chemin.','Posez votre question à voix haute dans l’accès rapide. Le Q doré affiche les étapes restantes, même après la fermeture du panneau.','Copier l’URL d’installation','URL copiée','Copiez l’URL sélectionnée','Installer sur Steam Deck'],
  ru:['От вопроса к журналу заданий','Найдите точильный нож в Руинах у ворот. Оставьте список шагов рядом с игрой и отмечайте выполненные.','Задайте вопрос голосом в меню быстрого доступа. Нажмите на золотую Q, чтобы увидеть оставшиеся шаги, даже если вы закрывали панель.','Копировать URL установки','Скопировано','Скопируйте выделенный адрес','Установить на Steam Deck'],
  ja:['質問からクエストログへ','関門前の廃墟で砥石の小刀を探しましょう。ゲームの横に手順を表示し、進むたびにチェックできます。','クイックアクセスから音声で質問。パネルを閉じた後も、金色のQを選べば残りの手順を確認できます。','インストールURLをコピー','コピーしました','選択したURLをコピーしてください','Steam Deck にインストール'],
  ko:['질문에서 퀘스트 기록까지','관문 앞 폐허에서 숫돌 소도를 찾아보세요. 게임 옆에 단계를 띄워 두고 진행하면서 체크하세요.','빠른 액세스에서 음성으로 질문하세요. 패널을 닫은 뒤에도 금색 Q를 선택하면 남은 단계를 확인할 수 있어요.','설치 URL 복사','복사 완료','선택한 URL을 복사하세요','Steam Deck에 설치'],
  zh:['从提问到任务日志','在关卡前废墟寻找砥石小刀。将步骤显示在游戏旁，边玩边勾选。','在快速访问菜单中语音提问。即使关闭过面板，选择金色 Q 也能查看剩余步骤。','复制安装链接','已复制','请复制选中的链接','在 Steam Deck 上安装'],
};

export function showcase(html:string,lang:string,up:string){
  const [title,windows,deck,copy,done,fallback,install]=text[lang];
  const assets=`${up}assets/`;
  const stage=`<section id="guide-in-app" class="showcase">
    <div class="show-copy">
      <div class="show-choices" hidden>
        <button type="button" aria-pressed="true" data-platform="win">Windows</button>
        <button type="button" aria-pressed="false" data-platform="deck">Steam Deck</button>
      </div>
      <h2>${title}</h2>
      <div data-preview="win"><p>${windows}</p>
        <a class="show-action" href="https://apps.microsoft.com/detail/9NN4DDKMD1X3">Microsoft Store ↗</a>
        <a class="show-direct" href="https://github.com/TuriusX/Quest-Compendium/releases/latest/download/Quest-Compendium-Setup.exe">Windows .exe ↓</a>
      </div>
      <div data-preview="deck" hidden><p>${deck}</p>
        <a class="show-action" href="${up}steam-deck/">${install} →</a>
      </div>
    </div>
    <div class="show-frame" data-preview="win">
      <a href="${assets}windows-limgrave.webp"><img loading="lazy" width="2304" height="1536" src="${assets}windows-limgrave.webp" alt="Windows · Elden Ring — ${windows}"></a>
    </div>
    <div class="show-frame show-deck" data-preview="deck" hidden>
      <a href="${up}steam-deck/img/ask.png"><img loading="lazy" width="640" height="1000" src="${up}steam-deck/img/ask.png" alt="Steam Deck · Ask"></a>
      <a href="${up}steam-deck/img/quest-log.png"><img loading="lazy" width="640" height="1044" src="${up}steam-deck/img/quest-log.png" alt="Steam Deck · Quest Log"></a>
    </div>
  </section>`;

  // Older published pages have a collapsed manual installer, clean templates have just the list.
  // Reuse the translator's instructions and the release URL from the template in either case.
  const card=/<div id="steam-deck"[^>]*>[\s\S]*?<\/div>/;
  return html.replace(/<section id="guide-in-app"[^>]*>[\s\S]*?<\/section>/,()=>stage)
    .replace(card,block=>{
      const intro=block.match(/^[\s\S]*?<\/p>/)?.[0];
      const manual=block.match(/<ol\b[^>]*>[\s\S]*?<\/ol>\s*<code\b[^>]*>[^<]*quest-compendium-decky\.zip<\/code>/)?.[0];
      const end=block.match(/<a href="[^"]*steam-deck\/"[\s\S]*$/)?.[0];
      if(!intro||!manual||!end) throw Error('Missing Steam Deck installer in '+lang);
      return `${intro}
        <a data-deck-install class="text-[#a87ffb] font-semibold mb-3" href="https://deckyhub.com/plugins/quest-compendium-decky.html">DeckyHub → Discover → Quest Compendium ↗</a>
        <h4 class="font-semibold mb-2">Decky Loader · URL</h4>
        ${manual}
        <button type="button" hidden data-install-copy data-done="${done}" data-fallback="${fallback}">${copy}</button>
        <span role="status" data-install-status></span>
        ${end}`;
    });
}
