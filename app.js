const $ = id => document.getElementById(id);
const uid = () => crypto.randomUUID();
const fresh = () => ({size:180, items:{}, pool:[], tiers:
  [['S','#ff5d8f'],['A','#ff8126'],['B','#ffee3d'],['C','#5ee6a8'],['D','#6fd3ff']]
  .map(([name,color]) => ({id:uid(), name, color, items:[]}))});
const sb = CONFIG.url ? supabase.createClient(CONFIG.url, CONFIG.key) : null;
let mine = {}, people = {}, user, row, S = fresh(), view = true, current, versions = [], names = {};
let timer, dirty = false, base = null, stamp = null, channel = null, poll = null, busyPointer = false;
const invite = new URLSearchParams(location.search).get('convite');
if(invite) sessionStorage.convite = invite;
const snap = () => structuredClone({title:row.title, data:S});

// ---------- salvar ----------
function save(){ if(view) return; dirty = true; $('status').textContent = 'Salvando…';
  clearTimeout(timer); timer = setTimeout(flush, 700); }
let saving = Promise.resolve();
const queue = job => saving = saving.then(job).catch(() => { $('status').textContent = 'Sem conexão; tento de novo.'; });
// traz o que os outros salvaram e junta com o que ainda não salvei
async function absorb(){
  const id = row?.id; if(!id) return;
  const head = await sb.from('lists').select('updated_at').eq('id', id).single();
  if(head.error || head.data.updated_at === stamp) return;
  const { data, error } = await sb.from('lists').select('title,data,updated_at').eq('id', id).single();
  if(error || row?.id !== id) return;
  const mineNow = snap();
  S = merge(base.data, mineNow.data, data.data);
  row.title = mineNow.title !== base.title ? mineNow.title : data.title;
  base = {title:data.title, data:structuredClone(data.data)}; stamp = data.updated_at;
  // entrou foto de alguém que ainda não conheço (amigo novo): busca o nome
  const unknown = Object.values(S.items).map(i => authorOf(i.src)).filter(a => a && !people[a]);
  if(unknown.length) await loadPeople([user.id, ...unknown]);
  render();
}
function busy(){ const a = document.activeElement;
  return busyPointer || $('dlg').open || (a && (a.isContentEditable || a.id === 'title' || a.type === 'color')); }
function pull(){ if(!row || busy()) return; return queue(async () => { if(!busy()) await absorb(); }); }
function flush(){ clearTimeout(timer);
  return queue(async () => {
    for(let tries = 0; dirty && row && tries < 5; tries++){
      dirty = false;
      const id = row.id, sent = snap();
      const { data, error } = await sb.from('lists').update(sent).eq('id', id).eq('updated_at', stamp).select('updated_at');
      if(error){ dirty = true; $('status').textContent = 'Não salvou. Confira a internet; tento de novo.'; return; }
      if(data.length){ base = sent; stamp = data[0].updated_at; if(!dirty) $('status').textContent = 'Salvo'; return; }
      dirty = true; const before = stamp;
      await absorb();                       // alguém salvou antes: junto e tento de novo
      if(stamp === before){ dirty = false; $('status').textContent = 'Você não pode mais editar esta lista.'; return; }
    }
  });
}
function watch(){
  unwatch(); window.live?.start(row.id);
  channel = sb.channel?.('lista-' + row.id).on('postgres_changes', {event:'UPDATE', schema:'public', table:'lists', filter:'id=eq.' + row.id}, () => pull()).subscribe();
  poll = setInterval(() => { if(dirty) flush(); else pull(); loadOpinions(); }, 3000);
}
function unwatch(){ clearInterval(poll); if(channel) sb.removeChannel(channel); channel = null; }
addEventListener('pointerdown', () => busyPointer = true, true);
addEventListener('pointerup', () => busyPointer = false, true);
addEventListener('pointercancel', () => busyPointer = false, true);
addEventListener('beforeunload', e => { if(dirty){ flush(); e.preventDefault(); } });

