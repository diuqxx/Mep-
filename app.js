/* ═══════════ STAN ═══════════ */
const COLORS=['#8B9096','#6FBF8F','#D9A94C','#D96A5C','#7FA6C9','#A98FCB'];
const UNITS={kg:'g',l:'ml',szt:'szt'};           // jednostka bazowa → jednostka gramatury
const ALLOWED_UNITS=['kg','l','szt'];
const blank=()=>({
  ingredients:[],                                  // {id,name,unit:'kg|l|szt',price}  price = zł za 1 kg / 1 l / 1 szt
  dishes:[],                                       // {id,name,sale,color,tags,comment,items:[{type:'ref',ingId,qty}|{type:'adhoc',name,unit,price,qty}]}
  mep:{portions:{},custom:[],checks:{}},           // custom:{id,name,qty,own}  own=true → odłączona od bazy
  settings:{t1:30,t2:40}
});
let S=blank();
let view='dishes';
let sessionId=null, sessionName='bez nazwy';
let saveTimer=null;

/* ═══════════ STORAGE (window.storage, klucze bez spacji) ═══════════ */
/* Jeśli hostujące środowisko nie dostarcza window.storage (np. zwykła
   przeglądarka), używamy localStorage jako zamiennika o tym samym API,
   żeby zapisywanie sesji działało również poza dedykowanym runtime'em. */
if(!window.storage){
  window.storage={
    async get(k){const v=localStorage.getItem('vv:'+k);return v==null?null:{value:v}},
    async set(k,v){localStorage.setItem('vv:'+k,v)},
    async delete(k){localStorage.removeItem('vv:'+k)}
  };
}

const slug=s=>s.toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]+/g,'-').replace(/(^-|-$)/g,'')||'sesja';
async function stGet(k){try{const r=await window.storage.get(k);return r?JSON.parse(r.value):null}catch(e){return null}}
async function stSet(k,v){try{await window.storage.set(k,JSON.stringify(v))}catch(e){toast('Błąd zapisu')}}
async function stDel(k){try{await window.storage.delete(k)}catch(e){}}
async function loadIndex(){return (await stGet('sessions-index'))||[]}
async function saveIndex(ix){await stSet('sessions-index',ix)}

async function persist(){                          // autosave bieżącej sesji
  if(!sessionId)return;
  await stSet('session:'+sessionId,{name:sessionName,updated:Date.now(),state:S});
  const ix=await loadIndex();
  const e=ix.find(x=>x.id===sessionId);
  if(e){e.name=sessionName;e.updated=Date.now()}else ix.push({id:sessionId,name:sessionName,updated:Date.now()});
  await saveIndex(ix);
}
function touch(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,700)}

async function boot(){
  const last=await stGet('last-session');
  if(last){
    const d=await stGet('session:'+last);
    if(d){S=Object.assign(blank(),d.state);S.settings=Object.assign({t1:30,t2:40},d.state.settings||{});sessionId=last;sessionName=d.name}
  }
  if(!sessionId){sessionId='s'+Date.now();sessionName='bez nazwy';await stSet('last-session',sessionId);await persist()}
  render();
}

/* ═══════════ LICZENIE ═══════════ */
const uid=()=>Math.random().toString(36).slice(2,9);
const zl=n=>(isFinite(n)?n:0).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})+' zł';
const ing=id=>S.ingredients.find(i=>i.id===id);
function itemCost(it){
  if(it.type==='ref'){const g=ing(it.ingId);if(!g)return 0;
    return g.unit==='szt'?g.price*it.qty:g.price*it.qty/1000}
  return it.unit==='szt'?it.price*it.qty:it.price*it.qty/1000;
}
const dishCost=d=>d.items.reduce((s,it)=>s+itemCost(it),0);
function fcPct(d){const c=dishCost(d);return d.sale>0?c/d.sale*100:null}
function fcClass(p){if(p==null)return'';return p<=S.settings.t1?'ok':p<=S.settings.t2?'warn':'bad'}
const itemUnit=it=>it.type==='ref'?(ing(it.ingId)?UNITS[ing(it.ingId).unit]:'?'):UNITS[it.unit];
const itemName=it=>it.type==='ref'?(ing(it.ingId)?.name||'(usunięty składnik)'):it.name+' •ad hoc';

