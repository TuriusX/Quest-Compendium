export const styles = String.raw`
:root{color-scheme:dark;--bg:#111019;--panel:#1b1925;--well:#252232;--ink:#f5f1fc;--sub:#b3aec7;--faint:#393548;--rule:#302d3e;--plum:#bb9cfe;--mint:#6dcfb8;--gold:#edbb78;--rose:#f48f9e;--sky:#81b5f6;--slate:#9a98b6;--tint:#33284a;--up:#77daba;--down:#ff9daa;--shadow:0 3px 8px #09051419;--serif:Georgia,'Times New Roman',serif}
html.qc-light{--bg:#f5f4f8;--panel:#fff;--well:#f1eff7;--ink:#221d34;--sub:#645f76;--faint:#dcd8e7;--rule:#e8e4ef;--plum:#7951c8;--mint:#218675;--gold:#bb7219;--rose:#cd576d;--sky:#387fcd;--slate:#797b9c;--tint:#efe8ff;--up:#087454;--down:#b6334a;--shadow:0 2px 6px #30204407}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.5 'Segoe UI',system-ui,sans-serif;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
button,select,summary,a{font:inherit;cursor:pointer;touch-action:manipulation}
body button,html.qc-light body button,body select,html.qc-light body select{background:transparent;color:inherit;border:0;padding:0}
button:disabled{cursor:wait;opacity:.55}
button:focus-visible,summary:focus-visible,a:focus-visible,select:focus-visible{outline:3px solid var(--plum);outline-offset:3px}
svg{display:block;width:18px;height:18px;flex:none}
.wrap{width:min(1216px,92%);margin:auto}
.mast,.navwrap{background:var(--panel);border-bottom:1px solid var(--rule)}
.brandbar,.brand,.heading,.period,.cardhead,.line,.legend,.group,.item,.klabel,.foot,.navwrap a{display:flex;align-items:center;gap:10px}
.brandbar{min-height:73px}
.brand{font:600 21px/1 var(--serif);letter-spacing:-.6px}
.brand img{object-fit:contain}
.owner{font-size:12px;color:var(--sub);border-left:1px solid var(--faint);margin-left:9px;padding:3px 0 3px 18px;font-weight:500}
.space{flex:1}
#stamp,p,.muted,.foot{color:var(--sub)}
#stamp,.foot{font-size:12px}
#stamp{margin-right:6px}
#stamp:not(:empty)::before{content:"";display:inline-block;width:6px;height:6px;background:var(--mint);border-radius:50%;margin:0 7px 2px 0}
.brandbar button,html.qc-light .brandbar button{width:36px;height:36px;display:grid;place-items:center;border-radius:9px;border:1px solid var(--faint)}
.brandbar button:hover,html.qc-light .brandbar button:hover{background:var(--well)}
.navwrap{position:sticky;top:0;z-index:4}
nav{display:flex;gap:clamp(14px,3vw,44px);overflow:auto;scrollbar-width:none}
nav a{color:var(--sub);text-decoration:none;font-size:14px;white-space:nowrap;border-bottom:3px solid transparent;padding:16px 1px 13px;font-weight:550}
nav a:focus-visible{outline-offset:-4px}
nav a[aria-current],nav a:hover{color:var(--plum);border-color:currentColor}
.heading,.cardhead,.foot{justify-content:space-between}
.heading{margin:29px 0 23px}
h1,h2,h3,p{margin:0}
h1{font:500 clamp(32px,3.3vw,42px)/1.14 var(--serif);letter-spacing:-1.3px;outline:none}
h2{font:600 20px/1.27 var(--serif);letter-spacing:-.44px}
h3{font-weight:600;font-size:14px}
p{font-size:13px;line-height:1.55;margin-top:5px}
.period{border:1px solid var(--faint);background:var(--panel);border-radius:11px;padding:4px;gap:3px;flex:none}
.period button,html.qc-light .period button{font-size:13px;font-weight:600;padding:8px 16px;color:var(--sub);border-radius:7px}
.period button[aria-pressed=true],html.qc-light .period button[aria-pressed=true]{color:var(--plum);background:var(--tint)}
.period button:hover,html.qc-light .period button:hover{color:var(--ink)}
#out{display:grid;gap:18px;min-width:0;padding-bottom:42px}
.grid,.stats{display:grid;gap:18px;grid-template-columns:repeat(2,minmax(0,1fr))}
.asym{grid-template-columns:minmax(0,1.56fr) minmax(0,1fr)}
.stats{grid-template-columns:repeat(4,minmax(0,1fr))}
.box{min-width:0;background:var(--panel);border:1px solid var(--faint);border-radius:16px;padding:22px;box-shadow:var(--shadow)}
.box h2:not(:first-child){margin-top:20px}
.cardhead{margin-bottom:16px;flex-wrap:wrap}
.cardhead select,html.qc-light .cardhead select{border:1px solid var(--faint);border-radius:8px;background:var(--panel);padding:7px 8px;font-size:13px}
.cardhead p{font-size:12px}
.kpi{padding:17px 19px 18px;position:relative;overflow:hidden}
.klabel{font-size:13px;font-weight:550;color:var(--sub);gap:7px}
.klabel svg{color:var(--tone)}
.value{display:block;font-size:clamp(26px,2.55vw,35px);font-weight:600;line-height:1.22;letter-spacing:-1px;margin:10px 0 8px;overflow-wrap:anywhere}
.trend{position:absolute;right:16px;top:23px;width:31%;height:30px;pointer-events:none}
.kpi .trend+.value{margin-top:14px}
.detail,.money-note{font-size:12px;color:var(--sub)}
.detail strong{font-weight:650}
.up{color:var(--up)}.down{color:var(--down)}
a.action,.action,html.qc-light .action{color:var(--plum);font-weight:600;font-size:13px;display:inline-flex;gap:7px;align-items:center;text-decoration:none}
.action:hover{text-decoration:underline}
.cardhead .action{margin-left:auto}
.item,.group,.line{justify-content:space-between;min-width:0}
.item{padding:11px 0;border-bottom:1px solid var(--rule);font-size:13px}
.item:last-child{border-bottom:0;padding-bottom:1px}
.item>span{color:var(--sub)}
.item>b{max-width:61%;text-align:right;font-weight:600;overflow-wrap:anywhere}
.note{border-top:1px solid var(--rule);padding-top:12px;margin-top:14px;font-size:12px}
.note+p{font-size:12px}
.pill{font-size:12px;background:var(--well);border-radius:7px;padding:4px 8px;color:var(--sub)}
.ranks{display:grid;gap:14px}
.rank{display:grid;grid-template-columns:23px minmax(0,1fr) auto;align-items:center;gap:12px;font-size:13px}
.rank .idx{font-size:12px;color:var(--sub)}
.rank b{font-weight:600}
.rank .line{gap:5px;align-items:baseline;overflow-wrap:anywhere}
.track{border-radius:8px;background:var(--well);height:6px;margin-top:6px;overflow:hidden;display:flex}
.track i{display:block;background:var(--tone);height:100%;border-radius:5px}
.dot{display:inline-block;vertical-align:middle;width:9px;height:9px;border-radius:3px;background:var(--tone);margin-right:7px;flex:none}
.legend{flex-wrap:wrap;gap:7px 20px;color:var(--sub);font-size:12px}
.legend b{font-weight:600;color:var(--ink);margin-left:5px}
.ringbox{display:grid;grid-template-columns:minmax(112px, .88fr) minmax(145px,1.3fr);align-items:center;gap:6%;padding:14px 0 18px}
.ring{position:relative;border-radius:50%;aspect-ratio:1;display:grid;place-items:center}
.ring:before{content:"";position:absolute;inset:11%;border-radius:50%;background:var(--panel)}
.ring div{position:relative;text-align:center;font-size:11px;color:var(--sub);max-width:75%;overflow-wrap:anywhere}
.ring b{display:block;font-size:clamp(15px,1.45vw,20px);font-weight:650;letter-spacing:-.5px;color:var(--ink)}
.ringlist{display:grid;gap:12px}
.ringlist .line{font-size:13px;gap:4px}
.ringlist .line span{display:flex;align-items:center;min-width:0}
.ringlist b{font-weight:600}
.chart{position:relative;display:flex;height:209px;--left:34px;margin:19px 0 12px;padding:6px 0 24px var(--left);isolation:isolate}
.chart.currency{--left:57px}
.lines{position:absolute;inset:6px 0 24px var(--left);display:flex;flex-direction:column;justify-content:space-between;pointer-events:none}
.lines div{height:0;border-top:1px dashed var(--faint)}
.lines span{position:absolute;right:calc(100% + 9px);transform:translateY(-55%);font-size:11px;color:var(--sub)}
.columns{display:flex;flex:1;min-width:0;z-index:1}
.col{height:100%;display:flex;position:relative;flex:1;align-items:center;justify-content:flex-end;flex-direction:column;min-width:0;border-radius:5px 5px 0 0}
.col:hover,.col:focus-visible,.col[data-on],html.qc-light .col:hover,html.qc-light .col[data-on]{background:color-mix(in srgb,var(--plum) 11%,transparent)}
.stack{display:flex;flex-direction:column-reverse;width:68%;max-width:46px;border-radius:4px 4px 0 0;overflow:hidden}
.col i{width:100%;display:block}
.col small{position:absolute;top:calc(100% + 6px);font-size:11px;color:var(--sub);white-space:nowrap}
.columns.dense .col:first-child small{left:0}
.columns.dense .col:last-child small{right:0}
#tip{position:fixed;pointer-events:none;background:var(--panel);border:1px solid var(--faint);border-radius:10px;box-shadow:0 6px 24px #09071f29;padding:11px 14px;z-index:10;white-space:pre-line;font-size:13px;line-height:1.65;max-width:min(290px,94vw)}
.chartbox{container-type:inline-size}
@container (max-width:455px){.col:nth-child(even):not(:last-child) small{display:none}.chart{height:195px}}
@container (max-width:345px){.dense .col:nth-child(7) small,.dense .col:nth-child(25) small{display:none}}
.split{display:flex;gap:2px;margin:14px 0 16px;border-radius:6px;overflow:hidden;height:10px;background:var(--well)}
.split i{height:100%;display:block}
summary{list-style:none;display:flex;align-items:center;gap:10px;padding:15px 0}
summary::-webkit-details-marker{display:none}
summary:before{content:'›';color:var(--plum);font-size:20px;line-height:1;font-weight:600}
details[open]>summary:before{transform:rotate(90deg)}
summary .nm{flex:1}
summary .share{font-size:12px;color:var(--sub);min-width:40px;text-align:right}
details{border-top:1px solid var(--rule)}
details .inner{padding:0 4px 12px 22px}
details .inner .item>span{color:var(--ink)}
.subline{font-size:12px;color:var(--sub);margin:5px 0 3px 14px}
.group+.group{margin-top:9px}
.foot{border-top:1px solid var(--faint);padding-top:14px;flex-wrap:wrap;gap:5px}
.foot summary{padding:4px 0}
.foot details{border:0;width:100%}
#notice:not(:empty){margin-bottom:14px;padding:10px 14px;border-radius:10px;font-size:13px;background:var(--well)}
#out[aria-busy=true]{opacity:.55;pointer-events:none}
#gate{text-align:center;width:min(100%,390px);margin:12vh auto 0;padding:38px 26px}
#gate h1{font-size:31px;margin-top:15px}
#gate p{margin:14px 0 18px}
#gate button,html.qc-light #gate button{background:var(--tint);color:var(--plum);padding:11px 19px;font-weight:600;border-radius:9px}
@media(max-width:1070px){.asym{grid-template-columns:minmax(0,1.24fr) minmax(0,1fr)}.trend{display:none}.ringbox{gap:12px}.box{padding:17px}.stats,.grid,#out{gap:13px}.kpi{padding:16px}.kpi .trend+.value{margin-top:10px}}
@media(max-width:890px){.grid{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.ringbox{grid-template-columns:minmax(120px,154px) minmax(0,1fr);gap:8%;padding:8px 0}.heading{align-items:flex-start}.period button,html.qc-light .period button{padding:8px 11px}.owner{display:none}.brand{font-size:19px}.wrap{width:93%}}
@media(max-width:655px){.heading{flex-direction:column;margin:20px 0 16px;gap:15px}.period{width:100%}.period button{flex:1}.brandbar{min-height:60px;gap:7px}.brand{gap:7px;font-size:18px}.brand img{width:34px}.navwrap a{padding:12px 2px 10px;font-size:13px;gap:6px}.navwrap a svg{display:none}nav{gap:20px}.kpi{padding:13px}.klabel{font-size:12px}.klabel svg{width:15px}.value{font-size:25px}.detail{font-size:11.5px}.cardhead{gap:8px}.cardhead select{max-width:100%}.stats,.grid,#out{gap:10px}.box:not(.kpi){padding:16px}.ringbox{grid-template-columns:35% 1fr;gap:7%}#stamp{display:none}.item{font-size:12.5px}.cardhead h2{font-size:18px}.legend{gap:6px 12px}.navwrap{overflow:hidden}.trend{display:none}}
@media(max-width:365px){.brand{font-size:16px}.brandbar button,html.qc-light .brandbar button{width:32px;height:32px}.value{font-size:22px}.kpi{padding:10px}.period button,html.qc-light .period button{padding:8px}.ringbox{gap:4%}.ringlist .line{font-size:12px}.klabel svg{display:none}.box:not(.kpi){padding:13px}}
.compact{display:none}
.item>span,.nm,.rank .line span{min-width:0;overflow-wrap:anywhere}
@media(max-width:740px){
  nav{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0}
  .navwrap a{flex-direction:column;gap:4px;font-size:clamp(11px,3.25vw,13px);padding:10px 0 8px}
  .navwrap a svg,.compact{display:block}
  .navwrap a svg{width:17px;height:17px}
  .full{display:none}
}
`;