function url(v){
  v = (v || '').trim(); if(!v) return '';
  if(/^@?[\w.]+$/.test(v) && (v[0]==='@' || !v.includes('.'))) return 'https://instagram.com/' + v.replace('@','');
  if(!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { return new URL(v).href } catch { return '' }
}
function el(tag, props = {}, ...kids){ const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; }

function network(link){
  const u = url(link); if(!u) return '';
  const h = new URL(u).hostname.replace(/^www\./,'');
  const known = {'instagram.com':'Instagram','tiktok.com':'TikTok','x.com':'X','twitter.com':'X','youtube.com':'YouTube','twitch.tv':'Twitch','facebook.com':'Facebook'};
  return known[h] || h;
}
// quem enviou a foto: cada um só consegue gravar na própria pasta do armazenamento
const authorOf = src => src?.match(/\/fotos\/([0-9a-f-]{36})\//)?.[1];
const authorName = id => id === user.id ? 'Você' : people[id] ? display(people[id]) : 'Alguém';
function authorTag(tag, className, id){
  const face = el('i', {className:'face'}); paint(face, people[id]);
  return el(tag, {className}, face, el('b', {textContent:authorName(id)}));
}
// ---------- opiniões ----------
let opinions = [], opSig = '', opTier = null;
const opsOf = id => opinions.filter(o => o.item_id === id);
async function loadOpinions(){
  const id = row?.id; if(!id) return;
  const { data, error } = await sb.from('opinions').select('item_id,user_id,tier_id,body,updated_at').eq('list_id', id).order('updated_at');
  if(error || row?.id !== id || opPending) return;
  const unknown = data.map(o => o.user_id).filter(u => !people[u]);
  if(unknown.length) await loadPeople([user.id, ...unknown]);
  const sig = id + JSON.stringify(data); if(sig === opSig) return;
  opSig = sig; opinions = data;
  document.querySelectorAll('.card:not(.drag)').forEach(badge);
  if($('dlg').open){
    const own = opsOf(current).find(o => o.user_id === user.id);
    opTier = own?.tier_id || null; renderPick(); renderOpinions();
    if(document.activeElement !== $('opText') && !$('opText').value) $('opText').value = own?.body || '';
  }
}
function badge(c){
  c.querySelector('.ops')?.remove();
  const n = opsOf(c.dataset.id).length; if(!n) return;
  c.append(el('span', {className:'ops', textContent:n, title:n === 1 ? '1 opinião' : n + ' opiniões'}));
}
const tierChip = t => { const c = el('em', {className:'chip', textContent:t.name || 'Sem nome'}); c.style.setProperty('--c', t.color); return c; };
function renderOpinions(){
  const id = current;
  $('opList').replaceChildren(...opsOf(id).map(o => {
    const t = S.tiers.find(t => t.id === o.tier_id), head = el('div', {className:'opHead'}, authorTag('span', 'dono', o.user_id));
    if(t) head.append('colocaria em', tierChip(t));
    const item = el('li', {}, head); if(o.body) item.append(el('p', {textContent:o.body}));
    const acts = el('div', {className:'opActs'});
    if(t && !view && !t.items.includes(id)) acts.append(el('button', {textContent:'Colocar lá', onclick:() => place(id, t.id)}));
    if(o.user_id === user.id || row.owner === user.id) acts.append(el('button', {textContent:'Apagar', onclick:() => removeOpinion(id, o.user_id)}));
    if(acts.childElementCount) item.append(acts);
    return item;
  }));
}
function renderPick(){
  $('opTiers').replaceChildren(...S.tiers.map(t => {
    const b = el('button', {type:'button', onclick:() => { opTier = opTier === t.id ? null : t.id; renderPick(); saveOpinion(); }}, tierChip(t));
    b.setAttribute('aria-pressed', opTier === t.id); return b;
  }));
}
function place(item, tier){
  S.pool = S.pool.filter(i => i !== item); S.tiers.forEach(t => t.items = t.items.filter(i => i !== item));
  S.tiers.find(t => t.id === tier).items.push(item); render(); renderOpinions(); save();
}
// salva na hora: a tela muda já e a gravação vai em fila, na ordem dos toques
let opQueue = Promise.resolve(), opPending = 0;
function saveOpinion(){
  const list = row?.id, item = current, tier = opTier, body = $('opText').value.trim();
  const old = opsOf(item).find(o => o.user_id === user.id);
  if((old?.tier_id || null) === tier && (old?.body || '') === body) return;
  const gone = !tier && !body, me = user.id;
  opinions = opinions.filter(o => o !== old);
  if(!gone) opinions.push({item_id:item, user_id:me, tier_id:tier, body, updated_at:new Date().toISOString()});
  opSig = ''; opPending++;
  document.querySelectorAll('.card').forEach(badge); renderOpinions(); $('opMsg').textContent = 'Salvando…';
  opQueue = opQueue.then(async () => {
    const { error } = gone
      ? await sb.from('opinions').delete().eq('list_id', list).eq('item_id', item).eq('user_id', me)
      : await sb.from('opinions').upsert({list_id:list, item_id:item, user_id:me, tier_id:tier, body, updated_at:new Date().toISOString()}, {onConflict:'list_id,item_id,user_id'});
    opPending--;
    if(current === item) $('opMsg').textContent = error ? 'Não salvou. Confira a internet e toque de novo.' : 'Salvo.';
    else if(error) alert('Uma opinião não foi salva. Confira a internet.');
    if(error){ opSig = ''; await loadOpinions(); }
  }).catch(() => { opPending = 0; $('opMsg').textContent = 'Não salvou. Confira a internet e toque de novo.'; });
}
async function removeOpinion(item, who){
  const { error } = await sb.from('opinions').delete().eq('list_id', row.id).eq('item_id', item).eq('user_id', who);
  if(fail(error)) return;
  if(who === user.id){ opTier = null; $('opText').value = ''; renderPick(); }
  $('opMsg').textContent = ''; await loadOpinions();
}
$('opSend').onclick = saveOpinion;
$('opText').onchange = saveOpinion;
$('opText').onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); saveOpinion(); } };