/* ═══════════ RENDER ═══════════ */
const $=s=>document.querySelector(s);
// escapuje encje HTML ORAZ pojedynczy cudzysłów — wartości z S trafiają
// zarówno do tekstu, jak i do atrybutów HTML (np. style="...") budowanych
// jako łańcuchy, więc obie formy cudzysłowu muszą być bezpieczne.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),1600)}
const TITLES={dishes:'Dania',ings:'Baza składników',fc:'Food cost',mep:'Mise en place',sess:'Sesje'};

function render(){
  $('#hTitle').textContent=TITLES[view];
  $('#hSess').textContent=sessionName;
  document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===view));
  const m=$('#main');
  if(view==='dishes')m.innerHTML=vDishes();
  if(view==='ings')m.innerHTML=vIngs();
  if(view==='fc')m.innerHTML=vFC();
  if(view==='mep')m.innerHTML=vMEP();
  if(view==='sess'){vSess().then(h=>{if(view==='sess')m.innerHTML=h})}
}
document.querySelectorAll('#nav button').forEach(b=>b.onclick=()=>{view=b.dataset.v;render()});

/* ── DANIA ── */
function vDishes(){
  const rows=S.dishes.map(d=>{
    const c=dishCost(d),p=fcPct(d);
    return `<button class="row" onclick="editDish('${d.id}')">
      <div class="dot" style="border-color:${esc(d.color)};color:${esc(d.color)}">${esc(d.name[0]||'?').toUpperCase()}</div>
      <div class="rmain"><div class="nm">${esc(d.name)}</div>
        <div class="sub">${d.items.length} skł.${d.tags?.length?' · '+esc(d.tags.join(' ')):''}</div></div>
      <div class="rnum"><div class="v1">${zl(c)}</div>
        <div class="v2">${p==null?'— FC':`<span class="pill ${fcClass(p)}" style="border:none;padding:0">${p.toFixed(1)}%</span>`}</div></div>
    </button>`}).join('');
  return `<div class="card"><h2>Dania <button class="cta" onclick="editDish(null)">+ Nowe</button></h2>
    ${rows||`<div class="empty"><span class="micro">Pusto</span><span class="dimtx">Dodaj pierwsze danie — składniki, gramatury, cena sprzedaży.</span></div>`}
  </div>`;
}
window.editDish=function(id){
  const d=id?S.dishes.find(x=>x.id===id):{id:uid(),name:'',sale:0,color:COLORS[0],tags:[],comment:'',items:[]};
  const isNew=!id;
  const draw=()=>{
    const c=dishCost(d),p=d.sale>0?c/d.sale*100:null;
    $('#sheetBox').innerHTML=`
    <h2 style="font-size:17px;font-weight:700;margin-bottom:14px">${isNew?'Nowe danie':'Edycja dania'}</h2>
    <div class="fld"><label>Nazwa</label><input id="dNm" value="${esc(d.name)}" placeholder="np. Tagliatelle al ragù"></div>
    <div class="grid2">
      <div class="fld"><label>Cena sprzedaży [zł]</label><input id="dSale" type="number" step="0.5" min="0" value="${d.sale||''}"></div>
      <div class="fld"><label>Tagi (po przecinku)</label><input id="dTags" value="${esc((d.tags||[]).join(', '))}" placeholder="#pizza, lunch"></div>
    </div>
    <div class="fld"><label>Kolor</label><div class="swatches">${COLORS.map(cc=>`<button style="background:${cc}" class="${cc===d.color?'on':''}" onclick="_dc('${cc}')"></button>`).join('')}</div></div>
    <div class="fld"><label>Komentarz</label><textarea id="dCm" rows="2" placeholder="Notatki: sezon, plating, alergeny…">${esc(d.comment||'')}</textarea></div>
    <div class="fld"><label>Składniki · koszt porcji <b style="color:var(--txt)">${zl(c)}</b>${p!=null?` · FC <span class="pill ${fcClass(p)}">${p.toFixed(1)}%</span>`:''}</label>
      ${d.items.map((it,i)=>`<div class="itemline">
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(itemName(it))}</span>
        <input type="number" step="1" min="0" value="${it.qty}" style="width:70px;text-align:right;padding:6px 8px" onchange="_dq(${i},this.value)">
        <span style="color:var(--micro);width:28px">${esc(itemUnit(it))}</span>
        <span style="width:70px;text-align:right">${zl(itemCost(it))}</span>
        <button class="del" onclick="_dx(${i})">×</button></div>`).join('')||'<div class="hint">Brak składników.</div>'}
    </div>
    <div class="fld"><label>Dodaj z bazy</label>
      <div class="grid3">
        <select id="aRef">${S.ingredients.map(g=>`<option value="${esc(g.id)}">${esc(g.name)} (${zl(g.price)}/${esc(g.unit)})</option>`).join('')||'<option value="">— baza pusta —</option>'}</select>
        <input id="aRefQ" type="number" min="0" placeholder="ilość">
        <button class="ghost" onclick="_aRef()">Dodaj</button>
      </div>
      <div class="hint" style="margin-top:5px">Ilość w g / ml / szt zależnie od jednostki składnika.</div></div>
    <div class="fld"><label>Dodaj ad hoc (poza bazą)</label>
      <div class="grid3" style="grid-template-columns:2fr 1fr 1fr;margin-bottom:8px">
        <input id="aNm" placeholder="nazwa">
        <select id="aUn"><option value="kg">zł/kg</option><option value="l">zł/l</option><option value="szt">zł/szt</option></select>
        <input id="aPr" type="number" step="0.1" min="0" placeholder="cena">
      </div>
      <div class="grid3" style="grid-template-columns:1fr 1fr 1fr">
        <input id="aQ" type="number" min="0" placeholder="ilość">
        <button class="ghost" onclick="_aAd()">Dodaj</button>
        <span class="hint" style="align-self:center">g/ml/szt</span>
      </div></div>
    <div style="display:flex;gap:10px;justify-content:space-between;margin-top:16px">
      ${isNew?'<span></span>':`<button class="ghost" style="border-color:var(--bad);color:var(--bad)" onclick="_dDel()">Usuń danie</button>`}
      <div style="display:flex;gap:10px"><button class="ghost" onclick="closeSheet()">Anuluj</button>
      <button class="cta" onclick="_dSave()">Zapisz danie</button></div>
    </div>`;
  };
  window._dc=cc=>{d.color=cc;grab();draw()};
  window._dq=(i,v)=>{grab();d.items[i].qty=parseFloat(v)||0;draw()};
  window._dx=i=>{grab();d.items.splice(i,1);draw()};
  window._aRef=()=>{grab();const id2=$('#aRef').value,q=parseFloat($('#aRefQ').value);
    if(!id2||!q){toast('Wybierz składnik i ilość');return}
    d.items.push({type:'ref',ingId:id2,qty:q});draw()};
  window._aAd=()=>{grab();const nm=$('#aNm').value.trim(),un=$('#aUn').value,pr=parseFloat($('#aPr').value),q=parseFloat($('#aQ').value);
    if(!nm||!isFinite(pr)||!q){toast('Uzupełnij nazwę, cenę, ilość');return}
    d.items.push({type:'adhoc',name:nm,unit:un,price:pr,qty:q});draw()};
  const grab=()=>{d.name=$('#dNm').value.trim();d.sale=parseFloat($('#dSale').value)||0;
    d.tags=$('#dTags').value.split(',').map(t=>t.trim()).filter(Boolean);d.comment=$('#dCm').value};
  window._dSave=()=>{grab();if(!d.name){toast('Podaj nazwę');return}
    if(isNew)S.dishes.push(d);closeSheet();touch();render()};
  window._dDel=()=>{if(!confirm('Usunąć danie „'+d.name+'”?'))return;
    S.dishes=S.dishes.filter(x=>x.id!==d.id);delete S.mep.portions[d.id];closeSheet();touch();render()};
  openSheet();draw();
};

