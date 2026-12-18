const $ = id => document.getElementById(id);
const modal = $('modal');
const content = $('modalContent');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
const num = n => Math.round((Number(n) || 0) * 100) / 100;
const km = n => num(n).toLocaleString('ko-KR', {maximumFractionDigits:2});
const durationLabel = seconds => {
  const s=Math.round(Number(seconds)||0), h=Math.floor(s/3600), m=Math.floor((s%3600)/60), r=s%60;
  return h?`${h}:${String(m).padStart(2,'0')}:${String(r).padStart(2,'0')}`:`${m}:${String(r).padStart(2,'0')}`;
};
const paceLabel = (distance,seconds) => {
  const pace=Number(seconds)/Number(distance);
  if(!Number.isFinite(pace)||pace<=0)return '';
  const rounded=Math.round(pace);
  return `${Math.floor(rounded/60)}′${String(rounded%60).padStart(2,'0')}″ /km`;
};
const runUses=['저심박 조깅','회복주','일상 러닝','장거리','트레일','대회'];
const conditions={active:'사용 중',check:'점검 필요',retired:'사용 종료'};
const initial = () => ({version:1, categories:[{id:'daily',name:'일상화'},{id:'run',name:'러닝화'}], shoes:[]});
let state = initial(), selected = 'all', searchQuery = '', sortMode = 'recent', summaryMonth = today().slice(0,7), db, toastTimer;
let visionAuto=false;