// última foto que abri nesta lista (fica guardada só no meu aparelho)
const seen = { get(){ try { return localStorage['visto:' + row.id] } catch {} }, set(id){ try { localStorage['visto:' + row.id] = id } catch {} } };
function markSeen(id){
  seen.set(id);
  document.querySelectorAll('.card').forEach(c => c.classList.toggle('last', c.dataset.id === id));
}
// ---------- várias fotos da mesma pessoa ----------
let pic = 0;
const ADD_TEXT = 'Clique ou arraste aqui fotos do computador';
const picsOf = it => [it.src, ...(it.more || [])];
function renderPics(){
  const it = S.items[current]; if(!it) return;
  const all = picsOf(it); pic = Math.min(pic, all.length - 1);
  $('dImg').src = all[pic];
  const by = authorOf(all[pic]); $('dBy').hidden = !by;
  if(by) $('dBy').replaceChildren('Colocada por', authorTag('span', 'dono', by));
  $('dThumbs').replaceChildren(...(all.length > 1 ? all : []).map((src, i) => {
    const b = el('button', {type:'button', ariaLabel:'Ver foto ' + (i + 1), onclick:() => { pic = i; renderPics(); }}, el('img', {src, alt:''}));
    b.setAttribute('aria-pressed', i === pic); return b;
  }));
  $('dDrop').hidden = view || pic === 0;
  const rest = Object.keys(S.items).filter(i => i !== current);
  $('dJoin').hidden = view || !rest.length;
  if($('dJoin').hidden) $('dPick').hidden = true;
  $('dPick').replaceChildren(...rest.map(i => {
    const o = S.items[i], b = el('button', {type:'button', title:o.name || 'Sem nome', ariaLabel:'Juntar ' + (o.name || 'esta foto'), onclick:() => join(i)}, el('img', {src:o.src, alt:''}));
    return b;
  }));
}
// traz um card que já existe pra dentro desta pessoa
function join(other){
  const it = S.items[current], o = S.items[other]; if(view || !it || !o) return;
  if(!confirm('Juntar ' + (o.name ? '"' + o.name + '"' : 'esta foto') + ' nesta pessoa? Ela deixa de ser um card separado.')) return;
  const add = picsOf(o).filter(src => !picsOf(it).includes(src));
  if(add.length) (it.more ||= []).push(...add);
  it.name ||= o.name; it.link ||= o.link; $('dName').value = it.name; $('dLink').value = it.link; go();
  delete S.items[other];
  S.pool = S.pool.filter(i => i !== other); S.tiers.forEach(t => t.items = t.items.filter(i => i !== other));
  render(); show(current); save();
}
async function addMore(list){
  const item = current, target = row.id;
  for(const f of list){
    if(!f.type.startsWith('image/')) continue;
    $('status').textContent = $('dAdd').textContent = 'Enviando foto…';
    try {
      const src = await upload(f, 1400), it = S.items[item];
      if(row?.id !== target || !it) break;
      (it.more ||= []).push(src); render(); save();
      if(current === item){ pic = it.more.length; renderPics(); }
    } catch { alert('Não consegui enviar ' + f.name); }
  }
  $('dAdd').textContent = ADD_TEXT;
}
$('dAdd').onclick = () => $('moreFiles').click();
$('dJoin').onclick = () => $('dPick').hidden = !$('dPick').hidden;
for(const ev of ['dragenter','dragover']) $('dlg').addEventListener(ev, () => { if(!view) $('dAdd').classList.add('over'); });
$('dlg').addEventListener('dragleave', e => { if(!$('dlg').contains(e.relatedTarget)) $('dAdd').classList.remove('over'); });
$('dlg').addEventListener('drop', () => $('dAdd').classList.remove('over'));
$('moreFiles').onchange = e => { addMore([...e.target.files]); e.target.value = ''; };
$('dDrop').onclick = () => { const it = S.items[current]; if(!it?.more || !pic) return;
  it.more.splice(pic - 1, 1); if(!it.more.length) delete it.more; pic--; renderPics(); render(); save(); };