/* ── BAZA SKŁADNIKÓW ── */
function vIngs(){
  const rows=S.ingredients.map(g=>{
    const used=S.dishes.filter(dd=>dd.items.some(it=>it.type==='ref'&&it.ingId===g.id)).length;
    return `<button class="row" onclick="editIng('${g.id}')">
      <div class="rmain"><div class="nm">${esc(g.name)}</div><div class="sub">w ${used} daniach</div></div>
      <div class="rnum"><div class="v1">${zl(g.price)}</div><div class="v2">za 1 ${esc(g.unit)}</div></div></button>`}).join('');
  return `<div class="card"><h2>Baza składników <button class="cta" onclick="editIng(null)">+ Nowy</button></h2>
    ${rows||`<div class="empty"><span class="micro">Pusto</span><span class="dimtx">Ceny wpisujesz raz — dania liczą się same z gramatur.</span></div>`}</div>`;
}
window.editIng=function(id){
  const g=id?S.ingredients.find(x=>x.id===id):{id:uid(),name:'',unit:'kg',price:0};
  const isNew=!id;
  $('#sheetBox').innerHTML=`
    <h2 style="font-size:17px;font-weight:700;margin-bottom:14px">${isNew?'Nowy składnik':'Edycja składnika'}</h2>
    <div class="fld"><label>Nazwa</label><input id="gNm" value="${esc(g.name)}" placeholder="np. Guanciale"></div>
    <div class="grid2">
      <div class="fld"><label>Jednostka zakupu</label><select id="gUn">
        <option value="kg" ${g.unit==='kg'?'selected':''}>kg (gramatura w g)</option>
        <option value="l" ${g.unit==='l'?'selected':''}>l (gramatura w ml)</option>
        <option value="szt" ${g.unit==='szt'?'selected':''}>szt</option></select></div>
      <div class="fld"><label>Cena [zł / jedn.]</label><input id="gPr" type="number" step="0.1" min="0" value="${g.price||''}"></div>
    </div>
    <div style="display:flex;gap:10px;justify-content:space-between;margin-top:14px">
      ${isNew?'<span></span>':`<button class="ghost" style="border-color:var(--bad);color:var(--bad)" onclick="_gDel()">Usuń</button>`}
      <div style="display:flex;gap:10px"><button class="ghost" onclick="closeSheet()">Anuluj</button>
      <button class="cta" onclick="_gSave()">Zapisz</button></div></div>`;
  window._gSave=()=>{g.name=$('#gNm').value.trim();g.unit=$('#gUn').value;g.price=parseFloat($('#gPr').value)||0;
    if(!g.name){toast('Podaj nazwę');return}
    if(isNew)S.ingredients.push(g);closeSheet();touch();render()};
  window._gDel=()=>{const used=S.dishes.filter(dd=>dd.items.some(it=>it.type==='ref'&&it.ingId===g.id)).length;
    if(!confirm('Usunąć składnik'+(used?` (używany w ${used} daniach — pozycje stracą cenę)`:'')+'?'))return;
    S.ingredients=S.ingredients.filter(x=>x.id!==g.id);closeSheet();touch();render()};
  openSheet();
};

