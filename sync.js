// junta as mudanças de duas pessoas: base = o que as duas viram por último
(function(){
const clone = o => JSON.parse(JSON.stringify(o));
const boxes = d => Object.fromEntries([['pool', d.pool], ...d.tiers.map(t => [t.id, t.items])]);
// ids que continuam na mesma ordem (maior subsequência comum)
function kept(a, b){
  const m = Array.from({length:a.length+1}, () => Array(b.length+1).fill(0));
  for(let i=a.length-1;i>=0;i--) for(let j=b.length-1;j>=0;j--) m[i][j] = a[i]===b[j] ? m[i+1][j+1]+1 : Math.max(m[i+1][j], m[i][j+1]);
  const out = new Set();
  for(let i=0,j=0;i<a.length&&j<b.length;){ if(a[i]===b[j]){ out.add(a[i]); i++; j++; } else if(m[i+1][j]>=m[i][j+1]) i++; else j++; }
  return out;
}
const pick = (b, m, t) => m !== b ? m : t;
function merge(base, mine, theirs){
  const items = {};
  for(const id of new Set([...Object.keys(theirs.items), ...Object.keys(mine.items)])){
    const b = base.items[id], m = mine.items[id], t = theirs.items[id];
    if(b && (!m || !t)) continue;              // alguém apagou
    items[id] = !b ? clone(m || t) : {src:t.src, name:pick(b.name,m.name,t.name), link:pick(b.link,m.link,t.link), scale:pick(b.scale,m.scale,t.scale)};
    if(b){ // fotos extras: junto o que cada um adicionou e respeito o que cada um tirou
      const was = b.more || [], ours = m.more || [], more = (t.more || []).filter(u => ours.includes(u) || !was.includes(u));
      ours.forEach(u => { if(!was.includes(u) && !more.includes(u)) more.push(u); });
      if(more.length) items[id].more = more;
    }
  }
  const by = d => new Map(d.tiers.map(x => [x.id, x]));
  const B = by(base), M = by(mine), T = by(theirs);
  const alive = id => !(B.has(id) && (!M.has(id) || !T.has(id)));
  const common = d => d.tiers.map(x => x.id).filter(id => B.has(id) && M.has(id) && T.has(id));
  const reordered = common(mine).join() !== common(base).join();
  const [first, second] = reordered ? [mine, theirs] : [theirs, mine];
  const order = first.tiers.map(x => x.id).filter(alive);
  second.tiers.forEach((x, i) => { if(alive(x.id) && !order.includes(x.id)) order.splice(i, 0, x.id); });
  const tiers = order.map(id => { const b = B.get(id), m = M.get(id), t = T.get(id);
    return !b ? {...clone(m || t), items:[]} : {id, name:pick(b.name,m.name,t.name), color:pick(b.color,m.color,t.color), items:[]}; });
  // posição das fotos: parte da versão do outro e reaplica só o que eu movi
  const bb = boxes(base), mb = boxes(mine), tb = boxes(theirs), moved = new Set();
  for(const [key, list] of Object.entries(mb)){ const same = kept(bb[key] || [], list); list.forEach(id => { if(!same.has(id)) moved.add(id); }); }
  const out = {pool:[]}; tiers.forEach(t => out[t.id] = t.items);
  const placed = new Set();
  const put = (box, id, at) => { if(items[id] && !placed.has(id)){ box.splice(at ?? box.length, 0, id); placed.add(id); } };
  for(const [key, list] of Object.entries(tb)) list.filter(id => !moved.has(id)).forEach(id => put(out[key] || out.pool, id));
  for(const [key, list] of Object.entries(mb)) list.forEach((id, i) => {
    if(!moved.has(id)) return;
    const box = out[key] || out.pool, prev = list.slice(0, i).reverse().find(x => box.includes(x));
    put(box, id, prev ? box.indexOf(prev) + 1 : 0);
  });
  Object.keys(items).forEach(id => put(out.pool, id));
  return {size:pick(base.size, mine.size, theirs.size), items, pool:out.pool, tiers};
}
if(typeof module !== 'undefined') module.exports = merge; else window.merge = merge;
})();
