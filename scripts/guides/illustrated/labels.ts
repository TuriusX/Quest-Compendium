// Shared controls. Only mount an edition with separately reviewed guide content in that language.
const en = ['Start route','Your route','Scene','Directions','Gallery','AI illustration','In-game reference','Diagram · Not to scale','Along the way','Guide notes','Next','Previous','Close','Go to','Sources','Checklist','Show directions first','Reference guide','Illustrations are interpretations. Use the diagrams and in-game references for navigation.'] as const;
type Labels = { [K in keyof typeof en as K extends `${number}` ? K : never]: string };
const labels: Record<string, readonly string[] & Labels> = {
  en,
  es: ['Iniciar recorrido','Tu recorrido','Escena','Indicaciones','Galería','Ilustración de IA','Imagen del juego','Esquema sin escala','Por el camino','Notas de la guía','Siguiente','Anterior','Cerrar','Ir a','Fuentes','Lista','Mostrar primero las indicaciones','Guía de referencia','Las ilustraciones son interpretaciones. Usa los esquemas y las imágenes del juego para orientarte.'],
  pt: ['Iniciar rota','Sua rota','Cena','Direções','Galeria','Ilustração de IA','Imagem do jogo','Diagrama sem escala','No caminho','Notas do guia','Próximo','Anterior','Fechar','Ir para','Fontes','Lista','Mostrar direções primeiro','Guia de referência','As ilustrações são interpretações. Use os diagramas e as imagens do jogo para se orientar.'],
  de: ['Route starten','Deine Route','Szene','Wegbeschreibung','Galerie','KI-Illustration','Spielansicht','Skizze · Nicht maßstabsgetreu','Unterwegs','Hinweise','Weiter','Zurück','Schließen','Gehe zu','Quellen','Checkliste','Wegbeschreibung zuerst anzeigen','Nachschlagewerk','Die Illustrationen sind Interpretationen. Nutze die Skizzen und Spielansichten zur Orientierung.'],
  fr: ['Commencer','Votre itinéraire','Scène','Itinéraire','Galerie','Illustration par IA','Image du jeu','Schéma sans échelle','En chemin','Notes du guide','Suivant','Précédent','Fermer','Aller à','Sources','Liste','Afficher l’itinéraire en premier','Guide de référence','Les illustrations sont des interprétations. Utilisez les schémas et les images du jeu pour vous orienter.'],
  ru: ['Начать маршрут','Ваш маршрут','Сцена','Куда идти','Галерея','Иллюстрация ИИ','Кадр из игры','Схема без масштаба','По пути','Заметки','Далее','Назад','Закрыть','Перейти','Источники','Список','Сначала показывать маршрут','Справочник','Иллюстрации условны. Для навигации используйте схемы и кадры из игры.'],
  ja: ['ルート開始','ルート','場面','道順','ギャラリー','AIイラスト','ゲーム画面','模式図・縮尺は任意','道中で','攻略メモ','次へ','前へ','閉じる','移動先','出典','チェックリスト','道順を先に表示','資料集','イラストはイメージです。道順は模式図やゲーム画面で確認してください。'],
  ko: ['경로 시작','내 경로','장면','길 안내','갤러리','AI 일러스트','게임 화면','개략도 · 실제 비율과 다름','가는 길에','공략 메모','다음','이전','닫기','이동','출처','체크리스트','길 안내 먼저 보기','참고 자료','일러스트는 해석을 담은 그림입니다. 길을 찾을 때는 개략도와 게임 화면을 참고하세요.'],
  zh: ['开始路线','你的路线','场景','路线','图库','AI 插画','游戏截图','示意图 · 非等比例','沿途物品','攻略笔记','下一张','上一张','关闭','前往','来源','清单','优先显示路线','参考指南','插画仅供欣赏。请使用示意图和游戏截图确认路线。'],
};
export function controls(language: string) {
  const [start,route,scene,directions,gallery,ai,reference,diagram,items,notes,next,prev,close,go,sources,checklist,prefer,guide,disclosure] = labels[language];
  return {start,route,scene,directions,gallery,ai,reference,diagram,items,notes,next,prev,close,go,sources,checklist,prefer,guide,disclosure};
}