/* ── FOOD COST ── */
function vFC(){
  const priced=S.dishes.filter(d=>d.sale>0);
  const avg=priced.length?priced.reduce((s,d)=>s+fcPct(d),0)/priced.length:null;
  const sorted=[...S.dishes].sort((a,b)=>(fcPct(b)??-1)-(fcPct(a)??-1));
  const rows=sorted.map(d=>{const c=dishCost(d),p=fcPct(d),cls=fcClass(p);
    return `<button class="row" onclick="editDish('${d.id}')">
      <div class="rmain"><div class="nm">${esc(d.name)}</div>
        <div class="sub">koszt ${zl(c)} · sprzedaż ${d.sale>0?zl(d.sale):'—'} · marża ${d.sale>0?zl(d.sale-c):'—'}</div>
        <div class="meter"><i class="${cls}" style="width:${p==null?0:Math.min(p,100)}%"></i></div></div>
      <div class="rnum">${p==null?'<span class="pill">brak ceny</span>':`<span class="pill ${cls}">${p.toFixed(1)}%</span>`}</div>
    </button>`}).join('');
  return `<div class="card">
    <h2>Food cost</h2>
    <div style="display:flex;gap:20px;align-items:baseline">
      <div><div class="hero">${avg==null?'—':avg.toFixed(1)+'%'}</div><div class="micro">średni FC (${priced.length} dań z ceną)</div></div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:14px" class="hint">
      Progi: <span class="pill ok">≤</span><input type="number" value="${S.settings.t1}" style="width:56px;padding:5px 8px" onchange="_t(1,this.value)">
      <span class="pill warn">≤</span><input type="number" value="${S.settings.t2}" style="width:56px;padding:5px 8px" onchange="_t(2,this.value)">
      <span class="pill bad">></span>
    </div>
  </div>
  <div class="card"><h2>Ranking (najgorsze na górze)</h2>
    ${rows||`<div class="empty"><span class="micro">Pusto</span><span class="dimtx">Dodaj dania z cenami sprzedaży, aby zobaczyć FC%.</span></div>`}</div>`;
}
window._t=(n,v)=>{S.settings['t'+n]=parseFloat(v)||(n===1?30:40);touch();render()};

