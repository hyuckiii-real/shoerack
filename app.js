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
const initial = () => ({version:1, categories:[{id:'daily',name:'�ϻ�ȭ'},{id:'run',name:'����ȭ'}], shoes:[]});
let state = initial(), selected = 'all', db, toastTimer;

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
  catch { toast('�������� ���߾��. ��� ���� ������ Ȯ���� �ּ���.'); return false; }
}
function total(shoe){ return num((Number(shoe.baseKm)||0) + (shoe.entries||[]).reduce((a,e)=>a+(Number(e.distance)||0),0)); }
function category(id){ return state.categories.find(c=>c.id===id)?.name ?? '��Ÿ'; }
function title(shoe){ return shoe.nickname || shoe.model || shoe.brand || '�̸� ���� �Ź�'; }
function photoOk(value){ return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/i.test(value); }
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
  $('filters').innerHTML=[{id:'all',name:'��ü'},...state.categories].map(c=>
    `<button type="button" class="chip ${selected===c.id?'active':''}" data-filter="${esc(c.id)}" aria-pressed="${selected===c.id}">${esc(c.name)}</button>`
  ).join('')+'<button type="button" class="chip" id="addCategory">�� �з�</button>';
  $('filters').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{selected=b.dataset.filter;render();});
  $('addCategory').onclick=()=>categoryForm();
  const shoes=state.shoes.filter(s=>selected==='all'||s.category===selected);
  $('shoeGrid').innerHTML=shoes.length ? shoes.map(s=>
    `<button class="shoe-card" type="button" data-shoe="${esc(s.id)}">${photo(s)}
      <div class="card-body"><span class="tag">${esc(category(s.category))}</span>
      <h3>${esc(title(s))}</h3><div class="muted">${esc([s.brand,s.nickname?s.model:''].filter(Boolean).join(' �� '))}</div>
      ${s.category==='run'?progress(s):''}</div></button>`
  ).join('') : `<div class="empty"><img class="empty-icon" src="./icon.svg" alt="">
    <h3>${selected==='all'?'���� ����� �Ź��� �����':'�� �з��� ����� �Ź��� �����'}</h3>
    <p>�����̳� �𵨸����� ù �Ź��� ����� ������.</p>
    <button class="primary" id="emptyAdd" type="button">�� ù �Ź� ���</button></div>`;
  $('shoeGrid').querySelectorAll('[data-shoe]').forEach(b=>b.onclick=()=>detail(b.dataset.shoe));
  if($('emptyAdd')) $('emptyAdd').onclick=()=>shoeForm();
}
function show(heading,body){
  content.innerHTML=`<div class="modal-head"><h2>${esc(heading)}</h2><button type="button" class="close" aria-label="�ݱ�">��</button></div><div class="modal-body">${body}</div>`;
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
  show('�з� �����',`<form id="categoryForm"><div class="fields">${field('�з� �̸�','name','','required maxlength="24" full')}</div>
    <div class="actions"><button class="primary">����</button></div></form>
    ${state.categories.filter(c=>!['daily','run'].includes(c.id)).map(c=>`<div class="entry entry-top"><span>${esc(c.name)}</span><button class="text-btn" data-remove-cat="${esc(c.id)}">����</button></div>`).join('')}`);
  $('categoryForm').onsubmit=async e=>{
    e.preventDefault(); const name=new FormData(e.target).get('name').trim();
    if(!name || state.categories.some(c=>c.name===name)){toast('�ٸ� �з� �̸��� �Է��� �ּ���.');return;}
    const next=copy(), id=uid(); next.categories.push({id,name});
    if(await commit(next,'�з��� �����߾��.')){selected=id;render();}
  };
  content.querySelectorAll('[data-remove-cat]').forEach(b=>b.onclick=async()=>{
    const id=b.dataset.removeCat;
    if(state.shoes.some(s=>s.category===id)){toast('�Ź��� �ٸ� �з��� �ű� �� ������ �ּ���.');return;}
    const next=copy(); next.categories=next.categories.filter(c=>c.id!==id);
    if(await commit(next,'�з��� �����߾��.')){selected='all';render();}
  });
}
function shoeForm(id){
  const old=state.shoes.find(s=>s.id===id);
  let image=old?.photo||'', pending=Promise.resolve();
  const s=old||{category:selected==='all'?'daily':selected};
  show(old?'�Ź� ����':'�Ź� ���',`<form id="shoeForm">
    <div class="fields">
      <label class="field full">��ǥ ����<input id="shoePhoto" type="file" accept="image/*"><span class="hint">�Կ��ϰų� ���������� ������ �ּ���.</span></label>
      <div class="field full" id="previewWrap" ${image?'':'hidden'}><img id="preview" class="photo-preview" ${image?`src="${esc(image)}"`:''} alt="��ǥ ���� �̸�����"><div class="row"><button class="text-btn" id="scanPhoto" type="button">�������� �� �б�</button><button class="text-btn" id="clearPhoto" type="button">���� �����</button></div><span class="hint" id="scanStatus">���� ���� ���ڿ� ������ ������ �о� �Է��� �������.</span></div>
      <label class="field">�з�<select name="category" id="shoeCategory">${options(state.categories.map(c=>[c.id,c.name]),s.category)}</select></label>
      ${field('��Ī','nickname',s.nickname,'maxlength="60"')}
      ${field('�귣��','brand',s.brand,'maxlength="80"')}
      ${field('�𵨸� *','model',s.model,'required maxlength="100"')}
      ${field('����','color',s.color,'maxlength="80" full')}
    </div>
    <h3 class="subhead">���� ����</h3><div class="fields">
      ${field('������','purchaseDate',s.purchaseDate,'type="date"')}
      ${field('���� (��)','price',s.price,'type="number" min="0" step="1"')}
      ${field('����ó','seller',s.seller,'maxlength="100"')}
      <label class="field">���� ���<select name="method">${options([['','���� �� ��'],['����','����'],['����','����'],['�߰�','�߰�'],['����','����'],['��Ÿ','��Ÿ']],s.method||'')}</select></label>
    </div>
    <div id="runFields" ${s.category==='run'?'':'hidden'}><h3 class="subhead">���� �Ÿ�</h3><div class="fields">
      ${field('���� ���� �Ÿ� (km)','baseKm',s.baseKm??0,'type="number" min="0" step="0.01"')}
      ${field('��ǥ �Ÿ� (km)','targetKm',s.targetKm,'type="number" min="0" step="0.01"')}
      <span class="hint field full">���� ���� �Ÿ��� �� Ȱ�� ����� ���� ���� �Ÿ��� ����ؿ�.</span>
    </div></div>
    <h3 class="subhead">Ư¡ �޸�</h3><label class="field"><textarea name="notes" maxlength="3000" placeholder="���ǰ�, ���밨, ������ �� ��">${esc(s.notes)}</textarea></label>
    <div class="actions"><button class="primary" type="submit">����</button><button class="secondary" id="cancelForm" type="button">���</button></div>
  </form>`);
  const form=$('shoeForm');
  $('cancelForm').onclick=()=>old?detail(id):modal.close();
  $('shoeCategory').onchange=()=>{$('runFields').hidden=$('shoeCategory').value!=='run';};
  $('shoePhoto').onchange=()=>{
    const file=$('shoePhoto').files[0]; if(!file)return;
    pending=resizePhoto(file).then(data=>{
      image=data; $('preview').src=data; $('previewWrap').hidden=false;
      $('scanStatus').textContent='�� �б⸦ ������ ������ ���ڿ� ������ Ȯ���ؿ�.';
    }).catch(()=>toast('������ ���� �� �����.'));
  };
  $('clearPhoto').onclick=()=>{image='';$('shoePhoto').value='';$('previewWrap').hidden=true;};
  $('scanPhoto').onclick=()=>scanLabel(image,form);
  form.onsubmit=async e=>{
    e.preventDefault(); await pending;
    const f=Object.fromEntries(new FormData(form));
    const next=copy();
    const record={...s,...f,id:old?.id||uid(),photo:image,model:f.model.trim(),brand:f.brand.trim(),
      nickname:f.nickname.trim(),price:f.price===''?'':Number(f.price),baseKm:num(f.baseKm),targetKm:num(f.targetKm),
      entries:old?.entries||[],logs:old?.logs||[]};
    if(!record.model){toast('�𵨸��� �Է��� �ּ���.');return;}
    if(old) next.shoes=next.shoes.map(x=>x.id===id?record:x); else next.shoes.unshift(record);
    await commit(next,old?'�Ź� ������ �����߾��.':'�Ź��� ����߾��.');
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
        if(max<55) name='����';
        else if(max-min<24) name=max>210?'ȭ��Ʈ':'�׷���';
        else if(r>g*1.25 && r>b*1.2) name=g>b*1.3?'������':'����';
        else if(g>r*1.12 && g>b*1.1) name='�׸�';
        else if(b>r*1.15 && b>g*1.08) name='����';
        else if(r>b*1.3 && g>b*1.3) name='���ο�';
        else name='��Ÿ';
        counts[name]=(counts[name]||0)+1;
      }
      resolve(Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]).join(' / '));
    };
    img.onerror=()=>resolve('');img.src=src;
  });
}
let ocrLoad;
function loadOcr(){
  if(globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if(!ocrLoad) ocrLoad=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
    script.onload=()=>resolve(globalThis.Tesseract);
    script.onerror=()=>{ocrLoad=null;script.remove();reject(new Error('network'));};
    document.head.append(script);
  });
  return ocrLoad;
}
async function scanLabel(image,form){
  if(!image) return;
  const button=$('scanPhoto'), status=$('scanStatus');
  button.disabled=true;
  status.textContent='����� �� ���ڸ� �а� �־��. ó������ �ν� �ڷḦ �����޾ƿ�.';
  try{
    const color=await colorHint(image);
    if(!form.elements.color.value) form.elements.color.value=color;
    const T=await loadOcr();
    const worker=await T.createWorker('eng',1,{
      workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
      corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
      langPath:'https://tessdata.projectnaptha.com/4.0.0'
    });
    let result;
    try{result=await worker.recognize(image);}finally{await worker.terminate();}
    const normalize=t=>t.toLowerCase().replace(/[^a-z0-9]/g,'');
    const text=normalize(result.data.text||'');
    const match=models.find(([,model])=>text.includes(normalize(model)));
    const brand=match?.[0]||brands.find(b=>normalize(b).length>2 && text.includes(normalize(b)));
    if(brand && !form.elements.brand.value) form.elements.brand.value=brand;
    if(match && !form.elements.model.value) form.elements.model.value=match[1];
    status.textContent=match?'�� �ĺ��� ä�����. ���� �󺧰� ���� ������ �ּ���.':brand?'�귣�� �ĺ��� ������ ä�����. �𵨸��� ���� Ȯ���� �ּ���.':'���� Ȯ������ ���߾��. ����� �𵨸��� ���� Ȯ���� �ּ���.';
  }catch{
    status.textContent='���� �ν� �ڷḦ �ҷ����� ���߾��. ����� �𵨸��� ���� Ȯ���� �ּ���.';
  }finally{button.disabled=false;}
}
function detail(id){
  const s=state.shoes.find(x=>x.id===id);if(!s)return;
  const facts=[['�귣��',s.brand],['��',s.model],['����',s.color],['������',s.purchaseDate],
    ['����',s.price!=='' && s.price!=null?Number(s.price).toLocaleString('ko-KR')+'��':''],
    ['����ó',s.seller],['���� ���',s.method]].filter(([,v])=>v);
  const entries=[...(s.entries||[]),...(s.logs||[])].sort((a,b)=>b.date.localeCompare(a.date));
  show(title(s),`${photo(s,'detail-photo')}<span class="tag">${esc(category(s.category))}</span>
    <dl class="facts">${facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    ${s.notes?`<h3 class="subhead">Ư¡ �޸�</h3><p class="notice">${esc(s.notes)}</p>`:''}
    ${s.category==='run'?`<h3 class="subhead">���� �Ÿ�</h3>${progress(s)}<p class="hint">���� ��� ${km(s.baseKm)} km ����</p>
      <div class="row"><button class="secondary" data-quick="1">��1 km</button><button class="secondary" data-quick="5">��5 km</button><button class="secondary" data-quick="10">��10 km</button></div>`:''}
    <div class="actions"><button class="primary" id="addEntry">${s.category==='run'?'Ȱ�� �߰�':'���� �α� �߰�'}</button>
      ${s.category==='run'?'<button class="secondary" id="addLog">���� �α�</button>':''}
      <button class="secondary" id="editShoe">�Ź� ����</button></div>
    <h3 class="subhead">Ȱ���� ���� �α�</h3>
    ${entries.length?entries.map(e=>`<div class="entry"><div class="entry-top"><b>${esc(e.date)} �� ${esc(e.type||'����')}</b><span>${e.distance!=null?km(e.distance)+' km':''}</span></div>
      ${e.place?`<p class="muted">${esc(e.place)}</p>`:''}${e.memo?`<p>${esc(e.memo)}</p>`:''}
      ${photoOk(e.photo)?`<img class="photo-preview" src="${esc(e.photo)}" alt="�α� ����">`:''}
      <button class="text-btn" data-edit-entry="${esc(e.id)}">����</button></div>`).join(''):'<p class="muted">���� ����� �����.</p>'}
    <div class="actions"><button class="danger" id="deleteShoe">�Ź� ����</button></div>`);
  $('editShoe').onclick=()=>shoeForm(id);
  $('addEntry').onclick=()=>entryForm(id,s.category==='run');
  if($('addLog')) $('addLog').onclick=()=>entryForm(id,false);
  content.querySelectorAll('[data-edit-entry]').forEach(b=>b.onclick=()=>entryForm(id,null,b.dataset.editEntry));
  content.querySelectorAll('[data-quick]').forEach(b=>b.onclick=async()=>{
    const next=copy(), shoe=next.shoes.find(x=>x.id===id);
    shoe.entries.push({id:uid(),date:today(),type:'�Ÿ� �߰�',distance:Number(b.dataset.quick)});
    if(await commit(next,'�Ÿ��� �߰��߾��.')) detail(id);
  });
  $('deleteShoe').onclick=()=>{
    if(!confirm('�� �Ź߰� ����� ��� ����� �����ұ��?'))return;
    const next=copy();next.shoes=next.shoes.filter(x=>x.id!==id);commit(next,'�Ź��� �����߾��.');
  };
}
function entryForm(id,activity,entryId){
  const s=state.shoes.find(x=>x.id===id);if(!s)return;
  const e=[...(s.entries||[]),...(s.logs||[])].find(x=>x.id===entryId);
  if(e) activity=e.distance!=null;
  let image=e?.photo||'',pending=Promise.resolve();
  show(e?'��� ����':activity?'���� Ȱ�� �߰�':'���� �α� �߰�',`<form id="entryForm">
    <div class="fields">${field('��¥','date',e?.date||today(),'type="date" required')}
      ${activity?field('�Ÿ� (km)','distance',e?.distance??'','type="number" min="0.01" step="0.01" required'):''}
      <label class="field">����<select name="type">${options((activity?['����','���ɹ� ����','��Ÿ�','Ʈ����','��ȸ','��Ÿ','�Ÿ� �߰�']:['����','����','��Ź','���� Ȯ��','��Ÿ']).map(x=>[x,x]),e?.type||'')}</select></label>
      ${field('���','place',e?.place,'maxlength="120" full')}
      <label class="field full">�޸�<textarea name="memo" maxlength="3000" placeholder="���밨�̳� �ٳ�� ���� ���ܿ�.">${esc(e?.memo)}</textarea></label>
      <label class="field full">���� (����)<input id="entryPhoto" type="file" accept="image/*"></label>
      <img id="entryPreview" class="photo-preview" ${image?`src="${esc(image)}"`:'hidden'} alt="��� ���� �̸�����">
      ${image?'<button type="button" class="text-btn" id="clearEntryPhoto">���� �����</button>':''}
    </div><div class="actions"><button class="primary">����</button><button class="secondary" type="button" id="backDetail">���</button>
    ${e?'<button class="danger" type="button" id="deleteEntry">��� ����</button>':''}</div></form>`);
  $('backDetail').onclick=()=>detail(id);
  $('entryPhoto').onchange=()=>{
    const file=$('entryPhoto').files[0];if(!file)return;
    pending=resizePhoto(file).then(p=>{image=p;$('entryPreview').src=p;$('entryPreview').hidden=false;}).catch(()=>toast('������ ���� �� �����.'));
  };
  if($('clearEntryPhoto')) $('clearEntryPhoto').onclick=()=>{image='';$('entryPreview').hidden=true;$('entryPhoto').value='';};
  $('entryForm').onsubmit=async event=>{
    event.preventDefault();await pending;
    const f=Object.fromEntries(new FormData(event.target)), next=copy(), shoe=next.shoes.find(x=>x.id===id);
    const record={id:e?.id||uid(),date:f.date,type:f.type,place:f.place.trim(),memo:f.memo.trim(),photo:image};
    if(activity) record.distance=num(f.distance);
    shoe.entries=(shoe.entries||[]).filter(x=>x.id!==entryId);
    shoe.logs=(shoe.logs||[]).filter(x=>x.id!==entryId);
    (activity?shoe.entries:shoe.logs).push(record);
    if(await commit(next,'����� �����߾��.')) detail(id);
  };
  if(e) $('deleteEntry').onclick=async()=>{
    if(!confirm('�� ����� �����ұ��?'))return;
    const next=copy(),shoe=next.shoes.find(x=>x.id===id);
    shoe.entries=(shoe.entries||[]).filter(x=>x.id!==entryId);
    shoe.logs=(shoe.logs||[]).filter(x=>x.id!==entryId);
    if(await commit(next,'����� �����߾��.')) detail(id);
  };
}
function settings(){
  show('������ ���',`<p class="notice">�Ź� ������ ����� �� �������� ��⿡ ����ſ�. ������ �����͸� ����ų� �ٸ� ���� �ٲٱ� ���� ��� ������ �����޾� �ּ���.</p>
    <div class="setting-block"><h3 class="subhead">������ ���</h3><p class="muted">������ ������ �Ź��� ��ü�� JSON ���Ϸ� �����ؿ�.</p>
    <button class="primary" id="exportData">��� ���� �ٿ�ε�</button></div>
    <div class="setting-block"><h3 class="subhead">��� ����</h3><p class="muted">�����ϸ� ���� ��⿡ ����� �Ź����� ��� �������� �ٲ��.</p>
    <label class="field">��� ���� ����<input id="importData" type="file" accept=".json,application/json"></label></div>
    <div class="setting-block"><h3 class="subhead">�з� ����</h3><p class="muted">�з��� �߰��ϰų� ��� �ִ� ����� �з��� ������ �� �־��.</p>
    <button class="secondary" id="manageCategories">�з� ����</button></div>
    <p class="hint">�������� �귣�塤���� ã�� ����� �� ���� �ν��� ����ؿ�. ���� �ν� ������ ��� �ڷḦ ó�� ����� �� �¶��ο��� �����޽��ϴ�. �ν��� �� ��⿡�� ����ſ�.</p>`);
  $('exportData').onclick=()=>{
    const blob=new Blob([JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`shoerack-backup-${today()}.json`;a.click();URL.revokeObjectURL(url);
    toast('��� ������ �����޾Ҿ��.');
  };
  $('manageCategories').onclick=categoryForm;
  $('importData').onchange=async()=>{
    const file=$('importData').files[0];if(!file)return;
    try{
      const raw=JSON.parse(await file.text());
      if(!raw||!Array.isArray(raw.categories)||!Array.isArray(raw.shoes)||raw.shoes.length>1000||
         raw.categories.length>100||raw.shoes.some(s=>!s||typeof s.id!=='string'||typeof s.model!=='string'||
          !Array.isArray(s.entries||[])||!Array.isArray(s.logs||[])||(s.photo&&!photoOk(s.photo))))
        throw new Error('shape');
      const ids=new Set();
      for(const s of raw.shoes){if(ids.has(s.id))throw new Error('duplicate');ids.add(s.id);}
      const restored={version:1,categories:raw.categories.filter(c=>c&&typeof c.id==='string'&&typeof c.name==='string'),
        shoes:raw.shoes.map(s=>({...s,category:raw.categories.some(c=>c.id===s.category)?s.category:'daily',
          photo:photoOk(s.photo)?s.photo:'',baseKm:num(s.baseKm),targetKm:num(s.targetKm),
          entries:(s.entries||[]).filter(e=>e&&typeof e.date==='string').map(e=>({...e,distance:e.distance==null?undefined:num(e.distance),photo:photoOk(e.photo)?e.photo:''})),
          logs:(s.logs||[]).filter(e=>e&&typeof e.date==='string').map(e=>({...e,photo:photoOk(e.photo)?e.photo:''}))
        }))};
      if(!restored.categories.some(c=>c.id==='daily'))restored.categories.unshift({id:'daily',name:'�ϻ�ȭ'});
      if(!restored.categories.some(c=>c.id==='run'))restored.categories.push({id:'run',name:'����ȭ'});
      if(!confirm('���� ����� ����� ������ ��� �������� �ٲܱ��?'))return;
      if(await commit(restored,'��� ������ �����߾��.'))selected='all';
    }catch{toast('�Ź��� ��� JSON �������� Ȯ���� �ּ���.');}
  };
}
$('addShoe').onclick=()=>shoeForm();
$('settingsBtn').onclick=settings;
async function boot(){
  try{
    db=await openDb();
    const saved=await readState();
    if(saved&&Array.isArray(saved.categories)&&Array.isArray(saved.shoes)){
      state={...initial(),...saved};
      if(!state.categories.some(c=>c.id==='daily'))state.categories.unshift({id:'daily',name:'�ϻ�ȭ'});
      if(!state.categories.some(c=>c.id==='run'))state.categories.push({id:'run',name:'����ȭ'});
    }
    render();
    if('serviceWorker' in navigator && location.protocol.startsWith('http'))
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }catch(error){
    $('shoeGrid').innerHTML='<div class="empty"><h3>��� ����Ҹ� �� �� �����</h3><p>�������� ����Ʈ ������ ������ ����� �� ���ΰ�ħ�� �ּ���.</p></div>';
    console.error(error);
  }
}
boot();