function card(id){
  const it = S.items[id], c = el('div', {className:'card'});
  c.dataset.id = id; c.style.setProperty('--s', it.scale);
  c.append(el('img', {alt:it.name, onload:e => c.style.setProperty('--ar', e.target.naturalWidth / e.target.naturalHeight), src:it.src}));
  if(it.name) c.append(el('span', {className:'name', textContent:it.name}));
  const net = network(it.link); if(net) c.append(el('span', {className:'net', textContent:net}));
  if(it.more?.length){ c.classList.add('multi'); c.append(el('span', {className:'qt', textContent:'+' + it.more.length, title:picsOf(it).length + ' fotos'})); }
  const by = authorOf(it.src); if(by) c.append(authorTag('span', 'by', by));
  c.tabIndex = 0; c.onkeydown = e => { if(e.key === 'Enter') show(id); };
  c.onpointerdown = e => drag(e, c);
  if(view) c.onclick = () => show(id);
  badge(c); c.classList.toggle('last', seen.get() === id);
  return c;
}
function render(){
  document.body.classList.toggle('view', view);
  $('title').value = row.title; $('title').readOnly = view; $('size').value = S.size;
  document.body.style.setProperty('--h', S.size + 'px');
  $('tiers').replaceChildren(...S.tiers.map((t, i) => {
    const name = el('b', {textContent:t.name, contentEditable:!view});
    name.title = 'Clique pra renomear';
    name.onkeydown = e => { if(e.key === 'Enter'){ e.preventDefault(); name.blur(); } };
    // colar ou arrastar texto entra sem formatação e sem quebra de linha
    name.onpaste = e => { e.preventDefault(); e.stopPropagation(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s+/g,' ')); };
    name.onbeforeinput = e => { if(e.data && e.inputType === 'insertText' && name.textContent.length >= 60 && getSelection().isCollapsed) e.preventDefault(); };
    name.classList.toggle('long', t.name.length > 2);
    name.oninput = () => { t.name = name.textContent; name.classList.toggle('long', t.name.length > 2); save(); };
    const color = el('input', {type:'color', value:t.color, title:'Cor'});
    color.onchange = () => { t.color = color.value; render(); save(); };
    const btn = (path, title, fn) => { const b = el('button', {title, ariaLabel:title, onclick:() => { fn(); render(); save(); }});
      b.innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}"/></svg>`; return b; };
    const label = el('div', {className:'label'}, name, el('div', {className:'tools edit'},
      btn('M12 19V5M6 11l6-6 6 6','Subir', () => i && S.tiers.splice(i-1, 0, ...S.tiers.splice(i,1))),
      btn('M12 5v14M6 13l6 6 6-6','Descer', () => S.tiers.splice(i+1, 0, ...S.tiers.splice(i,1))),
      color,
      btn('M6 6l12 12M18 6 6 18','Apagar linha', () => { S.pool.push(...t.items); S.tiers.splice(i,1); })));
    label.style.setProperty('--c', t.color);
    const zone = el('div', {className:'zone'}, ...t.items.map(card)); zone.dataset.tier = t.id;
    const tier = el('div', {className:'tier'}, label, zone); tier.style.setProperty('--c', t.color);
    return tier;
  }));
  $('pool').replaceChildren(...S.pool.map(card));
}
// lê a nova ordem direto da tela
function sync(){
  document.querySelectorAll('.zone').forEach(z => {
    const ids = [...z.children].map(c => c.dataset.id);
    if(z.dataset.tier === 'pool') S.pool = ids; else S.tiers.find(t => t.id === z.dataset.tier).items = ids;
  });
  save();
}
function drag(e, c){
  if(view || e.button) return;
  const x = e.clientX, y = e.clientY, r = c.getBoundingClientRect(); let ghost;
  const move = ev => {
    if(!ghost){
      if(Math.hypot(ev.clientX-x, ev.clientY-y) < 6) return;
      ghost = c.cloneNode(true); ghost.classList.add('drag'); ghost.style.width = r.width + 'px';
      document.body.append(ghost); c.classList.add('ghost');
    }
    ghost.style.left = ev.clientX - (x - r.left) + 'px'; ghost.style.top = ev.clientY - (y - r.top) + 'px';
    if(ev.clientY < 60) scrollBy(0,-20); else if(ev.clientY > innerHeight-60) scrollBy(0,20);
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    const over = under?.closest('.card'), zone = under?.closest('.zone') || under?.closest('.tier')?.querySelector('.zone');
    if(over && over !== c){ const b = over.getBoundingClientRect(); ev.clientX < b.left + b.width/2 ? over.before(c) : over.after(c); }
    else if(!over && zone && c.parentNode !== zone) zone.append(c);
  };
  const end = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    if(ghost){ ghost.remove(); c.classList.remove('ghost'); sync(); }
    else if(ev.type === 'pointerup') show(c.dataset.id);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
function show(id){
  current = id; const it = S.items[id];
  const at = S.pool.indexOf(id), many = at >= 0 && S.pool.length > 1;
  $('dPrev').hidden = $('dNext').hidden = !many;
  $('dPos').hidden = at < 0; $('dPos').textContent = 'Sem classificação: ' + (at + 1) + ' de ' + S.pool.length;
  markSeen(id);
  pic = 0; $('dPick').hidden = true; renderPics();
  $('dName').value = it.name; $('dName').readOnly = view;
  $('dLink').value = it.link; $('dScale').value = it.scale; go();
  const own = opsOf(id).find(o => o.user_id === user.id);
  opTier = own?.tier_id || null; $('opText').value = own?.body || ''; $('opMsg').textContent = ''; renderPick(); renderOpinions();
  $('dlg').showModal();
}
function go(){ const u = url($('dLink').value); $('dGo').hidden = !u; if(u) $('dGo').href = u; else $('dGo').removeAttribute('href'); }
$('dLink').oninput = go;
$('dClose').onclick = () => $('dlg').close();
function keep(){ const it = S.items[current]; if(!it) return; saveOpinion(); if(view) return;
  const next = {name:$('dName').value.trim(), link:$('dLink').value.trim(), scale:+$('dScale').value};
  if(Object.entries(next).every(([k,v]) => it[k] === v)) return;
  Object.assign(it, next); render(); save(); }
function step(d){ const at = S.pool.indexOf(current); if(at < 0 || S.pool.length < 2) return;
  keep(); show(S.pool[(at + d + S.pool.length) % S.pool.length]); }
$('dPrev').onclick = () => step(-1); $('dNext').onclick = () => step(1);
$('dlg').onkeydown = e => { if(e.target.closest('input,select') || !['ArrowLeft','ArrowRight'].includes(e.key)) return; e.preventDefault(); step(e.key === 'ArrowLeft' ? -1 : 1); };
$('dlg').onclose = () => { keep(); if(document.activeElement?.classList.contains('card')) document.activeElement.blur(); document.querySelector('.card.last')?.scrollIntoView({block:'nearest', behavior:'smooth'}); };
$('dDel').onclick = () => { delete S.items[current];
  S.pool = S.pool.filter(i => i !== current); S.tiers.forEach(t => t.items = t.items.filter(i => i !== current));
  $('dlg').close(); render(); save(); };

async function upload(f, max){
  const bmp = await createImageBitmap(f), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = el('canvas', {width:Math.round(bmp.width*k), height:Math.round(bmp.height*k)});
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise(r => cv.toBlob(r, 'image/webp', .86));
  const path = `${user.id}/${uid()}.${blob.type.split('/')[1]}`;
  const up = await sb.storage.from('fotos').upload(path, blob, { contentType:blob.type });
  if(up.error) throw up.error;
  return sb.storage.from('fotos').getPublicUrl(path).data.publicUrl;
}
async function addFiles(list, tier){
  if(view || !user || !row) return;
  if($('dlg').open) return addMore(list);          // com a foto aberta, colar ou soltar soma nela
  const target = row.id;
  for(const f of list){
    if(!f.type.startsWith('image/')) continue;
    $('status').textContent = 'Enviando foto…';
    try {
      const src = await upload(f, 1400);
      if(row?.id !== target) return;
      const id = uid();
      S.items[id] = {src, name:'', link:'', scale:1};
      (S.tiers.find(t => t.id === tier)?.items || S.pool).push(id);
      render(); save();
    } catch { alert('Não consegui enviar ' + f.name); }
  }
}
$('add').onclick = $('drop').onclick = () => $('files').click();
$('files').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); addFiles([...e.dataTransfer.files], e.target.closest?.('.tier')?.querySelector('.zone').dataset.tier); });
addEventListener('paste', e => addFiles([...e.clipboardData.files]));
$('title').oninput = () => { row.title = $('title').value; save(); };
$('size').oninput = () => { S.size = +$('size').value; document.body.style.setProperty('--h', S.size+'px'); save(); };
$('addTier').onclick = () => { S.tiers.push({id:uid(), name:'Nova', color:'#c5b3ff', items:[]}); render(); save(); };