/* ── MEP ── */
function vMEP(){
  const portionRows=S.dishes.map(d=>{
    const n=S.mep.portions[d.id]||0;
    return `<div class="mepline">
      <div class="dot" style="width:26px;height:26px;border-color:${esc(d.color)};color:${esc(d.color)};font-size:9px">${esc(d.name[0]||'?').toUpperCase()}</div>
      <div class="rmain"><div class="nm" style="font-size:13px">${esc(d.name)}</div></div>
      <input class="qin" type="number" min="0" value="${n||''}" placeholder="0" onchange="_mp('${d.id}',this.value)">
      <span class="hint">porcji</span></div>`}).join('');

  /* pozycje własne */
  const customRows=S.mep.custom.map(c=>{
    const match=!c.own && S.dishes.find(d=>d.name.trim().toLowerCase()===c.name.trim().toLowerCase());
    return `<div class="mepline">
      <div class="rmain"><div class="nm" style="font-size:13px">${esc(c.name)}</div>
        <div class="sub">${c.own?'pozycja własna (odłączona od bazy)':match?'⇢ połączona z bazą: '+esc(match.name):'brak dopasowania w bazie'}</div></div>
      <input class="qin" type="number" min="0" value="${c.qty||''}" onchange="_mcq('${c.id}',this.value)">
      <label style="display:flex;align-items:center;gap:5px" class="hint"><input type="checkbox" ${c.own?'checked':''} onchange="_mco('${c.id}',this.checked)">własna</label>
      <button class="del" style="color:var(--micro);font-size:16px" onclick="_mcx('${c.id}')">×</button></div>`}).join('');

  /* agregacja */
  const agg={},adhocList=[];
  const addPortions=(d,n)=>{if(!n)return;
    d.items.forEach(it=>{
      if(it.type==='ref'){const g=ing(it.ingId);if(!g)return;
        agg[g.id]=agg[g.id]||{name:g.name,unit:UNITS[g.unit],qty:0};agg[g.id].qty+=it.qty*n}
      else adhocList.push({key:'ah:'+d.id+':'+it.name,name:it.name,src:d.name,qty:it.qty*n,unit:UNITS[it.unit]})})};
  S.dishes.forEach(d=>addPortions(d,S.mep.portions[d.id]||0));
  S.mep.custom.forEach(c=>{if(c.own)return;
    const d=S.dishes.find(x=>x.name.trim().toLowerCase()===c.name.trim().toLowerCase());
    if(d)addPortions(d,c.qty||0)});
  const chk=k=>S.mep.checks[k];
  const aggRows=Object.entries(agg).sort((a,b)=>a[1].name.localeCompare(b[1].name,'pl')).map(([k,a])=>`
    <div class="mepline ${chk('ag:'+k)?'done':''}">
      <input type="checkbox" ${chk('ag:'+k)?'checked':''} onchange="_mck('ag:${k}',this.checked)">
      <div class="rmain"><div class="nm" style="font-size:13px">${esc(a.name)}</div></div>
      <div class="rnum"><div class="v1">${a.qty%1?a.qty.toFixed(1):a.qty} ${esc(a.unit)}</div></div></div>`).join('');
  const ahRows=adhocList.map(a=>`
    <div class="mepline ${chk(a.key)?'done':''}">
      <input type="checkbox" ${chk(a.key)?'checked':''} onchange="_mck('${a.key}',this.checked)">
      <div class="rmain"><div class="nm" style="font-size:13px">${esc(a.name)}</div><div class="sub">z: ${esc(a.src)}</div></div>
      <div class="rnum"><div class="v1">${a.qty%1?a.qty.toFixed(1):a.qty} ${esc(a.unit)}</div></div></div>`).join('');
  const ownRows=S.mep.custom.filter(c=>c.own).map(c=>`
    <div class="mepline ${chk('cu:'+c.id)?'done':''}">
      <input type="checkbox" ${chk('cu:'+c.id)?'checked':''} onchange="_mck('cu:${c.id}',this.checked)">
      <div class="rmain"><div class="nm" style="font-size:13px">${esc(c.name)}</div><div class="sub">pozycja własna</div></div>
      <div class="rnum"><div class="v1">${c.qty||'—'}</div></div></div>`).join('');

  return `
  <div class="card"><h2>Porcje na serwis <button class="ghost sm" onclick="_mepClear()">Wyzeruj</button></h2>
    ${portionRows||'<div class="hint">Brak dań w bazie.</div>'}</div>
  <div class="card"><h2>Pozycje spoza listy</h2>
    ${customRows||'<div class="hint">Dopisz pozycję — jeśli nazwa pokryje się z daniem z bazy i nie zaznaczysz „własna”, porcje wejdą do agregacji.</div>'}
    <div class="grid3" style="grid-template-columns:2fr 1fr 1fr;margin-top:10px">
      <input id="mcNm" placeholder="nazwa pozycji"><input id="mcQ" type="number" min="0" placeholder="ilość">
      <button class="ghost" onclick="_mcAdd()">Dodaj</button></div></div>
  <div class="card"><h2>Do przygotowania <button class="ghost sm" onclick="_mepUncheck()">Odhacz wszystko</button></h2>
    ${aggRows||'<div class="hint">Wpisz porcje — składniki policzą się z gramatur w bazie.</div>'}
    ${ahRows?`<div class="micro" style="margin:10px 0 2px">Ad hoc z receptur</div>${ahRows}`:''}
    ${ownRows?`<div class="micro" style="margin:10px 0 2px">Pozycje własne</div>${ownRows}`:''}</div>`;
}
window._mp=(id,v)=>{S.mep.portions[id]=parseFloat(v)||0;touch();render()};
window._mcAdd=()=>{const nm=$('#mcNm').value.trim(),q=parseFloat($('#mcQ').value)||0;
  if(!nm){toast('Podaj nazwę');return}
  S.mep.custom.push({id:uid(),name:nm,qty:q,own:false});touch();render()};
