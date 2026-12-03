/* The new avatar stores only stylization choices. Legacy photos are left intact. */
(() => {
  const views=new Map(), pending=new Set(), M=window.AvatarMap;
  const dialog=document.getElementById('avatarStyleEditor');
  const form=dialog.querySelector('form'),preview=dialog.querySelector('[data-avatar-preview]');
  let databasePromise, editing=null;
  function db() {
    if (!databasePromise) databasePromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('bioshape-reading-photos',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('photos');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    }).catch(error=>{databasePromise=null;throw error;});
    return databasePromise;
  }
  async function access(key, action='get', value) {
    const database=await db();
    return new Promise((resolve,reject)=>{
      const tx=database.transaction('photos',action==='get'?'readonly':'readwrite'),store=tx.objectStore('photos');
      const req=action==='put'?store.put(value,key):store[action](key);
      tx.oncomplete=()=>resolve(req.result);
      tx.onabort=tx.onerror=()=>reject(tx.error||req.error);
    });
  }
  function styleFromForm(){
    return M.style({...editing?.draft,skin:Number(form.elements.avatarSkin.value),hair:Number(form.elements.avatarHair.value),
      cut:form.elements.avatarCut.value,glasses:form.elements.avatarGlasses.checked});
  }
  function setInputs(t){
    form.elements.avatarSkin.value=t.skin;form.elements.avatarHair.value=t.hair;
    form.elements.avatarCut.value=t.cut;form.elements.avatarGlasses.checked=t.glasses;
    paintPreview();
  }
  function paintPreview(){
    if(editing)preview.innerHTML=M.art(editing.view.record,styleFromForm(),false,[],'previewAv');
  }
  form.addEventListener('input',paintPreview);
  dialog.addEventListener('close',()=>{editing=null;preview.replaceChildren();});
  dialog.querySelector('[data-avatar-cancel]').onclick=()=>dialog.close();
  form.onsubmit=async e=>{
    e.preventDefault();
    const state=editing;if(!state||state.view.key!==state.key)return;
    const value=styleFromForm(), save=form.querySelector('[type=submit]');
    save.disabled=true;
    try{
      await access(state.key,'put',value);
      if(editing===state)dialog.close();
      for(const v of views.values())if(v.key===state.key){v.traits=value;v.status.textContent='';draw(v);}
    }catch{if(editing===state)dialog.querySelector('[data-avatar-editor-status]').textContent='Não foi possível salvar a aparência neste aparelho.';}
    finally{save.disabled=false;}
  };
  function edit(view, draft, note='') {
    if(!view.key||dialog.open)return;
    editing={view,key:view.key,draft:M.style(draft)};
    dialog.querySelector('[data-avatar-editor-status]').textContent=note;
    setInputs(editing.draft);
    dialog.showModal();
  }
  const same=(v,key,g)=>v.key===key&&v.generation===g;
  function draw(v) {
    const r=v.record, map=v.map;
    v.mapHost.innerHTML=r?M.art(r,v.traits,map,v.items,v.host.id+'Avatar',v.active):
      '<span class="avatar-placeholder" aria-hidden="true">◇</span>';
    v.caption.textContent=!r?'Seu bonequinho começa com a primeira pesagem':v.traits?'Meu avatar de corpo inteiro':'Avatar ilustrativo';
    v.pick.textContent=v.traits?'Atualizar com foto':'Criar com foto';
    v.saved.hidden=!v.legacy||!!v.traits;
    v.custom.hidden=!r;
    v.remove.hidden=!v.traits;
    if(!map)return;
    v.host.hidden=!r;if(!r)return;
    const measured=v.items.filter(i=>i.value!==null).length;
    v.host.querySelector('[data-map-count]').textContent=measured+' de 6 medidas';
    v.host.querySelector('[data-map-ratio]').hidden=!v.items.some(i=>i.ratio);
    const rows=v.host.querySelector('[data-map-rows]');
    rows.innerHTML=v.items.map(i=>{
      const value=i.value===null?'Não medida':M.display(i.value)+' cm';
      const sub=i.value===null?'Toque em Preencher medidas':i.diff===null?'Sem medida anterior':
        (i.diff>0?'+':i.diff<0?'−':'')+M.display(Math.abs(i.diff))+' cm vs. '+M.date(i.before.date);
      return '<button type="button" data-map-row="'+i.key+'" data-tone="'+i.tone+'" aria-pressed="'+(v.active===i.key)+'"><span>'+i.label+'</span><b>'+value+'</b><small>'+sub+'</small></button>';
    }).join('');
    const detail=v.host.querySelector('[data-map-detail]'),item=v.items.find(i=>i.key===v.active);
    if(!item)detail.textContent='Toque numa seta ou numa medida abaixo para ver a comparação.';
    else if(item.value===null)detail.textContent=item.label+': não medida nesta pesagem. O desenho não substitui a fita métrica.';
    else if(item.diff===null)detail.textContent=item.label+': '+M.display(item.value)+' cm. Ainda não há uma medida anterior para comparar.';
    else detail.textContent=item.label+': '+M.display(item.value)+' cm nesta pesagem e '+M.display(item.before[item.key])+' cm em '+M.date(item.before.date)+'. '+(item.diff>0?'Aumentou '+M.display(item.diff)+' cm.':item.diff<0?'Diminuiu '+M.display(-item.diff)+' cm.':'Sem variação registrada.');
  }
  function busy(v){
    const state=v.loading||pending.has(v.key);
    v.pick.disabled=v.saved.disabled=v.custom.disabled=v.remove.disabled=state;
    v.host.setAttribute('aria-busy',String(state));
  }
  async function load(v){
    const g=++v.generation,k=v.key,recordKey=v.recordKey;
    v.traits=null;v.legacy=null;v.loading=!!k;busy(v);draw(v);if(!k)return;
    try{
      const [traits,legacy]=await Promise.all([access(k),access(recordKey)]);
      if(!same(v,k,g))return;
      v.traits=traits&&typeof traits==='object'?M.style(traits):null;
      v.legacy=legacy instanceof Blob?legacy:legacy?.photo instanceof Blob?legacy.photo:null;
      draw(v);
    }catch{if(same(v,k,g))v.status.textContent='Não consegui ler a aparência salva.';}
    finally{if(same(v,k,g)){v.loading=false;busy(v);}}
  }
  async function fromPhoto(v,photo,key){
    if(!photo||key!==v.key||!key||pending.has(key))return;
    pending.add(key);for(const x of views.values())if(x.key===key)busy(x);
    const g=v.generation;
    v.status.textContent='Criando a aparência neste aparelho…';
    try{
      const t=await window.BodyAvatar.traits(photo);
      if(same(v,key,g))edit(v,{...t,cut:v.traits?.cut||t.cut,glasses:v.traits?.glasses||false},'Confira os traços sugeridos. Ajuste o cabelo e os óculos se quiser.');
    }catch(error){
      if(same(v,key,g)){
        const note=error.message==='AVATAR_MULTI'?'Escolha uma foto com só uma pessoa.':error.message==='AVATAR_FACE'?'Não encontrei um rosto visível. Tente uma foto sem o celular na frente.':'Não consegui ler os traços desta foto.';
        edit(v,v.traits,note+' Você também pode ajustar o bonequinho à mão.');
      }
    }finally{
      pending.delete(key);
      for(const x of views.values())if(x.key===key){x.status.textContent='';busy(x);}
    }
  }
  function bind(host, scope, record, history=[], ratioHigh=false) {
    let v=views.get(host);
    if(!v){
      v={host,map:host.id==='analysisPhoto',generation:0,active:''};
      for(const [field,name] of [['mapHost','drawing'],['caption','caption'],['pick','pick'],['saved','create'],['custom','custom'],['remove','remove'],['input','input'],['status','status']])
        v[field]=host.querySelector('[data-photo-'+name+']');
      views.set(host,v);
      let key;
      v.pick.onclick=()=>{
        if(!v.key){window.openNewWeighingModal();return;}
        key=v.key;v.input.value='';v.input.click();
      };
      v.input.onchange=()=>void fromPhoto(v,v.input.files[0],key);
      v.saved.onclick=()=>void fromPhoto(v,v.legacy,v.key);
      v.custom.onclick=()=>edit(v,v.traits);
      v.remove.onclick=async()=>{
        const k=v.key;if(!k||!confirm('Remover a aparência do seu avatar deste aparelho? Suas medidas e fotos anteriores não serão apagadas.'))return;
        try{
          await access(k,'delete');for(const x of views.values())if(x.key===k){x.traits=null;draw(x);}
        }catch{if(v.key===k)v.status.textContent='Não consegui remover a aparência.';}
      };
      if(v.map){
        const focus=(target)=>{
          const button=target.closest('[data-map-arrow],[data-map-row]');
          if(!button)return;
          const wasArrow=!!button.dataset.mapArrow;
          v.active=button.dataset.mapArrow||button.dataset.mapRow;draw(v);
          v.host.querySelector('[data-map-'+(wasArrow?'arrow':'row')+'="'+v.active+'"]')?.focus({preventScroll:true});
        };
        host.addEventListener('click',e=>focus(e.target));
        host.addEventListener('keydown',e=>{
          if(['Enter',' '].includes(e.key)&&e.target.closest('[data-map-arrow]')){e.preventDefault();focus(e.target);}
        });
        host.querySelector('[data-map-edit]').onclick=()=>v.record&&window.editReading(v.record.id);
      }
    }
    const identity=record?.personId||record?.id, key=scope&&identity?JSON.stringify(['avatar-v2',scope,identity]):null;
    const recordKey=scope&&record?.id?JSON.stringify([scope,record.id]):null;
    if(editing?.view===v&&key!==v.key&&dialog.open)dialog.close();
    if(v.recordKey!==recordKey)v.active='';
    v.record=record;v.items=M.stats(record,Array.isArray(history)?history:[],ratioHigh);
    if(v.key!==key||v.recordKey!==recordKey){
      v.key=key;v.recordKey=recordKey;
      v.status.textContent='';void load(v);
    }else draw(v);
  }
  window.BodyPhotos={bind};
})();
