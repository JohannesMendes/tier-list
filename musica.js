// entrada, configurações e música
(() => {
const $ = id => document.getElementById(id);
const pref = (k, v) => { try { if(v === undefined) return localStorage.getItem('tl.'+k); localStorage.setItem('tl.'+k, v); } catch { return null } };

// ---------- animação de entrada ----------
let introTimer;
function intro(){
  const i = $('intro'); if(!i) return; clearTimeout(introTimer);
  i.classList.remove('play'); i.hidden = false; void i.offsetWidth; i.classList.add('play');
  introTimer = setTimeout(() => i.hidden = true, 2100);
}
if($('intro')) $('intro').onclick = () => $('intro').hidden = true;
if(!$('intro')) {} else if(pref('intro') === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) $('intro').hidden = true; else intro();
$('introOn').checked = pref('intro') !== 'off';
$('introOn').onchange = e => pref('intro', e.target.checked ? 'on' : 'off');
$('replay').onclick = () => { $('settings').close(); intro(); };

// ---------- músicas ----------
const builtin = [['madrugada','Madrugada'],['nevoa','Névoa'],['estrada','Estrada'],['janela','Janela'],['chuva','Chuva'],['farol','Farol']].map(([f,name]) => ({id:f, name, url:`musicas/${f}.mp3`, file:f+'.mp3'}));
let tracks = [...builtin], current = Math.max(0, builtin.findIndex(t => t.id === pref('track')));
const audio = new Audio(); audio.preload = 'none';
audio.volume = $('volume').value = pref('volume') ?? .4;
let loopId = pref('loop') || '';   // vazio = todas em sequência
function setLoop(id){ loopId = id; pref('loop', id); }

function db(mode, fn){ return new Promise((ok, no) => {
  const r = indexedDB.open('tl-musicas', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('s', {keyPath:'id'});
  r.onerror = () => no(r.error);
  r.onsuccess = () => { const t = r.result.transaction('s', mode), q = fn(t.objectStore('s')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); };
});}
const custom = s => ({id:s.id, name:s.name, url:URL.createObjectURL(s.blob), file:s.name, mine:true});

const icon = d => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const PLAY = 'M7 5l12 7-12 7z', PAUSE = 'M8 5v14M16 5v14';
function paint(){
  const on = !audio.paused;
  $('playBtn').innerHTML = icon(on ? PAUSE : PLAY);
  $('playBtn').title = on ? 'Pausar música' : 'Tocar música'; $('playBtn').setAttribute('aria-label', $('playBtn').title);
  $('tracks').replaceChildren(...tracks.map((t, i) => {
    const li = document.createElement('li'); if(i === current) li.className = 'on';
    const play = document.createElement('button'); play.className = 'ghost track';
    play.innerHTML = icon(i === current && on ? PAUSE : PLAY) + '<span></span>'; play.lastChild.textContent = t.name;
    play.onclick = () => {
      if(i === current && !audio.paused) return stopByUser();
      if(loopId && loopId !== t.id) setLoop('');
      pref('music', 'on'); start(i);
    };
    const one = document.createElement('button'); const looping = loopId === t.id;
    one.className = 'ghost loop'; one.title = looping ? 'Parar de repetir só esta' : 'Repetir só esta';
    one.setAttribute('aria-label', one.title + ': ' + t.name); one.setAttribute('aria-pressed', looping);
    one.innerHTML = icon('M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3');
    one.onclick = () => {
      if(looping){ setLoop(''); paint(); return; }
      setLoop(t.id); pref('music', 'on');
      if(i === current && !audio.paused) paint(); else start(i);
    };
    const down = document.createElement('a'); down.className = 'btn ghost'; down.href = t.url; down.download = t.file; down.title = 'Baixar'; down.setAttribute('aria-label', 'Baixar ' + t.name);
    down.innerHTML = icon('M12 4v12M7 11l5 5 5-5M5 20h14'); li.append(play, one, down);
    if(t.mine){
      const del = document.createElement('button'); del.className = 'ghost'; del.title = 'Remover'; del.setAttribute('aria-label', 'Remover ' + t.name); del.innerHTML = icon('M6 6l12 12M18 6 6 18');
      del.onclick = async () => {
        await db('readwrite', s => s.delete(t.id)).catch(() => {});
        if(i === current){ audio.pause(); audio.removeAttribute('src'); current = 0; } else if(i < current) current--;
        tracks.splice(i, 1); paint();
      };
      li.append(del);
    }
    return li;
  }));
}
function start(i){
  current = (i + tracks.length) % tracks.length;
  const t = tracks[current];
  if(audio.dataset.id !== t.id){ audio.src = t.url; audio.dataset.id = t.id; }
  pref('track', t.id);
  audio.play().catch(() => paint()); paint();
}
audio.onplay = audio.onpause = paint;
audio.onended = () => { if(loopId === tracks[current].id){ audio.currentTime = 0; audio.play(); } else start(current + 1); };
function stopByUser(){ pref('music', 'off'); audio.pause(); }
$('playBtn').onclick = () => { if(audio.paused){ pref('music', 'on'); start(current); } else stopByUser(); };

// começa sozinha ao entrar; se o navegador bloquear o som, começa no primeiro clique ou tecla
function firstTouch(e){
  if(e.target.closest?.('#playBtn, #settings')) return;
  removeAutoListeners();
  if(pref('music') !== 'off' && audio.paused && !$('app').hidden) start(current);
}
function removeAutoListeners(){ removeEventListener('pointerdown', firstTouch, true); removeEventListener('keydown', firstTouch, true); }
window.autoMusic = () => {
  if(pref('music') === 'off' || !audio.paused) return;
  start(current);
  addEventListener('pointerdown', firstTouch, true); addEventListener('keydown', firstTouch, true);
};
$('volume').oninput = e => { audio.volume = e.target.value; pref('volume', e.target.value); };
$('addSong').onclick = () => $('songFile').click();
$('songFile').onchange = async e => {
  for(const f of e.target.files){
    const s = {id:crypto.randomUUID(), name:f.name, blob:f};
    try { await db('readwrite', st => st.put(s)); } catch { alert('Não consegui guardar ' + f.name + '. Ela toca só até fechar a página.'); }
    tracks.push(custom(s));
  }
  e.target.value = ''; paint();
};
db('readonly', s => s.getAll()).then(all => { tracks.push(...all.map(custom)); const i = tracks.findIndex(t => t.id === pref('track')); if(i >= 0 && audio.paused) current = i; paint(); }).catch(() => {});

// ---------- configurações ----------
$('cfgBtn').onclick = () => { paint(); $('settings').showModal(); };
$('cfgClose').onclick = () => $('settings').close();
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => document.querySelectorAll('[data-tab]').forEach(o => {
  o.setAttribute('aria-selected', o === b); $('tab-' + o.dataset.tab).hidden = o !== b;
}));
// sair da conta para a música
window.stopMusic = () => { removeAutoListeners(); audio.pause(); };
paint();
})();
