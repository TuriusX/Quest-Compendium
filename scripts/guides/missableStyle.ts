// Scoped to the checklist, including when a native app embeds its article.
export const checklistCSS = `
.qcm{--fg:#f3f2fa;--sub:#c7c8d8;--dim:#aaacc1;--edge:#ffffff23;--panel:#191a26;--wash:#ffffff08;--accent:#95e5da;--amber:#ffcc87;--violet:#c4a9ff;color:var(--fg);line-height:1.55;overflow-wrap:anywhere;container-type:inline-size}
.qcm.orbit{--accent:#90d1ff}.qcm.ember{--accent:#f7c096}
html.qc-light .qcm{--fg:#201d33;--sub:#403b52;--dim:#5e586b;--edge:#342f5128;--panel:#fffefa;--wash:#21163606;--accent:#125a60;--amber:#89430b;--violet:#6232a4}
.qcm *{box-sizing:border-box}.qcm [hidden],.qcm:not([data-ready]) .mjs{display:none!important}
.qcm a{color:var(--violet);text-underline-offset:4px}.qcm a:hover{text-decoration:underline}
.qcm :focus-visible{outline:3px solid var(--violet);outline-offset:3px}
.qcm .crumb{font-size:14px;color:var(--dim);margin-bottom:14px}
.qcm .banner{position:relative;overflow:hidden;border-radius:19px;background:#101420;isolation:isolate;color:white}
.qcm .scene{position:absolute;right:0;top:0;width:65%;height:100%;z-index:-2}
.qcm .scene img{width:100%;height:100%;object-fit:cover}
.qcm .banner:before{position:absolute;inset:0;content:"";z-index:-1;background:linear-gradient(90deg,#101420 36%,rgba(16,20,32,.95) 48%,rgba(16,20,32,.08) 90%),linear-gradient(0deg,#101420a1,transparent)}
.qcm .brief{padding:clamp(20px,4cqw,42px);max-width:65%}
.qcm .eyebrow,.qcm .badge{font:700 11px/1.45 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase}
.qcm .banner .eyebrow{color:#ffd59e}
.qcm .banner h1{color:#fff!important;font:600 clamp(30px,4.4cqw,46px)/1.06 Georgia,serif;letter-spacing:-.035em;text-wrap:balance;margin:12px 0 20px}
.qcm .brief b{display:block;color:#fff;font-size:17px;line-height:1.4}
.qcm .brief p{font-size:15px;color:#dcdfeb;line-height:1.6;margin:7px 0 0}
.qcm .rail,.qcm .tools,.qcm .path,.qcm .foot{display:flex;flex-wrap:wrap;align-items:center;gap:9px 16px}
.qcm .rail{gap:6px;margin:16px 0}.qcm .rail a{flex:auto;display:flex;align-items:center;justify-content:center;gap:7px;color:var(--fg);border:1px solid var(--edge);background:var(--wash);border-radius:9px;min-height:44px;padding:8px 10px;font-size:14px;font-weight:600}
.qcm .rail span,.qcm .eyebrow{color:var(--accent)}.qcm .rail span{font:600 12px ui-monospace,monospace}
.qcm .tools{padding:14px 0;border-block:1px solid var(--edge);font-size:14px;color:var(--sub)}
.qcm progress{display:block;width:100%;height:6px;border-radius:8px;overflow:hidden;background:var(--edge);accent-color:var(--accent);border:none}
.qcm progress::-webkit-progress-bar{background:var(--edge)}.qcm progress::-webkit-progress-value{background:var(--accent)}
.qcm .tools input[type=search]{font:inherit;flex:1;min-width:min(100%,175px);padding:10px 13px;background:var(--panel);border:1px solid var(--edge);border-radius:9px;color:var(--fg)}
.qcm input::placeholder{color:var(--dim)}.qcm label{display:flex;align-items:center;gap:9px;min-height:44px;cursor:pointer}
.qcm input[type=checkbox]{accent-color:var(--violet);width:20px;height:20px;cursor:pointer;flex-shrink:0}
.qcm .note{font-size:13px;color:var(--dim);margin:9px 0}.qcm button{font:inherit;color:var(--violet);cursor:pointer}
.qcm section{scroll-margin-top:96px;margin:36px 0}
.qcm h2{color:var(--fg);margin:5px 0 10px;font:600 clamp(25px,3.4cqw,33px)/1.13 Georgia,serif;letter-spacing:-.018em}
.qcm .advice{max-width:80ch;border-left:3px solid var(--accent);padding:3px 0 3px 15px;margin:16px 0 20px;color:var(--sub);line-height:1.57}
.qcm .deck{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px}
.qcm .loot{display:flex;flex-direction:column;gap:12px;border-radius:14px;background:var(--panel);border:1px solid var(--edge);padding:18px;min-width:0;scroll-margin-top:95px}
.qcm .loot header{display:flex;align-items:center;gap:13px;position:static;background:transparent;padding:0;border:0}
.qcm .sigil{flex:none;border-radius:12px;background:#162838;border:1px solid #96e7dc35;color:#9ee7e1;padding:7px;width:52px;height:52px}
.qcm .miss .sigil{color:#ffd192;background:#36261d;border-color:#ffc47947}
.qcm .choice .sigil{color:#cbb1ff;background:#29233f;border-color:#cbb1ff57}
.qcm .badge{color:var(--accent)}.qcm .miss .badge{color:var(--amber)}.qcm .choice .badge{color:var(--violet)}
.qcm h3{margin:2px 0;font-weight:700;font-size:18px;line-height:1.25;color:var(--fg)}
.qcm .loot p{font-size:15px;color:var(--sub);margin:0}.qcm .loot .end{background:var(--wash);border-radius:8px;padding:10px 12px;color:var(--fg);font-size:14px}.qcm .end strong{color:var(--accent)}.qcm .miss .end strong{color:var(--amber)}.qcm .choice .end strong{color:var(--violet)}
.qcm .mark{margin-top:auto;border-top:1px solid var(--edge);font-size:14px;margin-bottom:-7px}.qcm .mark label{width:100%}
.qcm .loot[data-done]{border-color:var(--accent)}.qcm .loot[data-done] h3{text-decoration:line-through}
.qcm .path{font-size:14px;color:var(--dim);margin-top:10px}.qcm .path a,.qcm summary{padding:10px 0}
.qcm details{margin-top:10px}.qcm summary{font-size:15px;font-weight:600;cursor:pointer;color:var(--sub)}
.qcm .foot{font-size:14px;border-top:1px solid var(--edge);margin:16px 0;padding-top:18px;color:var(--dim)}
@container (max-width:670px){.qcm .scene{height:210px;width:100%}.qcm .brief{max-width:none;padding-top:138px}.qcm .banner:before{background:linear-gradient(180deg,transparent 25px,#10142094 106px,#101420 196px)}.qcm .loot{padding:15px}.qcm section{margin:26px 0}.qcm .tools input[type=search]{flex-basis:100%}.qcm .tools{justify-content:space-between}}
@media print{.qcm .mjs,.qcm .scene,.qcm .rail{display:none!important}.qcm .loot{break-inside:avoid}}
`;