function openDb(){
  return new Promise((resolve,reject) => {
    const req = indexedDB.open('shoe-rack',1);
    req.onupgradeneeded = () => req.result.createObjectStore('data');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function readState(){
  return new Promise((resolve,reject) => {
    const req = db.transaction('data').objectStore('data').get('state');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function save(next){
  await new Promise((resolve,reject) => {
    const tx = db.transaction('data','readwrite');
    tx.objectStore('data').put(next,'state');
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  state = next;
  render();
}
function copy(){ return structuredClone(state); }
function toast(message){
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'),3000);
}
async function commit(next, message){
  try { await save(next); modal.close(); toast(message); return true; }
  catch { toast('저장하지 못했어요. 기기 저장 공간을 확인해 주세요.'); return false; }
}
function total(shoe){ return num((Number(shoe.baseKm)||0) + (shoe.entries||[]).reduce((a,e)=>a+(Number(e.distance)||0),0)); }
function category(id){ return state.categories.find(c=>c.id===id)?.name ?? '기타'; }
function title(shoe){ return shoe.nickname || shoe.model || shoe.brand || '이름 없는 신발'; }
function photoOk(value){ return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/i.test(value); }
const MAX_SHOE_PHOTOS=6;
const photoAngles=['옆면','윗면','뒤꿈치','밑창','라벨','기타'];
function shoePhotos(shoe){
  const list=Array.isArray(shoe?.photos)?shoe.photos:[];
  return [...new Set([...list,shoe?.photo].filter(photoOk))].slice(0,MAX_SHOE_PHOTOS);
}
function photo(shoe, cls=''){
  return `<div class="card-photo ${cls}">${photoOk(shoe.photo) ? `<img src="${esc(shoe.photo)}" alt="${esc(title(shoe))}">` : '<img class="placeholder" src="./icon.svg" alt="">'}</div>`;
}
function progress(shoe){
  const distance=total(shoe), target=Number(shoe.targetKm)||0;
  const pct=target>0 ? Math.min(100,distance/target*100) : 0;
  return `<div class="muted"><b>${km(distance)} km</b>${target ? ` / ${km(target)} km` : ''}</div>
    ${target ? `<div class="progress"><i style="width:${pct}%"></i></div>` : ''}`;
}
function render(){
  $('shoeCount').textContent=state.shoes.length;
  $('runDistance').textContent=km(state.shoes.filter(s=>s.category==='run').reduce((a,s)=>a+total(s),0))+' km';
  $('filters').innerHTML=[{id:'all',name:'전체'},...state.categories].map(c=>
    `<button type="button" class="chip ${selected===c.id?'active':''}" data-filter="${esc(c.id)}" aria-pressed="${selected===c.id}">${esc(c.name)}</button>`
  ).join('')+'<button type="button" class="chip" id="addCategory">＋ 분류</button>';
  $('filters').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{selected=b.dataset.filter;render();});
  $('addCategory').onclick=()=>categoryForm();
  const query=searchQuery.trim().toLocaleLowerCase('ko-KR');
  const shoes=state.shoes.filter(s=>(selected==='all'||s.category===selected)&&
    (!query||[s.brand,s.model,s.nickname,s.color,s.notes,s.seller,category(s.category)].some(v=>String(v||'').toLocaleLowerCase('ko-KR').includes(query))));
  if(sortMode==='name')shoes.sort((a,b)=>title(a).localeCompare(title(b),'ko-KR'));
  if(sortMode==='distance')shoes.sort((a,b)=>(b.category==='run'?total(b):0)-(a.category==='run'?total(a):0));
  if(sortMode==='purchase')shoes.sort((a,b)=>String(b.purchaseDate||'').localeCompare(String(a.purchaseDate||'')));
  $('shoeGrid').innerHTML=shoes.length ? shoes.map(s=>
    `<button class="shoe-card" type="button" data-shoe="${esc(s.id)}">${photo(s)}
      <div class="card-body"><span class="tag">${esc(category(s.category))}</span>
      ${s.category==='run'&&s.condition&&s.condition!=='active'?`<span class="tag">${esc(conditions[s.condition]||'상태 확인')}</span>`:''}
      <h3>${esc(title(s))}</h3><div class="muted">${esc([s.brand,s.nickname?s.model:''].filter(Boolean).join(' · '))}</div>
      ${s.category==='run'?progress(s):''}</div></button>`
  ).join('') : query?`<div class="empty"><h3>검색 결과가 없어요</h3><p>다른 검색어 또는 분류로 찾아보세요.</p>
    <button class="secondary" id="clearSearch" type="button">검색 초기화</button></div>` : `<div class="empty"><img class="empty-icon" src="./icon.svg" alt="">
    <h3>${selected==='all'?'아직 등록한 신발이 없어요':'이 분류에 등록한 신발이 없어요'}</h3>
    <p>사진이나 모델명으로 첫 신발을 등록해 보세요.</p>
    <button class="primary" id="emptyAdd" type="button">＋ 첫 신발 등록</button></div>`;
  $('shoeGrid').querySelectorAll('[data-shoe]').forEach(b=>b.onclick=()=>detail(b.dataset.shoe));
  if($('emptyAdd')) $('emptyAdd').onclick=()=>shoeForm();
  if($('clearSearch'))$('clearSearch').onclick=()=>{searchQuery='';selected='all';$('shoeSearch').value='';render();};
  renderSummary();
  renderSuggestions();
}
function lastRunDate(shoe){
  return (shoe.entries||[]).map(e=>String(e.date||'')).filter(Boolean).sort().at(-1)||'';
}
function renderSuggestions(){
  const runners=state.shoes.filter(s=>s.category==='run');
  $('shoeSuggestion').hidden=!runners.length;
  const purpose=$('runPurpose').value;
  const candidates=runners.filter(s=>s.condition!=='retired').map(shoe=>({
    shoe,match:(shoe.uses||[]).includes(purpose),last:lastRunDate(shoe)
  })).sort((a,b)=>Number(a.shoe.condition==='check')-Number(b.shoe.condition==='check') ||
    Number(b.match)-Number(a.match) || a.last.localeCompare(b.last));
  $('suggestionContent').innerHTML=candidates.length?`<p class="hint">등록한 용도와 신발 상태, 최근 착용일을 기준으로 보여줘요.</p>
    ${candidates.slice(0,3).map(({shoe,match,last})=>`<button type="button" class="suggestion-row" data-suggest-shoe="${esc(shoe.id)}">
      <div><b>${esc(title(shoe))}</b><span>${match?'선택한 용도로 등록됨':'용도 태그 확인 필요'} · ${last?'최근 '+esc(last):'착용 기록 없음'}
      ${shoe.condition==='check'?' · 점검 필요':''}</span></div><span>›</span></button>`).join('')}`
    :'<p class="muted">사용 중인 러닝화가 없어요. 신발 상태를 확인해 주세요.</p>';
  $('suggestionContent').querySelectorAll('[data-suggest-shoe]').forEach(b=>b.onclick=()=>detail(b.dataset.suggestShoe));
}
function renderSummary(){
  const runners=state.shoes.filter(s=>s.category==='run');
  $('runSummary').hidden=!runners.length;
  const rows=runners.map(shoe=>{
    const entries=(shoe.entries||[]).filter(e=>String(e.date||'').startsWith(summaryMonth));
    return {shoe,entries,distance:num(entries.reduce((a,e)=>a+(Number(e.distance)||0),0))};
  }).filter(row=>row.distance>0).sort((a,b)=>b.distance-a.distance);
  const distance=num(rows.reduce((a,r)=>a+r.distance,0));
  const entries=rows.flatMap(r=>r.entries);
  const timed=entries.filter(e=>Number(e.distance)>0&&Number(e.durationSec)>0);
  const timedDistance=timed.reduce((a,e)=>a+Number(e.distance),0);
  const seconds=timed.reduce((a,e)=>a+Number(e.durationSec),0);
  $('summaryContent').innerHTML=rows.length?`<div class="summary-stats">
      <div class="summary-stat"><span>월 누적 거리</span><b>${km(distance)} km</b></div>
      <div class="summary-stat"><span>거리 기록</span><b>${entries.length}건</b></div>
      <div class="summary-stat"><span>평균 페이스</span><b>${timedDistance?paceLabel(timedDistance,seconds):'—'}</b></div>
    </div><p class="hint">평균 페이스는 시간과 거리가 있는 기록만 사용해요.</p>
    <h3 class="subhead">신발별 거리</h3>${rows.map(({shoe,distance:d})=>
      `<button type="button" class="summary-shoe" data-summary-shoe="${esc(shoe.id)}">
        <div class="entry-top"><b>${esc(title(shoe))}</b><span>${km(d)} km</span></div>
        <div class="progress"><i style="width:${d/distance*100}%"></i></div></button>`).join('')}`
    :'<p class="muted">선택한 달에 거리 기록이 없어요.</p>';
  $('summaryContent').querySelectorAll('[data-summary-shoe]').forEach(b=>b.onclick=()=>detail(b.dataset.summaryShoe));
}
function show(heading,body){
  content.innerHTML=`<div class="modal-head"><h2>${esc(heading)}</h2><button type="button" class="close" aria-label="닫기">×</button></div><div class="modal-body">${body}</div>`;
  content.querySelector('.close').onclick=()=>modal.close();
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
}
function field(label,name,value='',opts=''){
  return `<label class="field ${opts.includes('full')?'full':''}">${esc(label)}<input name="${name}" value="${esc(value)}" ${opts.replace('full','')}></label>`;
}
function options(items, value){
  return items.map(([id,label])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`).join('');
}
function categoryForm(){
  show('분류 만들기',`<form id="categoryForm"><div class="fields">${field('분류 이름','name','','required maxlength="24" full')}</div>
    <div class="actions"><button class="primary">저장</button></div></form>
    ${state.categories.filter(c=>!['daily','run'].includes(c.id)).map(c=>`<div class="entry entry-top"><span>${esc(c.name)}</span><button class="text-btn" data-remove-cat="${esc(c.id)}">삭제</button></div>`).join('')}`);
  $('categoryForm').onsubmit=async e=>{
    e.preventDefault(); const name=new FormData(e.target).get('name').trim();
    if(!name || state.categories.some(c=>c.name===name)){toast('다른 분류 이름을 입력해 주세요.');return;}
    const next=copy(), id=uid(); next.categories.push({id,name});
    if(await commit(next,'분류를 저장했어요.')){selected=id;render();}
  };
  content.querySelectorAll('[data-remove-cat]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.removeCat;
    if(state.shoes.some(s=>s.category===id)){toast('신발을 다른 분류로 옮긴 뒤 삭제해 주세요.');return;}
    const next=copy(); next.categories=next.categories.filter(c=>c.id!==id);
    if(await commit(next,'분류를 삭제했어요.')){selected='all';render();}
  });
}
function shoeForm(id){
  const old=state.shoes.find(s=>s.id===id);
  let photos=shoePhotos(old), angles=photos.map(p=>photoAngles.includes(old?.photoAngles?.[old?.photos?.indexOf(p)])?old.photoAngles[old.photos.indexOf(p)]:''),
    active=0,pending=Promise.resolve(),visionWorker,visionTimer,cachedVisionKey='',cachedVisionResult;
  const excluded=new Set();
  const s=old||{category:selected==='all'?'daily':selected};
  show(old?'신발 수정':'신발 등록',`<form id="shoeForm">
    <div class="fields">
      <label class="field full">사진 추가 · 갤러리<input id="shoePhoto" type="file" accept="image/*" multiple><span class="hint">여러 장을 선택하거나 나눠 추가해 주세요. 최대 6장까지 저장해요.</span></label>
      <label class="field full">카메라로 촬영<input id="shoeCamera" type="file" accept="image/*" capture="environment"></label>
      <span class="hint field full" id="photoStatus" role="status"></span>
      <div class="field full" id="previewWrap" ${photos.length?'':'hidden'}>
        <div class="photo-strip" id="photoStrip"></div>
        <img id="preview" class="photo-preview" alt="선택한 사진 미리보기">
        <label class="field">사진 각도<select id="photoAngle"></select></label>
        <div class="row"><button class="text-btn" id="makePrimary" type="button">대표 사진으로 지정</button><button class="text-btn" id="clearPhoto" type="button">선택한 사진 삭제</button></div>
        <label class="check-chip"><input id="usePhoto" type="checkbox"> 이 사진을 브랜드 분석에 사용</label>
        <div class="row"><button class="text-btn" id="scanPhoto" type="button">선택한 사진의 라벨 읽기</button></div><span class="hint" id="scanStatus" role="status">신발 안쪽 라벨이나 박스의 영문 모델명을 가까이 찍어 주세요.</span><pre id="scanText" class="notice" hidden></pre>
        <button class="secondary" id="applyScan" type="button" hidden>라벨 후보 적용</button>
        <button class="secondary" id="visionPhoto" type="button">사진으로 브랜드 후보 찾기 · 실험</button>
        <span class="hint">로고가 크게 보이는 옆면과 뒤꿈치 사진을 선택해 주세요. 근거가 약하거나 사진끼리 의견이 다르면 후보를 보류해요. 사진은 기기에서 분석해요.</span>
        <label class="check-chip"><input id="visionAuto" type="checkbox" ${visionAuto?'checked':''}> 다음 사진부터 자동 분석</label>
        <span class="hint" id="visionStatus" role="status"></span><div class="row" id="visionCandidates"></div>
        <details id="visionBreakdown" hidden><summary class="hint">사진별 분석 결과</summary><div id="visionPerPhoto"></div></details>
        <details id="visionDetails" hidden><summary class="hint">분석 오류 자세히</summary><p class="hint" id="visionError"></p></details>
        <details class="lens-panel"><summary>Google 렌즈로 검색하고 결과 대조</summary>
          <p class="hint">선택한 사진을 공유해 Google 렌즈에서 검색해 보세요. 공유 목록에 렌즈가 없으면 Google 포토에서 사진을 열고 렌즈를 선택할 수 있어요.</p>
          <button class="secondary" id="shareLensPhoto" type="button">선택한 사진 공유</button>
          <a id="openLens" href="https://lens.google/" target="_blank" rel="noopener noreferrer">Google 렌즈 열기</a>
          <label class="field">렌즈 검색 결과 이름이나 링크<textarea name="lensEvidence" id="lensEvidence" maxlength="3000" placeholder="렌즈에서 찾은 상품명 또는 링크를 붙여 주세요.">${esc(s.lensEvidence)}</textarea></label>
          <label class="field">신발 라벨 글자 (선택)<textarea name="labelEvidence" id="labelEvidence" maxlength="2000" placeholder="브랜드, 모델명, 제품 코드를 입력해 주세요.">${esc(s.labelEvidence)}</textarea></label>
          <button class="secondary" id="copyLabelEvidence" type="button">읽은 라벨 글자 가져오기</button>
          <button class="secondary" id="compareLens" type="button">검색 결과 대조</button>
          <div id="lensComparison" class="notice" role="status" hidden></div>
        </details>
      </div>
      <label class="field">분류<select name="category" id="shoeCategory">${options(state.categories.map(c=>[c.id,c.name]),s.category)}</select></label>
      ${field('애칭','nickname',s.nickname,'maxlength="60"')}
      ${field('브랜드','brand',s.brand,'maxlength="80"')}
      ${field('모델명 *','model',s.model,'required maxlength="100"')}
      ${field('색상','color',s.color,'maxlength="80" full')}
    </div>
    <h3 class="subhead">구입 정보</h3><div class="fields">
      ${field('구입일','purchaseDate',s.purchaseDate,'type="date"')}
      ${field('가격 (원)','price',s.price,'type="number" min="0" step="1"')}
      ${field('구입처','seller',s.seller,'maxlength="100"')}
      <label class="field">구입 방법<select name="method">${options([['','선택 안 함'],['정가','정가'],['할인','할인'],['중고','중고'],['선물','선물'],['기타','기타']],s.method||'')}</select></label>
    </div>
    <div id="runFields" ${s.category==='run'?'':'hidden'}><h3 class="subhead">러닝 거리</h3><div class="fields">
      ${field('기존 누적 거리 (km)','baseKm',s.baseKm??0,'type="number" min="0" step="0.01"')}
      ${field('목표 거리 (km)','targetKm',s.targetKm,'type="number" min="0" step="0.01"')}
      <span class="hint field full">기존 누적 거리에 새 활동 기록을 더해 현재 거리를 계산해요.</span>
      <label class="field full">신발 상태<select name="condition">${options(Object.entries(conditions),s.condition||'active')}</select></label>
      <div class="field full">주로 신는 용도<div class="check-list">
        ${runUses.map(use=>`<label class="check-chip"><input type="checkbox" name="uses" value="${esc(use)}" ${(s.uses||[]).includes(use)?'checked':''}> ${esc(use)}</label>`).join('')}
      </div><span class="hint">여러 용도를 선택할 수 있어요.</span></div>
    </div></div>
    <h3 class="subhead">특징 메모</h3><label class="field"><textarea name="notes" maxlength="3000" placeholder="쿠션감, 착용감, 관리할 점 등">${esc(s.notes)}</textarea></label>
    <div class="actions"><button class="primary" type="submit">저장</button><button class="secondary" id="cancelForm" type="button">취소</button></div>
  </form>`);
  const form=$('shoeForm');
  const stopVision=()=>{
    if(visionWorker){visionWorker.terminate();visionWorker=null;}
    clearTimeout(visionTimer);
    modal.removeEventListener('close',stopVision);
    form.querySelector('#visionPhoto').disabled=false;
  };
  const resetVision=()=>{
    stopVision();
    form.querySelector('#visionStatus').textContent='';
    form.querySelector('#visionCandidates').replaceChildren();
    form.querySelector('#visionDetails').hidden=true;
    form.querySelector('#visionBreakdown').hidden=true;
    form.querySelector('#visionPerPhoto').replaceChildren();
  };
  const refreshPhotos=()=>{
    const wrap=$('previewWrap'), strip=$('photoStrip');
    wrap.hidden=!photos.length;
    strip.replaceChildren();
    if(!photos.length)return;
    active=Math.max(0,Math.min(active,photos.length-1));
    $('preview').src=photos[active];
    $('photoAngle').innerHTML=options([['','각도 선택'],...photoAngles.map(a=>[a,a])],angles[active]||'');
    $('makePrimary').disabled=active===0;
    $('usePhoto').checked=!excluded.has(photos[active]);
    $('scanText').hidden=true;
    $('applyScan').hidden=true;
    $('scanText').textContent='';
    $('scanStatus').textContent='선택한 사진의 라벨을 읽을 수 있어요.';
    scans.delete(form);
    $('scanPhoto').disabled=false;
    photos.forEach((src,i)=>{
      const pick=document.createElement('button');
      pick.type='button';pick.className='photo-thumb'+(i===active?' selected':'');
      pick.setAttribute('aria-pressed',String(i===active));
      const img=document.createElement('img');img.src=src;img.alt='사진 '+(i+1);
      const label=document.createElement('span');label.textContent=(i===0?'대표 · ':'')+(angles[i]||'사진 '+(i+1));
      pick.append(img,label);
      pick.onclick=()=>{active=i;refreshPhotos();};
      strip.append(pick);
    });
  };
  $('photoAngle').onchange=e=>{angles[active]=e.target.value;refreshPhotos();};
  $('usePhoto').onchange=e=>{
    if(e.target.checked)excluded.delete(photos[active]);else excluded.add(photos[active]);
    resetVision();
  };
  $('makePrimary').onclick=()=>{
    if(!active)return;
    photos.unshift(photos.splice(active,1)[0]);
    angles.unshift(angles.splice(active,1)[0]);
    active=0;resetVision();refreshPhotos();
    $('photoStatus').textContent='대표 사진을 변경했어요.';
  };
  $('visionAuto').onchange=e=>{visionAuto=e.target.checked;};
  $('openLens').onclick=openExternalLink;
  $('shareLensPhoto').onclick=async()=>{
    const src=photos[active];
    if(!src)return;
    try{
      if(window.ShoeRackNative?.sharePhoto){await window.ShoeRackNative.sharePhoto(src);return;}
      const blob=await (await fetch(src)).blob();
      const file=new File([blob],'shoerack-photo.jpg',{type:'image/jpeg'});
      if(navigator.canShare?.({files:[file]})){
        await navigator.share({files:[file],title:'신발 사진'});return;
      }
      const link=document.createElement('a');
      link.href=src;link.download='shoerack-photo.jpg';link.click();
      toast('사진을 저장했어요. Google 렌즈에서 열어 주세요.');
    }catch{toast('사진 공유를 취소했거나 공유할 수 없어요.');}
  };
  $('copyLabelEvidence').onclick=()=>{
    const output=$('scanText');
    if(output.hidden || !output.textContent || output.textContent==='읽힌 글자가 없어요.'){
      toast('먼저 선택한 사진의 라벨을 읽거나 직접 입력해 주세요.');return;
    }
    $('labelEvidence').value=output.textContent;
  };
  $('compareLens').onclick=()=>{
    const box=$('lensComparison');
    box.hidden=false;box.replaceChildren();
    const result=compareLensEvidence($('lensEvidence').value,$('labelEvidence').value,
      form.elements.brand.value,form.elements.model.value);
    for(const line of result.lines){
      const p=document.createElement('p');p.textContent=line;box.append(p);
    }
    if(result.brand){
      const pick=document.createElement('button');pick.type='button';pick.className='secondary';
      pick.textContent=result.brand+' 브랜드 적용';
      pick.onclick=()=>{form.elements.brand.value=result.brand;toast('브랜드를 적용했어요.');};
      box.append(pick);
    }
    if(result.query){
      const link=document.createElement('a');
      link.href='https://www.google.com/search?q='+encodeURIComponent(result.query);
      link.target='_blank';link.rel='noopener noreferrer';link.textContent='제품 정보 검색해서 확인';
      link.onclick=openExternalLink;
      box.append(link);
    }
  };
  const startVision=()=>{
    const selectedPhotos=photos.map((src,i)=>({src,index:i})).filter(p=>!excluded.has(p.src))
      .sort((a,b)=>a.src<b.src?-1:a.src>b.src?1:0);
    if(!selectedPhotos.length){$('photoStatus').textContent='브랜드 분석에 사용할 사진을 하나 이상 선택해 주세요.';return;}
    resetVision();
    const button=$('visionPhoto'),status=$('visionStatus'),list=$('visionCandidates');
    button.disabled=true;
    status.textContent='AI 모델을 준비하고 있어요. 연결과 기기 성능에 따라 오래 걸릴 수 있어요.';
    const key=JSON.stringify(selectedPhotos.map(p=>p.src));
    const handleVision=({data})=>{
        if(data.type==='status'){status.textContent=data.message;return;}
        stopVision();
        if(data.type==='error'){
          status.textContent='브랜드 분석에 실패했어요. 아래 오류 단계에서 원인을 확인할 수 있어요.';
          form.querySelector('#visionDetails').hidden=false;
          form.querySelector('#visionError').textContent=data.stage+' · '+data.message;
          return;
        }
        if(data.type==='result'){
          cachedVisionKey=key;cachedVisionResult=data;
          const choices=data.candidates||[];
          status.textContent=data.uncertain?'브랜드를 판단할 근거가 부족해요. 로고가 선명한 옆면이나 라벨 사진을 추가해 주세요.':'사진과 가장 비슷한 브랜드예요. 실제 로고와 비교해 선택해 주세요.';
          const addBrandChoice=(target,brand)=>{
            const pick=document.createElement('button');
            pick.type='button';pick.className='secondary';pick.textContent=brand;
            pick.onclick=()=>{form.elements.brand.value=brand;status.textContent=brand+' 브랜드를 선택했어요.';list.replaceChildren();};
            target.append(pick);
          };
          for(const brand of choices)addBrandChoice(list,brand);
          if(Array.isArray(data.perPhoto)){
            const breakdown=form.querySelector('#visionPerPhoto');
            for(const item of data.perPhoto){
              const index=selectedPhotos[item.index]?.index;
              if(index==null)continue;
              const line=document.createElement('p');
              line.className='hint';
              line.textContent='사진 '+(index+1)+(angles[index]?' · '+angles[index]:'')+' → '+(item.brand||'판단 보류');
              breakdown.append(line);
            }
            form.querySelector('#visionBreakdown').hidden=false;
            if(data.disagreement)status.textContent='사진별 브랜드 후보가 달라요. 로고가 선명한 사진과 라벨을 확인해 주세요.';
          }
        }
    };
    if(key===cachedVisionKey && cachedVisionResult){
      handleVision({data:cachedVisionResult});
      return;
    }
    try{
      visionWorker=new Worker(new URL('./vision-worker.js',location.href),{type:'module'});
      modal.addEventListener('close',stopVision,{once:true});
      visionTimer=setTimeout(()=>{stopVision();status.textContent='시간이 오래 걸려 중단했어요. 연결을 확인하고 다시 시도해 주세요.';},600000+120000*(selectedPhotos.length-1));
      visionWorker.onmessage=handleVision;
      visionWorker.onerror=()=>{stopVision();status.textContent='이 기기에서 브랜드 분석을 시작하지 못했어요. WebView와 인터넷 연결을 확인해 주세요.';};
      visionWorker.postMessage({images:selectedPhotos.map(p=>p.src),brands,localRuntime:!!window.ShoeRackNative});
    }catch{
      stopVision();status.textContent='이 기기에서 브랜드 분석을 시작하지 못했어요.';
    }
  };
  $('visionPhoto').onclick=startVision;
  $('cancelForm').onclick=()=>old?detail(id):modal.close();
  $('shoeCategory').onchange=()=>{$('runFields').hidden=$('shoeCategory').value!=='run';};
  for(const input of [$('shoePhoto'),$('shoeCamera')]) input.onchange=()=>{
    const files=Array.from(input.files||[]);
    input.value='';
    if(!files.length)return;
    $('photoStatus').textContent='사진을 불러오고 있어요.';
    pending=pending.then(async()=>{
      let added=0,failed=0;
      for(const file of files){
        if(photos.length>=MAX_SHOE_PHOTOS || !form.isConnected)break;
        try{
          const data=await resizePhoto(file);
          if(!form.isConnected)break;
          if(photos.includes(data))continue;
          photos.push(data);angles.push('');added++;
        }catch{failed++;}
      }
      if(!form.isConnected)return;
      resetVision();
      if(added)active=photos.length-added;
      refreshPhotos();
      $('photoStatus').textContent='사진 '+photos.length+'장 · '+added+'장 추가'+(failed?' · 읽기 실패 '+failed+'장':'')+
        (photos.length>=MAX_SHOE_PHOTOS?' · 최대 6장':'');
      if(added){
        const data=photos[active],color=await colorHint(data);
        if(!form.isConnected || !photos.includes(data))return;
        if(!form.elements.color.value) form.elements.color.value=color;
        scanLabel(data,form);
        if(visionAuto)startVision();
      }
    }).catch(()=>{
      if(!form.isConnected)return;
      $('photoStatus').textContent='사진을 읽지 못했어요. JPG 또는 PNG 사진으로 다시 시도해 주세요.';
    });
  };
  $('clearPhoto').onclick=()=>{
    if(!photos.length)return;
    resetVision();excluded.delete(photos[active]);photos.splice(active,1);angles.splice(active,1);
    active=Math.min(active,Math.max(0,photos.length-1));refreshPhotos();
    $('photoStatus').textContent='사진을 삭제했어요.';
  };
  $('scanPhoto').onclick=()=>scanLabel(photos[active],form);
  refreshPhotos();
  form.onsubmit=async e=>{
    e.preventDefault(); await pending;
    const formData=new FormData(form),f=Object.fromEntries(formData);
    const next=copy();
    const record={...s,...f,id:old?.id||uid(),photo:photos[0]||'',photos:[...photos],photoAngles:[...angles],model:f.model.trim(),brand:f.brand.trim(),
      nickname:f.nickname.trim(),price:f.price===''?'':Number(f.price),baseKm:num(f.baseKm),targetKm:num(f.targetKm),
      uses:formData.getAll('uses'),condition:f.condition||'active',entries:old?.entries||[],logs:old?.logs||[]};
    if(!record.model){toast('모델명을 입력해 주세요.');return;}
    if(old) next.shoes=next.shoes.map(x=>x.id===id?record:x); else next.shoes.unshift(record);
    await commit(next,old?'신발 정보를 수정했어요.':'신발을 등록했어요.');
  };
}
function resizePhoto(file){
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file), img=new Image();
    img.onload=()=>{
      try{
        const scale=Math.min(1,1200/Math.max(img.width,img.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL('image/jpeg',.82));
      }catch(err){reject(err);}finally{URL.revokeObjectURL(url);}
    };
    img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('image'));};
    img.src=url;
  });
}
const brands = ['Nike','adidas','Brooks','ASICS','New Balance','HOKA','Saucony','PUMA','On','Li Ning','Mizuno','Salomon','Reebok','Under Armour','Converse','Vans'];
const models = [
  ['Brooks','Hyperion Max'],['Brooks','Glycerin'],['adidas','Boston 12'],['adidas','Prime X Strung 2'],
  ['adidas','Adizero'],['Nike','Pegasus'],['Nike','Vaporfly'],['Nike','Alphafly'],
  ['ASICS','Novablast'],['ASICS','Gel Nimbus'],['HOKA','Clifton'],['HOKA','Mach'],
  ['New Balance','Fresh Foam'],['Li Ning','Red Hare 9 Ultra'],['Saucony','Endorphin Speed']
];
const brandAliases={
  Nike:['나이키'],adidas:['아디다스'],Brooks:['브룩스'],ASICS:['아식스'],
  'New Balance':['뉴발란스','뉴발'],HOKA:['호카'],Saucony:['써코니','사코니'],
  PUMA:['푸마'],On:['온러닝','온 러닝'], 'Li Ning':['리닝'],Mizuno:['미즈노'],
  Salomon:['살로몬'],Reebok:['리복'],'Under Armour':['언더아머'],
  Converse:['컨버스'],Vans:['반스']
};
function openExternalLink(event){
  if(!window.ShoeRackNative?.openExternal)return;
  event.preventDefault();
  window.ShoeRackNative.openExternal(event.currentTarget.href).catch(()=>toast('링크를 열 수 없어요.'));
}
function compareLensEvidence(lens,label,enteredBrand,enteredModel){
  const normalize=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const mentions=(text,brand)=>{
    const lower=String(text||'').toLowerCase();
    const name=String(brand||'').toLowerCase();
    if(!name)return false;
    let pos=lower.indexOf(name);
    while(pos>=0){
      if(!/[a-z0-9]/.test(lower[pos-1]||'') && !/[a-z0-9]/.test(lower[pos+name.length]||'') &&
        (brand!=='On' || /\bOn\b/.test(text) || /\bon running\b/i.test(text)))return true;
      pos=lower.indexOf(name,pos+name.length);
    }
    const aliases=Object.hasOwn(brandAliases,brand)?brandAliases[brand]:[];
    return aliases.some(alias=>lower.includes(alias.toLowerCase()));
  };
  const found=brands.filter(b=>mentions(lens,b));
  const chosen=found.length===1?found[0]:found.find(b=>normalize(b)===normalize(enteredBrand));
  const lines=[];
  lines.push(found.length?'검색 결과에 나온 브랜드 · '+found.join(', '):'검색 결과에서 등록된 브랜드 이름을 찾지 못했어요.');
  if(chosen)lines.push(mentions(label,chosen)?'라벨에도 같은 브랜드 문구가 있어요.':'라벨에서 같은 브랜드 문구를 확인하지 못했어요.');
  if(enteredBrand)lines.push(mentions(lens,enteredBrand)?'입력한 브랜드가 검색 결과에 있어요.':'입력한 브랜드가 검색 결과와 일치하는지 확인해 주세요.');
  const model=enteredModel||models.find(([b,m])=>(!chosen||b===chosen)&&normalize(lens).includes(normalize(m)))?.[1]||'';
  if(model)lines.push(normalize(lens).includes(normalize(model))?'모델명이 검색 결과에 있어요.':'입력한 모델명을 검색 결과에서 찾지 못했어요.');
  const codes=text=>String(text||'').toUpperCase().match(/\b(?:[A-Z]{2}\d{4}(?:-\d{3})?|[A-Z]\d[A-Z0-9]{5,9}(?:-\d{3})?|\d{4}[A-Z][A-Z0-9]{4,10})\b/g)||[];
  const lensCodes=codes(lens),labelCodes=codes(label),shared=[...new Set(lensCodes.filter(c=>labelCodes.includes(c)))];
  if(shared.length)lines.push('양쪽에 나온 제품 코드 · '+shared.join(', '));
  else if(lensCodes.length||labelCodes.length)lines.push('제품 코드가 양쪽에서 일치하는지 직접 확인해 주세요.');
  lines.push('문구를 대조한 결과예요. 판매 페이지나 제조사 정보까지 확인해야 모델을 확정할 수 있어요.');
  return {lines,brand:chosen,query:[chosen||enteredBrand,model,shared[0]||lensCodes[0]].filter(Boolean).join(' ')};
}
function colorHint(src){
  return new Promise(resolve=>{
    const img=new Image();
    img.onload=()=>{
      const c=document.createElement('canvas'); c.width=40;c.height=40;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0,40,40);
      const data=ctx.getImageData(0,0,40,40).data, counts={};
      for(let i=0;i<data.length;i+=4){
        const [r,g,b]=[data[i],data[i+1],data[i+2]], max=Math.max(r,g,b), min=Math.min(r,g,b);
        let name;
        if(max<55) name='블랙';
        else if(max-min<24) name=max>210?'화이트':'그레이';
        else if(r>g*1.25 && r>b*1.2) name=g>b*1.3?'오렌지':'레드';
        else if(g>r*1.12 && g>b*1.1) name='그린';
        else if(b>r*1.15 && b>g*1.08) name='블루';
        else if(r>b*1.3 && g>b*1.3) name='옐로우';
        else name='기타';
        counts[name]=(counts[name]||0)+1;
      }
      resolve(Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]).join(' / '));
    };
    img.onerror=()=>resolve('');img.src=src;
  });
}
let ocrLoad;
const scans=new WeakMap();
function loadOcr(){
  if(globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if(!ocrLoad) ocrLoad=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=window.ShoeRackNative
      ? new URL('./ocr/tesseract.min.js',location.href).href
      : 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    script.onload=()=>resolve(globalThis.Tesseract);
    script.onerror=()=>{ocrLoad=null;script.remove();reject(new Error('network'));};
    document.head.append(script);
  });
  return ocrLoad;
}
function withTimeout(promise,ms){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(new Error('timeout')),ms);
  })]).finally(()=>clearTimeout(timer));
}
async function scanLabel(image,form){
  if(!image) return;
  const button=form.querySelector('#scanPhoto'), status=form.querySelector('#scanStatus'), output=form.querySelector('#scanText');
  const scan=Symbol();
  const apply=form.querySelector('#applyScan');
  apply.hidden=true;
  scans.set(form,scan);
  const current=()=>form.isConnected && scans.get(form)===scan && form.querySelector('#preview').getAttribute('src')===image;
  button.disabled=true;
  output.hidden=true;
  status.textContent='라벨 글자를 읽고 있어요. 잠시만 기다려 주세요.';
  let worker, expired=false;
  try{
    const T=await withTimeout(loadOcr(),30000);
    const paths=window.ShoeRackNative ? {
      workerPath:new URL('./ocr/worker.min.js',location.href).href,
      corePath:new URL('./ocr/core',location.href).href,
      langPath:new URL('./ocr/lang',location.href).href,
      workerBlobURL:false
    } : {
      workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
      corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath:'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int'
    };
    const initializing=T.createWorker('eng',1,{...paths,errorHandler:()=>{}});
    initializing.then(w=>{if(expired)w.terminate();},()=>{});
    worker=await withTimeout(initializing,60000);
    const result=await withTimeout(worker.recognize(image),60000);
    if(!current())return;
    const raw=(result.data.text||'').trim();
    output.textContent=raw || '읽힌 글자가 없어요.';
    output.hidden=false;
    const contains=name=>{
      const words=name.toLowerCase().match(/[a-z0-9]+/g)||[];
      return words.length>0 && new RegExp('(^|[^a-z0-9])'+words.join('[^a-z0-9]+')+'(?=$|[^a-z0-9])','i').test(raw);
    };
    const matches=models.filter(([,model])=>contains(model));
    const found=brands.filter(contains);
    const match=matches.length===1?matches[0]:null;
    const brand=found.length===1?found[0]:null;
    const consistent=match && (!brand || brand===match[0]) && found.length<=1;
    if(consistent || brand){
      apply.hidden=false;
      apply.textContent='라벨 후보 적용 · '+[brand||match?.[0],consistent?match[1]:null].filter(Boolean).join(' / ');
      apply.onclick=()=>{
        if(!form.elements.brand.value)form.elements.brand.value=brand||match[0];
        if(consistent && !form.elements.model.value)form.elements.model.value=match[1];
        status.textContent='빈 항목에 후보를 적용했어요. 실제 라벨과 확인해 주세요.';
        apply.hidden=true;
      };
    }
    status.textContent=consistent||brand?'라벨에서 후보를 찾았어요. 읽힌 글자를 확인하고 적용해 주세요.':'확실한 후보를 찾지 못했어요. 라벨을 가까이 찍거나 직접 입력해 주세요.';
  }catch{
    if(current()) status.textContent='라벨 읽기를 완료하지 못했어요. 다시 시도하거나 모델명을 직접 입력해 주세요.';
  }finally{
    expired=true;
    if(worker)await worker.terminate().catch(()=>{});
    if(scans.get(form)===scan) button.disabled=false;
  }
}
function detail(id){
  const s=state.shoes.find(x=>x.id===id);if(!s)return;
  const images=shoePhotos(s);
  const facts=[['브랜드',s.brand],['모델',s.model],['색상',s.color],['구입일',s.purchaseDate],
    ['가격',s.price!=='' && s.price!=null?Number(s.price).toLocaleString('ko-KR')+'원':''],
    ['구입처',s.seller],['구입 방법',s.method],
    ['신발 상태',s.category==='run'?conditions[s.condition||'active']:''],
    ['러닝 용도',s.category==='run'?(s.uses||[]).join(', '):'']].filter(([,v])=>v);
  const entries=[...(s.entries||[]),...(s.logs||[])].sort((a,b)=>b.date.localeCompare(a.date));
  show(title(s),`<div id="detailGallery">${photo({...s,photo:images[0]||''},'detail-photo')}</div>
    ${images.length>1?`<div class="photo-strip">${images.map((src,i)=>`<button type="button" class="photo-thumb ${i===0?'selected':''}" data-gallery-index="${i}"><img src="${esc(src)}" alt=""><span>${esc(s.photoAngles?.[i]||'사진 '+(i+1))}</span></button>`).join('')}</div>`:''}
    <span class="tag">${esc(category(s.category))}</span>
    <dl class="facts">${facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${s.notes?`<h3 class="subhead">특징 메모</h3><p class="notice">${esc(s.notes)}</p>`:''}
    ${s.category==='run'?`<h3 class="subhead">누적 거리</h3>${progress(s)}<p class="hint">기존 기록 ${km(s.baseKm)} km 포함</p>
      <div class="row"><button class="secondary" data-quick="1">＋1 km</button><button class="secondary" data-quick="5">＋5 km</button><button class="secondary" data-quick="10">＋10 km</button></div>`:''}
    <div class="actions"><button class="primary" id="addEntry">${s.category==='run'?'활동 추가':'착용 로그 추가'}</button>
      ${s.category==='run'?'<button class="secondary" id="addLog">착용 로그</button>':''}
      <button class="secondary" id="editShoe">신발 수정</button></div>
    <h3 class="subhead">활동과 착용 로그</h3>
    ${entries.length?entries.map(e=>`<div class="entry"><div class="entry-top"><b>${esc(e.date)} · ${esc(e.type||'착용')}</b><span>${e.distance!=null?km(e.distance)+' km':''}</span></div>
      ${e.distance!=null&&(e.durationSec||e.avgHr)?`<p class="muted">${e.durationSec?`시간 ${durationLabel(e.durationSec)} · ${paceLabel(e.distance,e.durationSec)}`:''}${e.avgHr?`${e.durationSec?' · ':''}평균 ${esc(e.avgHr)} bpm`:''}</p>`:''}
      ${e.place?`<p class="muted">${esc(e.place)}</p>`:''}${e.memo?`<p>${esc(e.memo)}</p>`:''}
      ${photoOk(e.photo)?`<img class="photo-preview" src="${esc(e.photo)}" alt="로그 사진">`:''}
      <button class="text-btn" data-edit-entry="${esc(e.id)}">수정</button></div>`).join(''):'<p class="muted">아직 기록이 없어요.</p>'}
    <div class="actions"><button class="danger" id="deleteShoe">신발 삭제</button></div>`);
  for(const thumb of content.querySelectorAll('[data-gallery-index]')){
    thumb.onclick=()=>{
      const index=Number(thumb.dataset.galleryIndex);
      const main=$('detailGallery').querySelector('img');
      if(main)main.src=images[index];
      for(const item of content.querySelectorAll('[data-gallery-index]'))item.classList.toggle('selected',item===thumb);
    };
  }
  $('editShoe').onclick=()=>shoeForm(id);
  $('addEntry').onclick=()=>entryForm(id,s.category==='run');
  if($('addLog')) $('addLog').onclick=()=>entryForm(id,false);
  content.querySelectorAll('[data-edit-entry]').forEach(b=>b.onclick=()=>entryForm(id,null,b.dataset.editEntry));
  content.querySelectorAll('[data-quick]').forEach(b=>b.onclick=async()=>{
    const next=copy(), shoe=next.shoes.find(x=>x.id===id);
    shoe.entries.push({id:uid(),date:today(),type:'거리 추가',distance:Number(b.dataset.quick)});
    if(await commit(next,'거리를 추가했어요.')) detail(id);
  });
  $('deleteShoe').onclick=()=>{
    if(!confirm('이 신발과 연결된 모든 기록을 삭제할까요?'))return;
    const next=copy();next.shoes=next.shoes.filter(x=>x.id!==id);commit(next,'신발을 삭제했어요.');
  };
}
function entryForm(id,activity,entryId){
  const s=state.shoes.find(x=>x.id===id);if(!s)return;
  const e=[...(s.entries||[]),...(s.logs||[])].find(x=>x.id===entryId);
  if(e) activity=e.distance!=null;
  let image=e?.photo||'',pending=Promise.resolve(),sourceHash=e?.sourceHash||'',blockedImport=false,importVersion=0;
  show(e?'기록 수정':activity?'러닝 활동 추가':'착용 로그 추가',`<form id="entryForm">
    <div class="fields">${field('날짜','date',e?.date||today(),'type="date" required')}
      ${activity?field('거리 (km)','distance',e?.distance??'','type="number" min="0.01" step="0.01" required'):''}
      ${activity?'<label class="field full">운동 파일 가져오기<input id="fitFile" type="file" accept=".fit,application/octet-stream"><span class="hint">가민·순토에서 내보낸 FIT 기록을 선택하면 날짜와 거리, 시간, 평균 심박을 채워요. 파일은 이 기기에서 읽어요.</span><span class="hint" id="fitStatus" role="status"></span></label>':''}
      ${activity?field('운동 시간 (분)','durationMin',e?.durationSec?num(e.durationSec/60):'','type="number" min="0" step="0.1"'):''}
      ${activity?field('평균 심박 (bpm)','avgHr',e?.avgHr??'','type="number" min="1" max="250" step="1"'):''}
      <label class="field">종류<select name="type">${options((activity?['조깅','저심박 조깅','장거리','트레일','트랙 러닝','트레드밀','러닝','대회','기타','거리 추가']:['착용','구입','세탁','상태 확인','기타']).map(x=>[x,x]),e?.type||'')}</select></label>
      ${field('장소','place',e?.place,'maxlength="120" full')}
      <label class="field full">메모<textarea name="memo" maxlength="3000" placeholder="착용감이나 다녀온 곳을 남겨요.">${esc(e?.memo)}</textarea></label>
      <label class="field full">사진 (선택)<input id="entryPhoto" type="file" accept="image/*"></label>
      <img id="entryPreview" class="photo-preview" ${image?`src="${esc(image)}"`:'hidden'} alt="기록 사진 미리보기">
      ${image?'<button type="button" class="text-btn" id="clearEntryPhoto">사진 지우기</button>':''}
    </div><div class="actions"><button class="primary">저장</button><button class="secondary" type="button" id="backDetail">취소</button>
    ${e?'<button class="danger" type="button" id="deleteEntry">기록 삭제</button>':''}</div></form>`);
  $('backDetail').onclick=()=>detail(id);
  if(activity) $('fitFile').onchange=async()=>{
    const file=$('fitFile').files[0],version=++importVersion;
    const form=$('entryForm'),status=$('fitStatus'),submit=form.querySelector('button.primary');
    if(!file){blockedImport=false;submit.disabled=false;return;}
    blockedImport=true;submit.disabled=true;status.textContent='FIT 파일을 읽고 있어요…';
    try{
      const result=await readFitActivity(file);
      if(version!==importVersion||!form.isConnected)return;
      const duplicate=findImportedActivity(result.sourceHash,e?.id);
      if(duplicate){
        status.textContent=`이미 ${title(duplicate.shoe)}에 등록한 파일이에요. ${duplicate.entry.date} 기록을 확인해 주세요.`;
        return;
      }
      sourceHash=result.sourceHash;
      form.elements.date.value=result.date;
      form.elements.distance.value=result.distance;
      form.elements.type.value=result.type;
      form.elements.durationMin.value=result.durationMin??'';
      form.elements.avgHr.value=result.avgHr??'';
      status.textContent=`가져왔어요. ${result.distance} km${result.avgHr? ` · 평균 ${result.avgHr} bpm`:''}. 저장 전에 확인해 주세요.`;
      blockedImport=false;
    }catch(error){
      if(version!==importVersion||!form.isConnected)return;
      status.textContent=error.message||'이 FIT 파일을 읽지 못했어요.';
      blockedImport=false;
      form.querySelector('#fitFile').value='';
    }finally{
      if(version===importVersion)submit.disabled=false;
    }
  };
  $('entryPhoto').onchange=()=>{
    const file=$('entryPhoto').files[0];if(!file)return;
    pending=resizePhoto(file).then(p=>{image=p;$('entryPreview').src=p;$('entryPreview').hidden=false;}).catch(()=>toast('사진을 읽을 수 없어요.'));
  };
  if($('clearEntryPhoto')) $('clearEntryPhoto').onclick=()=>{image='';$('entryPreview').hidden=true;$('entryPhoto').value='';};
  $('entryForm').onsubmit=async event=>{
    event.preventDefault();
    if(blockedImport){toast('중복 파일을 확인하거나 다른 파일을 선택해 주세요.');return;}
    await pending;
    const f=Object.fromEntries(new FormData(event.target)), next=copy(), shoe=next.shoes.find(x=>x.id===id);
    const record={id:e?.id||uid(),date:f.date,type:f.type,place:f.place.trim(),memo:f.memo.trim(),photo:image};
    if(activity){
      record.distance=num(f.distance);
      if(sourceHash){
        if(findImportedActivity(sourceHash,e?.id)){toast('이미 등록한 운동 파일이에요.');return;}
        record.sourceHash=sourceHash;
      }
      if(f.durationMin!=='')record.durationSec=Math.round(Number(f.durationMin)*60);
      if(f.avgHr!=='')record.avgHr=Math.round(Number(f.avgHr));
      const similar=state.shoes.flatMap(s=>s.entries||[]).find(x=>x.id!==e?.id&&x.date===record.date&&
        Number(x.distance)>=1&&Math.abs(Number(x.distance)-record.distance)<=0.03);
      if(similar&&!confirm('같은 날짜에 비슷한 거리의 기록이 있어요. 추가로 저장할까요?'))return;
    }
    shoe.entries=(shoe.entries||[]).filter(x=>x.id!==entryId);
    shoe.logs=(shoe.logs||[]).filter(x=>x.id!==entryId);
    (activity?shoe.entries:shoe.logs).push(record);
    if(await commit(next,'기록을 저장했어요.')) detail(id);
  };
  if(e) $('deleteEntry').onclick=async()=>{
    if(!confirm('이 기록을 삭제할까요?'))return;
    const next=copy(),shoe=next.shoes.find(x=>x.id===id);
    shoe.entries=(shoe.entries||[]).filter(x=>x.id!==entryId);
    shoe.logs=(shoe.logs||[]).filter(x=>x.id!==entryId);
    if(await commit(next,'기록을 삭제했어요.')) detail(id);
  };
}
function findImportedActivity(hash,excludeId){
  if(!hash)return null;
  for(const shoe of state.shoes){
    const entry=(shoe.entries||[]).find(e=>e.sourceHash===hash&&e.id!==excludeId);
    if(entry)return {shoe,entry};
  }
  return null;
}
async function fileFingerprint(buffer){
  if(globalThis.crypto?.subtle){
    const digest=await crypto.subtle.digest('SHA-256',buffer);
    return 'sha256:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  }
  let hash=2166136261;
  for(const byte of new Uint8Array(buffer))hash=Math.imul(hash^byte,16777619);
  return `fnv32:${buffer.byteLength}:${(hash>>>0).toString(16)}`;
}
let fitSdkPromise;
async function readFitActivity(file){
  if(file.size<16||file.size>50*1024*1024)throw new Error('FIT 파일 크기를 확인해 주세요.');
  if(!fitSdkPromise)fitSdkPromise=import('https://esm.sh/@garmin/fitsdk').catch(error=>{fitSdkPromise=null;throw error;});
  let sdk;
  try{sdk=await fitSdkPromise;}catch{throw new Error('FIT 해석 도구를 내려받지 못했어요. 인터넷 연결을 확인해 주세요.');}
  const bytes=await file.arrayBuffer();
  const stream=sdk.Stream.fromArrayBuffer(bytes);
  const decoder=new sdk.Decoder(stream);
  if(!decoder.isFIT())throw new Error('FIT 파일 형식이 아니에요.');
  if(!decoder.checkIntegrity())throw new Error('FIT 파일이 손상됐거나 완전하지 않아요.');
  const {messages,errors}=decoder.read();
  const sessions=messages?.sessionMesgs||[];
  if(errors?.length&&!sessions.length)throw new Error('운동 기록을 해석하지 못했어요.');
  if(!sessions.length)throw new Error('FIT 파일에 운동 요약 기록이 없어요.');
  const runs=sessions.filter(s=>{
    const sport=String(s.sport||'').toLowerCase();
    const sub=String(s.subSport||'').toLowerCase();
    return ['running','run'].includes(sport)||['trail','treadmill','track','street','indoor'].some(x=>sub.includes(x));
  });
  const selected=runs.length?runs:sessions.length===1?sessions:[];
  if(!selected.length)throw new Error('여러 운동이 섞인 파일이에요. 러닝 기록 파일을 선택해 주세요.');
  const meters=selected.reduce((sum,s)=>sum+(Number(s.totalDistance)||0),0);
  if(meters<=0)throw new Error('러닝 거리를 찾지 못했어요.');
  const start=selected.map(s=>s.startTime).find(d=>d instanceof Date&&!Number.isNaN(d.valueOf()));
  if(!start)throw new Error('운동 날짜를 찾지 못했어요.');
  const seconds=selected.reduce((sum,s)=>sum+(Number(s.totalElapsedTime)||Number(s.totalTimerTime)||0),0);
  const hrWeighted=selected.reduce((sum,s)=>sum+(Number(s.avgHeartRate)||0)*(Number(s.totalTimerTime)||Number(s.totalElapsedTime)||0),0);
  const hrWeight=selected.reduce((sum,s)=>sum+(Number(s.avgHeartRate)?Number(s.totalTimerTime)||Number(s.totalElapsedTime)||0:0),0);
  const sport=String(selected[0].subSport||selected[0].sport||'').toLowerCase();
  const type=sport.includes('trail')?'트레일':sport.includes('track')?'트랙 러닝':sport.includes('treadmill')?'트레드밀':'러닝';
  return {date:[start.getFullYear(),String(start.getMonth()+1).padStart(2,'0'),String(start.getDate()).padStart(2,'0')].join('-'),
    distance:num(meters/1000),durationMin:seconds?num(seconds/60):null,
    avgHr:hrWeight?Math.round(hrWeighted/hrWeight):null,type,sourceHash:await fileFingerprint(bytes)};
}
let installPrompt=null;
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;});
window.addEventListener('appinstalled',()=>{installPrompt=null;});
function settings(){
  show('설정과 백업',`<p class="hint">신발장 0.3 · 렌즈 결과 대조</p><p class="notice">신발 사진과 기록은 이 브라우저의 기기에 저장돼요. 브라우저 데이터를 지우거나 다른 기기로 바꾸기 전에 백업 파일을 내려받아 주세요.</p>
    <div class="setting-block"><h3 class="subhead">데이터 백업</h3><p class="muted">사진을 포함한 신발장 전체를 JSON 파일로 저장해요.</p>
    <button class="primary" id="exportData">백업 파일 다운로드</button></div>
    <div class="setting-block"><h3 class="subhead">백업 복원</h3><p class="muted">복원하면 현재 기기에 저장된 신발장을 백업 내용으로 바꿔요.</p>
    <label class="field">백업 파일 선택<input id="importData" type="file" accept=".json,application/json"></label></div>
    <div class="setting-block"><h3 class="subhead">홈 화면에 추가</h3>
    ${window.ShoeRackNative||window.matchMedia('(display-mode: standalone)').matches||navigator.standalone?'<p class="muted">설치된 앱으로 실행 중이에요.</p>':
      installPrompt?'<button class="secondary" id="installApp">앱 설치</button>':
      '<p class="muted">브라우저 메뉴에서 홈 화면에 추가 또는 앱 설치를 선택해 주세요. iPhone은 Safari의 공유 메뉴에서 찾을 수 있어요.</p>'}</div>
    <div class="setting-block"><h3 class="subhead">분류 관리</h3><p class="muted">분류를 추가하거나 비어 있는 사용자 분류를 삭제할 수 있어요.</p>
    <button class="secondary" id="manageCategories">분류 관리</button></div>
    <p class="hint">사진에서 브랜드·모델을 찾는 기능은 라벨 글자 인식을 사용해요. 글자 인식 도구와 언어 자료를 처음 사용할 때 온라인에서 내려받습니다. 인식은 이 기기에서 진행돼요.</p>`);
  $('exportData').onclick=async()=>{
    const data=JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2);
    const filename=`shoerack-backup-${today()}.json`;
    if(window.ShoeRackNative){
      try{await window.ShoeRackNative.shareBackup(filename,data);}
      catch{toast('백업 공유를 취소했거나 파일을 저장하지 못했어요.');}
      return;
    }
    const blob=new Blob([data],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
    toast('백업 파일을 내려받았어요.');
  };
  $('manageCategories').onclick=categoryForm;
  if($('installApp'))$('installApp').onclick=async()=>{
    if(!installPrompt)return;
    const prompt=installPrompt;installPrompt=null;
    await prompt.prompt();await prompt.userChoice;
    settings();
  };
  $('importData').onchange=async()=>{
    const file=$('importData').files[0];if(!file)return;
    try{
      const raw=JSON.parse(await file.text());
      if(!raw||!Array.isArray(raw.categories)||!Array.isArray(raw.shoes)||raw.shoes.length>1000||
         raw.categories.length>100||raw.shoes.some(s=>!s||typeof s.id!=='string'||typeof s.model!=='string'||
          !Array.isArray(s.entries||[])||!Array.isArray(s.logs||[])||(s.photo&&!photoOk(s.photo))||
          (s.photos!=null&&(!Array.isArray(s.photos)||s.photos.length>MAX_SHOE_PHOTOS||s.photos.some(p=>!photoOk(p))))||
          (s.photoAngles!=null&&!Array.isArray(s.photoAngles))))
        throw new Error('shape');
      const ids=new Set();
      for(const s of raw.shoes){if(ids.has(s.id))throw new Error('duplicate');ids.add(s.id);}
      const restored={version:1,categories:raw.categories.filter(c=>c&&typeof c.id==='string'&&typeof c.name==='string'),
        shoes:raw.shoes.map(s=>({...s,category:raw.categories.some(c=>c.id===s.category)?s.category:'daily',
          photo:shoePhotos(s)[0]||'',photos:shoePhotos(s),
          photoAngles:shoePhotos(s).map(p=>photoAngles.includes(s.photoAngles?.[s.photos?.indexOf(p)])?s.photoAngles[s.photos.indexOf(p)]:''),
          baseKm:num(s.baseKm),targetKm:num(s.targetKm),
          entries:(s.entries||[]).filter(e=>e&&typeof e.date==='string').map(e=>({...e,distance:e.distance==null?undefined:num(e.distance),photo:photoOk(e.photo)?e.photo:''})),
          logs:(s.logs||[]).filter(e=>e&&typeof e.date==='string').map(e=>({...e,photo:photoOk(e.photo)?e.photo:''}))
        }))};
      if(!restored.categories.some(c=>c.id==='daily'))restored.categories.unshift({id:'daily',name:'일상화'});
      if(!restored.categories.some(c=>c.id==='run'))restored.categories.push({id:'run',name:'러닝화'});
      if(!confirm('현재 기기의 기록을 선택한 백업 내용으로 바꿀까요?'))return;
      if(await commit(restored,'백업 내용을 복원했어요.'))selected='all';
    }catch{toast('신발장 백업 JSON 파일인지 확인해 주세요.');}
  };
}
$('addShoe').onclick=()=>shoeForm();
$('settingsBtn').onclick=settings;
$('shoeSearch').oninput=event=>{searchQuery=event.target.value;render();};
$('shoeSort').onchange=event=>{sortMode=event.target.value;render();};
$('summaryMonth').value=summaryMonth;
$('summaryMonth').onchange=event=>{summaryMonth=event.target.value||today().slice(0,7);renderSummary();};
$('runPurpose').innerHTML=options(runUses.map(use=>[use,use]),runUses[0]);
$('runPurpose').onchange=renderSuggestions;
async function boot(){
  try{
    db=await openDb();
    const saved=await readState();
    if(saved&&Array.isArray(saved.categories)&&Array.isArray(saved.shoes)){
      state={...initial(),...saved};
      if(!state.categories.some(c=>c.id==='daily'))state.categories.unshift({id:'daily',name:'일상화'});
      if(!state.categories.some(c=>c.id==='run'))state.categories.push({id:'run',name:'러닝화'});
    }
    render();
    if(!window.ShoeRackNative && 'serviceWorker' in navigator && location.protocol.startsWith('http'))
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }catch(error){
    $('shoeGrid').innerHTML='<div class="empty"><h3>기기 저장소를 열 수 없어요</h3><p>브라우저의 사이트 데이터 저장을 허용한 뒤 새로고침해 주세요.</p></div>';
    console.error(error);
  }
}
boot();