window._mcq=(id,v)=>{const c=S.mep.custom.find(x=>x.id===id);if(c)c.qty=parseFloat(v)||0;touch();render()};
window._mco=(id,v)=>{const c=S.mep.custom.find(x=>x.id===id);if(c)c.own=v;touch();render()};
window._mcx=id=>{S.mep.custom=S.mep.custom.filter(x=>x.id!==id);touch();render()};
window._mck=(k,v)=>{if(v)S.mep.checks[k]=1;else delete S.mep.checks[k];touch();render()};
window._mepClear=()=>{if(!confirm('Wyzerować porcje i pozycje MEP?'))return;S.mep={portions:{},custom:[],checks:{}};touch();render()};
window._mepUncheck=()=>{S.mep.checks={};touch();render()};

/* ── SESJE ── */
async function vSess(){
  const ix=(await loadIndex()).sort((a,b)=>b.updated-a.updated);
  const rows=ix.map(s=>`<div class="row" style="cursor:default">
    <div class="rmain"><div class="nm">${esc(s.name)}${s.id===sessionId?' <span class="pill ok">aktywna</span>':''}</div>
      <div class="sub">${new Date(s.updated).toLocaleString('pl-PL')}</div></div>
    <div style="display:flex;gap:6px">
      ${s.id===sessionId?'':`<button class="ghost sm" onclick="sessLoad('${s.id}')">Wczytaj</button>`}
      <button class="ghost sm" style="border-color:var(--bad);color:var(--bad)" onclick="sessDel('${s.id}')">Usuń</button></div></div>`).join('');
  return `<div class="card"><h2>Bieżąca sesja</h2>
    <div class="fld"><label>Nazwa</label><input id="sNm" value="${esc(sessionName)}" onchange="sessRename(this.value)"></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="cta" onclick="sessSave()">Zapisz teraz</button>
      <button class="ghost" onclick="sessNew()">Nowa sesja</button>
      <button class="ghost" onclick="sessDup()">Duplikuj</button></div>
    <div class="hint" style="margin-top:10px">Zmiany zapisują się automatycznie w tle. Dane: ${S.dishes.length} dań · ${S.ingredients.length} składników.</div></div>
  <div class="card"><h2>Zapisane sesje</h2>${rows||'<div class="hint">Brak innych sesji.</div>'}</div>
  <div class="card"><h2>Kopia zapasowa</h2>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="ghost" onclick="expJson()">Eksport JSON</button>
      <button class="ghost" onclick="document.getElementById('fileIn').click()">Import JSON</button></div>
    <div class="hint" style="margin-top:10px">Eksport = plik z całą sesją (baza, dania, MEP, progi). Import tworzy nową sesję z pliku.</div></div>`;
}
window.sessRename=v=>{sessionName=v.trim()||'bez nazwy';touch();$('#hSess').textContent=sessionName};
window.sessSave=async()=>{await persist();toast('Zapisano');render()};
window.sessNew=async()=>{await persist();S=blank();sessionId='s'+Date.now();sessionName='bez nazwy';
  await stSet('last-session',sessionId);await persist();toast('Nowa sesja');render()};
