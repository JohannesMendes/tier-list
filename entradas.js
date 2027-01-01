// prévia das 3 entradas em cortina: só aparece com ?entrada=1, 2 ou 3 no endereço
(() => {
  const ask = +new URLSearchParams(location.search).get('entrada');
  if(![1,2,3].includes(ask)) return;
  document.getElementById('intro').remove();
  const logo = '<svg viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#f4f4f5"/><path class="t" d="M11 15h30v10H31v28H21V25H11z" fill="#0b0b0d"/><path class="l" d="M35 29h9v15h10v9H35z" fill="#ff3d6e"/></svg>';
  const face = '<div class="cface">' + logo + '<strong>Tier List</strong></div>';
  const names = {1:'Abre ao meio', 2:'Faixas dos níveis', 3:'Cortina que sobe'};
  const html = {
    1:`<div class="half a">${face}</div><div class="half b">${face}</div>`,
    2:['#ff5d8f','#ff8126','#ffee3d','#5ee6a8','#6fd3ff'].map((c,i) => `<i style="--c:${c};--i:${i}"></i>`).join('') + face,
    3:`<div class="sheet">${face}</div>`
  };
  document.head.insertAdjacentHTML('beforeend', `<style>
  #curtain{position:fixed;inset:0;z-index:60;overflow:hidden;cursor:pointer}
  #curtain .cface{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px}
  #curtain svg{width:144px;height:144px;stroke:none;filter:drop-shadow(0 14px 30px #0006)}
  #curtain strong{font-size:32px;font-weight:600;letter-spacing:-.03em}
  #curtain svg .t{animation:cT .6s .1s cubic-bezier(.2,.8,.2,1) both}
  #curtain svg .l{animation:cL .6s .3s cubic-bezier(.2,.8,.2,1) both}
  @keyframes cT{from{opacity:0;transform:translateY(-16px)}}
  @keyframes cL{from{opacity:0;transform:translateX(16px)}}

  #curtain .half{position:absolute;inset:0;background:#f4f4f5;color:#0b0b0d}
  #curtain .half svg rect{fill:#fff}
  #curtain .a{clip-path:inset(0 50% 0 0);animation:left .9s 1.4s cubic-bezier(.76,0,.24,1) forwards}
  #curtain .b{clip-path:inset(0 0 0 50%);animation:right .9s 1.4s cubic-bezier(.76,0,.24,1) forwards}
  @keyframes left{to{transform:translateX(-51%)}}
  @keyframes right{to{transform:translateX(51%)}}

  #curtain i{position:absolute;left:0;width:100%;top:calc(var(--i)*20%);height:calc(20% + 1px);background:var(--c);animation:band .8s calc(1.4s + var(--i)*.08s) cubic-bezier(.76,0,.24,1) forwards}
  #curtain i:nth-of-type(even){animation-name:bandBack}
  @keyframes band{to{transform:translateX(101%)}}
  @keyframes bandBack{to{transform:translateX(-101%)}}
  #curtain.v2 .cface{color:#0b0b0d;animation:gone .35s 1.35s ease-in forwards}
  #curtain.v2 svg rect{fill:#fff}
  @keyframes gone{to{opacity:0;transform:scale(.85)}}

  #curtain .sheet{position:absolute;inset:0 0 -40px;color:#fff;background:repeating-linear-gradient(90deg,#7d0f30 0,#c81e4e 45px,#7d0f30 90px);border-bottom:8px solid #ffcf5a;border-radius:0 0 50% 50%/0 0 40px 40px;animation:up 1.1s 1.4s cubic-bezier(.7,0,.25,1) forwards}
  #curtain .sheet .cface{bottom:40px}
  @keyframes up{30%{transform:translateY(3%)}to{transform:translateY(-105%)}}

  #picker{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:55;display:flex;gap:6px;padding:6px;border:1px solid var(--line2);border-radius:999px;background:var(--s1);white-space:nowrap}
  #picker button{border-radius:999px;padding:6px 14px}
  #picker button[aria-pressed=true]{background:#fff;color:#000}
  </style>`);
  let node, timer;
  const bar = Object.assign(document.createElement('div'), {id:'picker'});
  function play(n){
    clearTimeout(timer); node?.remove();
    node = Object.assign(document.createElement('div'), {id:'curtain', className:'v' + n, innerHTML:html[n]});
    node.onclick = () => node.remove();
    document.body.append(node); timer = setTimeout(() => node.remove(), 2800);
    [...bar.children].forEach((b,i) => b.setAttribute('aria-pressed', i + 1 === n));
  }
  for(const n of [1,2,3]) bar.append(Object.assign(document.createElement('button'), {textContent:n, title:names[n], onclick:() => play(n)}));
  document.body.append(bar); play(ask);
})();