// ---------- perfil ----------
const display = p => p?.name || '@' + (p?.username || '');
function paint(node, p){
  node.textContent = p?.avatar ? '' : display(p).replace('@','').slice(0,1).toUpperCase();
  node.style.backgroundImage = p?.avatar ? `url("${encodeURI(p.avatar)}")` : '';
}
function paintMe(){ paint($('meAvatar'), mine); $('meName').textContent = display(mine); $('meUser').textContent = '@' + (mine.username || ''); }
async function loadPeople(ids){
  const { data } = await sb.from('profiles').select('id,username,name,avatar,contact_email').in('id', [...new Set(ids)]);
  (data || []).forEach(p => people[p.id] = p);
  mine = people[user.id] || mine; paintMe();
}
function person(p){
  const face = el('span', {className:'avatar'}); paint(face, p);
  const chip = el('span', {className:'person'}, face, el('span', {textContent:display(p)}));
  if(p?.contact_email){
    const a = el('a', {href:'mailto:' + encodeURIComponent(p.contact_email).replace('%40','@'), title:'Mandar e-mail', ariaLabel:'Mandar e-mail para ' + display(p)});
    a.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 6h18v12H3zM3 7l9 7 9-7"/></svg>'; chip.append(a);
  }
  return chip;
}
let avatarUrl = null;
$('meBtn').onclick = () => { avatarUrl = mine.avatar || null; paint($('pAvatar'), mine); $('pName').value = mine.name || ''; $('pMail').value = mine.contact_email || ''; $('profile').showModal(); };
$('pClose').onclick = () => $('profile').close();
$('pPhoto').onclick = () => $('pFile').click();
$('pFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  $('pSave').disabled = true;
  try { avatarUrl = await upload(f, 400); paint($('pAvatar'), {...mine, avatar:avatarUrl}); }
  catch { alert('Não consegui enviar essa foto.'); }
  $('pSave').disabled = false;
};
$('profileForm').onsubmit = async () => {
  const patch = { name:$('pName').value.trim(), contact_email:$('pMail').value.trim(), avatar:avatarUrl };
  const { error } = await sb.from('profiles').update(patch).eq('id', user.id);
  if(fail(error)) return;
  Object.assign(mine, patch); paintMe();
  if(row) open(row.id);
};