window.sessDup=async()=>{await persist();sessionId='s'+Date.now();sessionName=sessionName+' (kopia)';
  await stSet('last-session',sessionId);await persist();toast('Zduplikowano');render()};
window.sessLoad=async id=>{await persist();const d=await stGet('session:'+id);
  if(!d){toast('Nie można wczytać');return}
  S=Object.assign(blank(),d.state);S.settings=Object.assign({t1:30,t2:40},d.state.settings||{});
  sessionId=id;sessionName=d.name;await stSet('last-session',id);toast('Wczytano: '+d.name);render()};
window.sessDel=async id=>{if(!confirm('Usunąć sesję bezpowrotnie?'))return;
  await stDel('session:'+id);const ix=(await loadIndex()).filter(x=>x.id!==id);await saveIndex(ix);
  if(id===sessionId){S=blank();sessionId='s'+Date.now();sessionName='bez nazwy';await stSet('last-session',sessionId);await persist()}
  toast('Usunięto');render()};
window.expJson=()=>{const blob=new Blob([JSON.stringify({name:sessionName,exported:new Date().toISOString(),state:S},null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download='vv_'+slug(sessionName)+'_'+new Date().toISOString().slice(0,10)+'.json';a.click();URL.revokeObjectURL(a.href)};

/* Import JSON to jedyna droga, którą do stanu S mogą trafić dowolne,
   niezaufane dane (plik może pochodzić z innego urządzenia/osoby).
   sanitizeState nie ufa niczemu poza kształtem: generuje nowe id
   (uid() jest zawsze bezpiecznym alfanumerycznym ciągiem, używanym
   potem m.in. wewnątrz onclick="fn('${id}')"), przemapowuje wszystkie
   odwołania między encjami i odrzuca wartości spoza dozwolonych zbiorów
   (kolor, jednostka), zamiast wstawiać je surowo do HTML. */
function sanitizeState(raw){
  const out=blank();
  const idMapIng=new Map(), idMapDish=new Map(), idMapCustom=new Map();

  (Array.isArray(raw.ingredients)?raw.ingredients:[]).forEach(g=>{
    if(!g||typeof g.name!=='string')return;
    const nid=uid();idMapIng.set(g.id,nid);
    out.ingredients.push({
      id:nid,
      name:g.name.slice(0,200),
      unit:ALLOWED_UNITS.includes(g.unit)?g.unit:'kg',
      price:isFinite(g.price)?Number(g.price):0
    });
  });

  (Array.isArray(raw.dishes)?raw.dishes:[]).forEach(d=>{
    if(!d||typeof d.name!=='string')return;
    const nid=uid();idMapDish.set(d.id,nid);
    const items=(Array.isArray(d.items)?d.items:[]).map(it=>{
      if(!it)return null;
      if(it.type==='ref'){
        const newIng=idMapIng.get(it.ingId);
        if(!newIng)return null;
        return{type:'ref',ingId:newIng,qty:isFinite(it.qty)?Number(it.qty):0};
      }
      if(it.type==='adhoc'){
        return{type:'adhoc',name:String(it.name||'').slice(0,200),
          unit:ALLOWED_UNITS.includes(it.unit)?it.unit:'kg',
          price:isFinite(it.price)?Number(it.price):0,
          qty:isFinite(it.qty)?Number(it.qty):0};
      }
      return null;
    }).filter(Boolean);
    out.dishes.push({
      id:nid,
      name:d.name.slice(0,200),
      sale:isFinite(d.sale)?Number(d.sale):0,
      color:COLORS.includes(d.color)?d.color:COLORS[0],
      tags:Array.isArray(d.tags)?d.tags.filter(t=>typeof t==='string').map(t=>t.slice(0,40)).slice(0,20):[],
      comment:typeof d.comment==='string'?d.comment.slice(0,2000):'',
      items
    });
  });

  const portions={};
  if(raw.mep&&raw.mep.portions)Object.entries(raw.mep.portions).forEach(([k,v])=>{
    const nid=idMapDish.get(k);if(nid&&isFinite(v))portions[nid]=Number(v);
  });
  const custom=[];
  if(raw.mep&&Array.isArray(raw.mep.custom))raw.mep.custom.forEach(c=>{
    if(!c||typeof c.name!=='string')return;
    const nid=uid();idMapCustom.set(c.id,nid);
    custom.push({id:nid,name:c.name.slice(0,200),qty:isFinite(c.qty)?Number(c.qty):0,own:!!c.own});
  });
  const checks={};
  if(raw.mep&&raw.mep.checks)Object.entries(raw.mep.checks).forEach(([k,v])=>{
    if(!v)return;
    if(k.startsWith('ag:')){const nid=idMapIng.get(k.slice(3));if(nid)checks['ag:'+nid]=1}
    else if(k.startsWith('cu:')){const nid=idMapCustom.get(k.slice(3));if(nid)checks['cu:'+nid]=1}
    else if(k.startsWith('ah:')){
      const rest=k.slice(3),sep=rest.indexOf(':');
      if(sep>-1){const nid=idMapDish.get(rest.slice(0,sep));if(nid)checks['ah:'+nid+':'+rest.slice(sep+1)]=1}
    }
  });

  out.mep={portions,custom,checks};
  out.settings={
    t1:isFinite(raw.settings?.t1)?Number(raw.settings.t1):30,
    t2:isFinite(raw.settings?.t2)?Number(raw.settings.t2):40
  };
  return out;
}

$('#fileIn').onchange=e=>{const f=e.target.files[0];if(!f)return;
  const r=new FileReader();
  r.onload=async()=>{try{const d=JSON.parse(r.result);
      if(!d.state||!Array.isArray(d.state.dishes))throw 0;
      await persist();S=sanitizeState(d.state);
      sessionId='s'+Date.now();sessionName=(typeof d.name==='string'?d.name.slice(0,200):'import')+' (import)';
      await stSet('last-session',sessionId);await persist();toast('Zaimportowano');render();
    }catch(err){toast('Nieprawidłowy plik')}};
  r.readAsText(f);e.target.value=''};

/* ── sheet ── */
function openSheet(){$('#sheet').classList.add('open')}
window.closeSheet=()=>{$('#sheet').classList.remove('open');$('#sheetBox').innerHTML=''};
$('#sheet').addEventListener('click',e=>{if(e.target.id==='sheet')closeSheet()});

boot();
