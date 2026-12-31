// cursores ao vivo: cada um vê o mouse dos outros que estão na mesma lista
(() => {
  const COLORS = ['#ff5d8f','#6fd3ff','#5ee6a8','#ffee3d','#c5b3ff','#ff8126'];
  const color = id => COLORS[[...id].reduce((s, ch) => s + ch.charCodeAt(0), 0) % COLORS.length];
  const cursors = new Map();
  let ch = null, listId = null, others = 0, ready = false, last = 0, timer;

  const drop = id => { cursors.get(id)?.remove(); cursors.delete(id); };
  function stop(){
    if(ch){ if(ready && others) ch.send({type:'broadcast', event:'c', payload:{u:user?.id, off:true}}); sb.removeChannel(ch); }
    ch = listId = null; ready = false; others = 0; [...cursors.keys()].forEach(drop);
  }
  function start(id){
    if(listId === id || !sb?.channel) return;
    stop(); listId = id;
    ch = sb.channel('cursor-' + id, {config:{presence:{key:user.id}}});
    ch.on('broadcast', {event:'c'}, ({payload}) => draw(payload))
      .on('presence', {event:'sync'}, () => {
        const here = Object.keys(ch?.presenceState() || {});
        others = here.filter(k => k !== user.id).length;
        [...cursors.keys()].filter(k => !here.includes(k)).forEach(drop);
      })
      .subscribe(status => { ready = status === 'SUBSCRIBED'; if(ready) ch.track({}); });
  }

  // a posição vai relativa à foto ou à linha, então bate mesmo em telas de tamanhos diferentes
  function where(x, y){
    const hit = document.elementFromPoint(x, y)?.closest('.card:not(.drag), .zone');
    const box = hit || $('editor'), r = box.getBoundingClientRect();
    const key = !hit ? {} : hit.dataset.id ? {card:hit.dataset.id} : {zone:hit.dataset.tier};
    return {...key, x:(x - r.left) / r.width, y:hit ? (y - r.top) / r.height : y - r.top};
  }
  function draw(p){
    if(!p?.u || p.u === user?.id) return;
    if(p.off) return drop(p.u);
    const hit = p.card ? document.querySelector(`.card[data-id="${CSS.escape(p.card)}"]`)
      : p.zone ? document.querySelector(`.zone[data-tier="${CSS.escape(p.zone)}"]`) : null;
    if((p.card || p.zone) && !hit) return;
    const r = (hit || $('editor')).getBoundingClientRect();
    let node = cursors.get(p.u);
    if(!node){
      node = el('div', {className:'cursor'}, el('b'));
      node.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 16 18"><path d="M1 1l14 7-6 2-3 7z"/></svg>');
      node.style.setProperty('--c', color(p.u)); document.body.append(node); cursors.set(p.u, node);
    }
    node.querySelector('b').textContent = String(p.n || 'Alguém').slice(0, 40);
    const x = r.left + p.x * r.width, y = r.top + (hit ? p.y * r.height : p.y);
    node.style.transform = `translate(${x + scrollX}px, ${y + scrollY}px)`;
  }

  function send(data){ if(ready && others) ch.send({type:'broadcast', event:'c', payload:{u:user.id, n:display(mine), ...data}}); }
  const away = () => { clearTimeout(timer); send({off:true}); };
  addEventListener('pointermove', e => {
    if(!row || $('editor').hidden || $('dlg').open) return;
    const go = () => { last = Date.now(); send(where(e.clientX, e.clientY)); };
    clearTimeout(timer);                       // no máximo ~12 envios por segundo, sem perder o último
    if(Date.now() - last >= 80) go(); else timer = setTimeout(go, 80);
  });
  addEventListener('pointerup', e => { if(e.pointerType !== 'mouse') away(); });
  document.documentElement.addEventListener('mouseleave', away);
  document.addEventListener('visibilitychange', () => { if(document.hidden) away(); });
  // abriu uma foto: o cursor sai da tela dos outros
  new MutationObserver(() => { if($('dlg').open) away(); }).observe($('dlg'), {attributes:true, attributeFilter:['open']});

  window.live = {start, stop};
})();
