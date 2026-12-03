(() => {
  const $=id=>document.getElementById(id);
  let history=[],api,metric='weight',viewMode='photo',planState={};
  const present=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
  const value=(v,unit='',digits=1)=>present(v)?Number(v).toLocaleString('pt-BR',{maximumFractionDigits:digits})+(unit?' '+unit:''):'—';
  function trend(){
    const latest=history.at(-1),host=$('sportTrend');
    const days=Number($('sportPeriod').value), cutoff=Date.parse(latest?.date)-days*86400000;
    const list=history.filter(r=>present(r[metric])&&api.comparableMetric(latest,r,metric)&&(!days||Date.parse(r.date)>=cutoff));
    document.querySelectorAll('[data-trend]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.trend===metric)));
    if(!list.length){host.textContent='A evolução aparece quando você registrar este indicador.';return;}
    const unit=api.metricUnit(latest,metric),start=Date.parse(list[0].date),end=Date.parse(list.at(-1).date);
    const vals=list.map(r=>Number(r[metric])),target=api.goalTargets(planState)[metric], axes=present(target)&&metric==='weight'?[...vals,Number(target)]:vals,min=Math.min(...axes),max=Math.max(...axes),margin=Math.max((max-min)*.25,unit==='kg'?1:.5);
    const pos=list.map((r,i)=>[end===start?165:39+267*(Date.parse(r.date)-start)/(end-start),12+48*(max+margin-vals[i])/(max-min+2*margin)]);
    const path=pos.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
    const label=r=>r.date.slice(8,10)+'/'+r.date.slice(5,7);
    let lines='';
    for(const [y,n] of [[12,max+margin],[36,(min+max)/2],[60,min-margin]])lines+='<path d="M37 '+y+' H309" stroke="#393428" stroke-dasharray="2 4"/><text x="1" y="'+(y+3)+'">'+value(n)+'</text>';
    const points=pos.length<=36?pos:[pos[0],pos.at(-1)];
    host.innerHTML='<svg viewBox="0 0 320 83" role="img" aria-label="Evolução em '+unit+', de '+value(vals[0])+' a '+value(vals.at(-1))+'"><defs><linearGradient id="sportFill" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#efbd58" stop-opacity=".24"/><stop offset="1" stop-color="#efbd58" stop-opacity="0"/></linearGradient></defs>'+lines+'<path fill="url(#sportFill)" d="'+path+' L'+pos.at(-1)[0]+' 60 L'+pos[0][0]+' 60Z"/><path d="'+path+'" fill="none" stroke="#ecc16a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'+points.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="3.1" fill="#ffe7a8" stroke="#ba9448"/>').join('')+'<text x="39" y="78">'+label(list[0])+'</text><text x="309" y="78" text-anchor="end">'+(list.length>1?label(list.at(-1)):unit)+'</text></svg>';
  }
  function goal(plan,r){
    if(!api)return;
    const configured=api.goalConfigured(plan), target=api.goalTargets(plan).weight;
    const p=$('sportGoalProgress');p.hidden=true;$('sportGoalValue').textContent='';$('sportGoalRemaining').textContent='';
    $('sportGoalTitle').textContent=configured?api.objectives[plan.objective]:'Definir minha meta';
    if(!configured||!present(target))return;
    $('sportGoalTitle').textContent='Meta de peso · '+value(target,'kg');
    const result=api.goalMetricProgress(plan.baseline?.weight,r?.weight,target);
    if(present(r?.weight))$('sportGoalRemaining').textContent=(result.reached?'Meta atingida':'Distância até a meta · '+value(Math.abs(Number(target)-Number(r.weight)),'kg'));
    if(result.available){p.hidden=false;p.value=result.progress;$('sportGoalValue').textContent=Math.round(result.progress)+'%';}
  }
  const tapeNames={waist:'Cintura',hip:'Quadril',armRight:'Braço direito',armLeft:'Braço esquerdo',thighRight:'Coxa direita',thighLeft:'Coxa esquerda'};
  let selectedTape=null, lastIdentity=null;
  function updateTape(record){
    $('sportTapePanel').hidden=!selectedTape || !record;
    $('sportTapeToggle').setAttribute('aria-expanded',String(!$('sportTapePanel').hidden));
    const choices=$('sportTapeChoices');
    if(!choices.children.length){
      for(const [key,label] of Object.entries(tapeNames)){
        const button=document.createElement('button');button.type='button';button.dataset.tape=key;
        const name=document.createElement('span');name.textContent=label;
        const val=document.createElement('b');button.append(name,val);choices.append(button);
      }
    }
    for(const button of choices.children){
      const key=button.dataset.tape,measured=Number(record?.[key])>0;
      button.setAttribute('aria-pressed',String(key===selectedTape));button.dataset.recorded=String(measured);
      button.querySelector('b').textContent=measured?value(record[key],'cm'):'Não informada';
    }
    $('sportTapeMessage').textContent=!selectedTape?'':Number(record?.[selectedTape])>0?
      tapeNames[selectedTape]+' · '+value(record[selectedTape],'cm')+' na pesagem.':
      tapeNames[selectedTape]+' sem medida registrada. A forma exibida é estimada.';
  }
  function draw(){
    const r=history.at(-1),canvas=$('sportCanvas');
    const model=r?{...r,height:api.profile(r).height,sex:api.profile(r).sex}:r;
    canvas.parentElement.dataset.display=viewMode;
    window.BodyPhotos.bind($('homePhoto'),api.scope,r,model?.sex);
    if(viewMode!=='photo')window.SportBody.draw(canvas,model,viewMode==='side',selectedTape);
    updateTape(r);
    document.querySelectorAll('[data-sport-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sportView===viewMode)));
    $('sportView').querySelector('span').textContent={photo:'Avatar corporal',front:'Modelo frontal',side:'Modelo de perfil'}[viewMode];
    $('sportBodyEmpty').textContent=model?.height&&model?.weight?'':'Adicione peso e altura para ver seu modelo.';
  }
  window.SportHome={goal,update(rows,plan,helpers){
    history=rows;api=helpers;planState=plan||{};const r=rows.at(-1),prev=rows.at(-2);
    const identity=JSON.stringify([api.scope,r?.id,r?.personId,r?.date]);
    if(identity!==lastIdentity){selectedTape=null;viewMode='photo';lastIdentity=identity;}
    $('sportAge').textContent=value(r?.bodyAge,'',0);
    const delta=$('sportWeightDelta');delta.textContent='';delete delta.dataset.direction;if(present(r?.weight)&&present(prev?.weight)){const d=Number(r.weight)-Number(prev.weight);delta.textContent=(d<0?'▼ ':d>0?'▲ ':'')+value(d,'kg');delta.dataset.direction=d<0?'down':d>0?'up':'same';}
    const mUnit=r?api.metricUnit(r,'muscle'):'';const rest=present(r?.fat)&&present(r?.muscle)&&mUnit==='%'&&Number(r.fat)+Number(r.muscle)<=100?100-Number(r.fat)-Number(r.muscle):null;$('sportOther').textContent=value(rest,'%');$('sportOther').title='*Estimativa aritmética: 100% menos gordura e músculo, quando ambos estão disponíveis em porcentagem; não é medição separada.';
    $('sportFat').textContent=value(r?.fat,'%');
    $('sportMuscle').textContent=value(r?.muscle,r?api.metricUnit(r,'muscle'):'');
    $('sportVisceral').textContent=value(r?.visceral,r&&api.metricUnit(r,'visceral')==='cm²'?'cm²':'');
    $('sportRm').textContent=value(r?api.readingBasal(r):null,'',0);
    $('sportBmi').textContent=value(r?api.calcBmiValue(r.weight,api.profile(r).height):null);
    const count=r?['waist','hip','armLeft','armRight','thighLeft','thighRight'].filter(k=>r[k]>0).length:0;
    $('sportEstimate').textContent=r?'Medidas da pesagem · '+count+'/6':'Medidas da pesagem';
    draw();trend();goal(plan,r);
  }};
  $('sportPeriod').addEventListener('change',()=>{if(api)trend();});
  $('sportCanvas').addEventListener('click',event=>{
    const region=window.SportBody.regionAt(event.currentTarget,event.clientX,event.clientY);
    if(region && history.length){selectedTape=region;draw();}
  });
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-trend]');if(btn&&api){metric=btn.dataset.trend;trend();}
    const view=e.target.closest('[data-sport-view]');if(view&&api){viewMode=view.dataset.sportView;if(viewMode!=='front')selectedTape=null;draw();}
    if(e.target.closest('#sportView')&&api){viewMode={photo:'front',front:'side',side:'photo'}[viewMode];selectedTape=null;draw();}
    if(e.target.closest('#sportTapeToggle')&&api){
      if(!history.length){window.openNewWeighingModal();return;}
      selectedTape=selectedTape?null:(Object.keys(tapeNames).find(k=>history.at(-1)?.[k]>0)||'waist');
      if(viewMode==='side')viewMode='front';draw();
    }
    const tape=e.target.closest('[data-tape]');
    if(tape&&api){selectedTape=tape.dataset.tape;if(viewMode==='side')viewMode='front';draw();}
    if(e.target.closest('#sportTapeEdit')&&history.length)window.editReading(history.at(-1).id);
  });
})();