// ---------- baixar imagem ----------
$('png').onclick = async () => {
  const W = 1600, LABEL = 180, GAP = 10, h = Math.min(S.size, 400) * 1.2;
  try {
    const rows = await Promise.all(S.tiers.map(async t => {
      let x = 0, y = 0, line = 0; const cards = [];
      for(const id of t.items){
        const it = S.items[id], img = new Image(); img.crossOrigin = 'anonymous'; img.src = it.src; await img.decode();
        let ch = h * it.scale, cw = ch * img.naturalWidth / img.naturalHeight;
        const max = W - LABEL - GAP*2; if(cw > max){ ch *= max/cw; cw = max; }
        if(x && x + cw > max){ x = 0; y += line + GAP; line = 0; }
        cards.push({img, x, y, cw, ch, name:it.name}); x += cw + GAP; line = Math.max(line, ch);
      }
      return { t, cards, height:Math.max(140, y + line + GAP*2, Math.ceil(t.name.length / 9) * 29 + 24) };
    }));
    const cv = el('canvas', {width:W, height:110 + rows.reduce((s,r) => s + r.height + 16, 0)}), c = cv.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0,0,cv.width,cv.height);
    c.fillStyle = '#fff'; c.font = '600 46px Geist, sans-serif'; c.textBaseline = 'middle'; c.fillText(row.title, 24, 55, W-48);
    let y = 110;
    for(const r of rows){
      c.fillStyle = '#0c0c0e'; c.fillRect(0,y,W,r.height);
      c.fillStyle = r.t.color; c.fillRect(LABEL-4,y,4,r.height); c.fillRect(0, y + r.height, W, 4);   // linha divisória do nível
      const size = r.t.name.length > 2 ? 24 : 54; c.font = `700 ${size}px Geist, sans-serif`; c.textAlign = 'center';
      const lines = ['']; // quebra o nome da linha em várias linhas
      for(const word of r.t.name.split(' ')){
        const last = lines.length - 1, joined = lines[last] ? lines[last] + ' ' + word : word;
        if(c.measureText(joined).width <= LABEL-24){ lines[last] = joined; continue; }
        if(lines[last]) lines.push('');
        for(const ch of word){ if(c.measureText(lines.at(-1) + ch).width > LABEL-24) lines.push(''); lines[lines.length-1] += ch; }
      }
      r.height = Math.max(r.height, lines.length * size * 1.2 + 24);
      lines.forEach((l,i) => c.fillText(l, (LABEL-4)/2, y + r.height/2 + (i - (lines.length-1)/2) * size * 1.2));
      c.textAlign = 'left';
      for(const k of r.cards){
        const px = LABEL + GAP + k.x, py = y + GAP + k.y; c.drawImage(k.img, px, py, k.cw, k.ch);
        if(k.name){ c.fillStyle = '#000b'; c.fillRect(px, py+k.ch-34, k.cw, 34); c.fillStyle = '#fff'; c.font = '500 18px Geist, sans-serif'; c.fillText(k.name, px+8, py+k.ch-17, k.cw-16); }
      }
      y += r.height + 16;
    }
    cv.toBlob(b => { const a = el('a', {href:URL.createObjectURL(b), download:(row.title.replace(/[^\p{L}\p{N} _-]/gu,'').trim() || 'tierlist') + '.png'}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
  } catch { alert('Não consegui gerar a imagem. Tente de novo.'); }
};

// ---------- telas ----------
function screen(name){ $('auth').hidden = name !== 'auth'; $('app').hidden = name === 'auth'; for(const n of ['home','editor']) $(n).hidden = n !== name; }
let mode = 'in';
function authMode(m){
  mode = m; $('msg').textContent = '';
  const t = {in:['Entrar','Entrar'], up:['Criar conta','Criar conta'], reset:['Recuperar senha','Mandar link'], pass:['Nova senha','Salvar senha']}[m];
  $('authTitle').textContent = t[0]; $('authGo').textContent = t[1];
  const show = (id, on) => { $(id).hidden = !on; $(id).required = on; $(id).disabled = !on; };
  show('username', m === 'up'); show('email', m !== 'pass'); show('password', m !== 'reset');
  $('password').autocomplete = m === 'in' ? 'current-password' : 'new-password';
  $('toSignup').textContent = m === 'in' ? 'Criar conta' : 'Já tenho conta';
  $('toSignup').hidden = m === 'pass'; $('toReset').hidden = m !== 'in';
}
$('toSignup').onclick = () => authMode(mode === 'in' ? 'up' : 'in');
$('toReset').onclick = () => authMode('reset');
$('authForm').onsubmit = async e => {
  e.preventDefault();
  if(!sb) return $('msg').textContent = 'Falta ligar o banco de dados (arquivo config.js).';
  const email = $('email').value.trim(), password = $('password').value, username = $('username').value.trim().toLowerCase();
  const redirect = location.origin + location.pathname;
  $('authGo').disabled = true; $('msg').textContent = '';
  const r = mode === 'in' ? await sb.auth.signInWithPassword({email, password})
    : mode === 'up' ? await sb.auth.signUp({email, password, options:{data:{username}, emailRedirectTo:redirect}})
    : mode === 'reset' ? await sb.auth.resetPasswordForEmail(email, {redirectTo:redirect})
    : await sb.auth.updateUser({password});
  $('authGo').disabled = false;
  if(r.error) $('msg').textContent = r.error.name === 'AuthRetryableFetchError' ? 'Não consegui falar com o servidor. Teste em uma aba anônima ou em outra internet.'
    : mode === 'in' ? (r.error.code === 'invalid_credentials' ? 'E-mail ou senha errados.' : 'Não entrou: ' + r.error.message)
    : mode === 'up' ? 'Não deu pra criar. Tente outro nome de usuário ou e-mail.' : r.error.message;
  else if(mode === 'up' && !r.data.session){ if(sessionStorage.convite) localStorage.convite = sessionStorage.convite; $('msg').textContent = 'Conta criada. Abra o link que chegou no seu e-mail.'; }
  else if(mode === 'reset') $('msg').textContent = 'Se esse e-mail tiver conta, o link chega em instantes.';
  else if(mode === 'pass'){ authMode('in'); enter(r.data.user); }
};

function fail(error){ if(error) alert('Deu erro: ' + error.message); return !!error; }
async function home(){
  await flush(); unwatch(); window.live?.stop(); row = null; history.replaceState(null, '', location.pathname); screen('home');
  const { data, error } = await sb.from('lists').select('id,root_id,owner,title,data,updated_at').order('updated_at', {ascending:false});
  if(fail(error)) return;
  await loadPeople([user.id, ...data.map(l => l.owner)]);
  const groups = Object.values(Object.groupBy(data, l => l.root_id));
  $('lists').replaceChildren(...groups.map(g => {
    const own = g.find(l => l.owner === user.id), l = own || g[0];
    const pics = Object.values(l.data.items).slice(0,4);
    const cover = el('span', {className:'cover'}, ...(pics.length ? pics.map(p => el('img', {src:p.src, alt:''})) : [el('em', {textContent:'Sem fotos'})]));
    const item = el('button', {className:'item', onclick:() => open(l.id)}, cover, el('span', {className:'meta'}, el('b', {textContent:l.title}),
      el('small', {textContent:(own ? '' : 'Enviada para você · ') + g.map(v => display(people[v.owner])).join(', ')})));
    const wrap = el('div', {className:'itemWrap'}, item);
    if(own) wrap.append(el('button', {className:'del danger', textContent:'Apagar', onclick:() => removeList(own.id, own.title)}));
    return wrap;
  }));
  cleanPhotos().catch(() => {});
  if(!groups.length) $('lists').replaceChildren(el('div', {className:'empty', textContent:'Você ainda não tem nenhuma tier list. Crie a primeira.'}));
}
// remove do armazenamento as minhas fotos que nenhuma lista usa mais
async function cleanPhotos(){
  const { data } = await sb.rpc('orphan_photos');
  if(data?.length) await sb.storage.from('fotos').remove(data);
}
async function removeList(id, title){
  if(!confirm('Apagar "' + title + '"? Não dá pra desfazer.')) return;
  const { error } = await sb.from('lists').delete().eq('id', id);
  if(!fail(error)) await home();
}
async function open(id){
  await flush();
  const { data, error } = await sb.from('lists').select('*').eq('id', id).single();
  if(error) return home();
  const res = await sb.from('lists').select('id,owner,created_at').eq('root_id', data.root_id).order('created_at');
  if(fail(res.error)) return;
  const owner = data.owner === user.id;
  const invited = !owner && !!(await sb.from('editors').select('list_id').eq('list_id', id).eq('user_id', user.id)).data?.length;
  row = data; S = data.data; versions = res.data; view = !owner && !invited;
  base = snap(); stamp = data.updated_at; dirty = false;
  $('remove').hidden = !owner; $('send').hidden = view; $('copy').hidden = $('blank').hidden = owner;
  const mem = await sb.from('members').select('user_id').eq('root_id', data.root_id);
  await loadPeople([user.id, ...versions.map(v => v.owner), ...(mem.data || []).map(m => m.user_id), ...Object.values(S.items).map(i => authorOf(i.src)).filter(Boolean)]);
  $('people').replaceChildren(...(mem.data || []).filter(m => m.user_id !== user.id).map(m => person(people[m.user_id])));
  history.replaceState(null, '', '?lista=' + row.id); $('status').textContent = ''; screen('editor');
  const count = {};
  $('versions').replaceChildren(...versions.map(v => {
    const n = count[v.owner] = (count[v.owner] || 0) + 1;
    const b = el('button', {textContent:(v.owner === user.id ? 'Sua versão' : 'Versão de ' + display(people[v.owner])) + (n > 1 ? ' ' + n : ''), onclick:() => open(v.id)});
    b.setAttribute('aria-current', v.id === row.id); return b;
  }));
  opinions = []; opSig = '';
  render(); watch(); await loadOpinions();
}
async function create(title, data, root){
  const id = uid();
  const { error } = await sb.from('lists').insert({ id, root_id:root || id, title, data });
  if(!fail(error)) await open(id);
}
// mesmas fotos e linhas, mas tudo sem classificação
function emptied(d){ const c = structuredClone(d); c.pool = Object.keys(c.items); c.tiers.forEach(t => t.items = []); return c; }
$('newList').onclick = () => create('Minha tier list', fresh());
$('copy').onclick = () => create(row.title, structuredClone(S), row.root_id);
$('blank').onclick = () => create(row.title, emptied(S), row.root_id);
$('back').onclick = $('logo').onclick = home;
$('remove').onclick = () => { dirty = false; clearTimeout(timer); removeList(row.id, row.title); };
$('send').onclick = () => {
  $('linkRow').hidden = row.owner !== user.id; $('linkOut').hidden = true; $('shareMsg').textContent = '';
  $('toUser').value = ''; $('linkView').disabled = $('linkEdit').disabled = !!row.no_link;
  if(row.no_link && row.owner === user.id) $('shareMsg').textContent = 'Esta lista tem o link bloqueado por causa das fotos dela. Crie uma nova tier list para usar os links.';
  $('share').showModal();
};
$('shareClose').onclick = () => $('share').close();
async function makeLink(edit){
  await flush();
  const { data, error } = await sb.rpc('create_link', { list:row.id, edit });
  if(error){ $('shareMsg').textContent = error.message; return; }
  const link = location.origin + location.pathname + '?convite=' + data;
  $('linkOut').value = link; $('linkOut').hidden = false; $('linkOut').select();
  const copied = await navigator.clipboard?.writeText(link).then(() => true, () => false);
  $('shareMsg').textContent = (copied ? 'Link copiado. ' : 'Copie o link acima. ') + (edit ? 'Quem abrir edita junto com você.' : 'Quem abrir vê, pode opinar nas fotos e fazer a própria.');
}
$('linkView').onclick = () => makeLink(false);
$('linkEdit').onclick = () => makeLink(true);
$('linkStop').onclick = async () => {
  const { error } = await sb.rpc('stop_links', { list:row.id });
  $('linkOut').hidden = true;
  $('shareMsg').textContent = error ? error.message : 'Links desativados e edição dos convidados removida.';
};
$('toSend').onclick = async () => {
  const to = $('toUser').value.trim().replace(/^@/, '').toLowerCase(); if(!to) return;
  await flush();
  const { error } = await sb.rpc('share_list', { root:row.root_id, to_username:to });
  $('shareMsg').textContent = error ? error.message : 'Pronto. Já aparece na conta de @' + to + '.';
};
$('out').onclick = () => { $('profile').close(); sb.auth.signOut(); };

async function enter(u){
  user = u; window.autoMusic?.();
  const token = sessionStorage.convite || localStorage.convite;
  if(token){
    delete sessionStorage.convite; delete localStorage.convite;
    const { data, error } = await sb.rpc('join_link', { t:token });
    if(!error) return open(data);
    alert(error.message);
  }
  const id = new URLSearchParams(location.search).get('lista');
  id ? open(id) : home();
}
authMode('in'); screen('auth');
if(sessionStorage.convite) $('msg').textContent = 'Você recebeu uma tier list. Entre ou crie sua conta para ver.';
sb?.auth.onAuthStateChange((event, session) => setTimeout(() => {
  if(event === 'PASSWORD_RECOVERY'){ authMode('pass'); screen('auth'); }
  else if(!session){ unwatch(); window.live?.stop(); user = row = null; people = {}; mine = {}; window.stopMusic?.(); history.replaceState(null, '', location.pathname); $('authForm').reset(); authMode('in'); screen('auth'); if(sessionStorage.convite) $('msg').textContent = 'Você recebeu uma tier list. Entre ou crie sua conta para ver.'; }
  else if(!user && mode !== 'pass') enter(session.user);
}));
