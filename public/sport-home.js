(() => {
  const $=id=>document.getElementById(id);
  let history=[],api,metric='weight',profileView=false,planState={};
  const present=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
  const value=(v,unit='',digits=1)=>present(v)?Number(v).toLocaleString('pt-BR',{maximumFractionDigits:digits})+(unit?' '+unit:''):'—';
  function trend(){
    const latest=history.at(-1),host=$('sportTrend');
    const days=Number($('sportPeriod').value), cutoff=Date.parse(latest?.date)-days*86400000;
    const reference=api.sources[metric];
    const list=history.filter(r=>present(r[metric])&&reference&&api.comparableMetric(reference,r,metric)&&(!days||Date.parse(r.date)>=cutoff));
    document.querySelectorAll('[data-trend]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.trend===metric)));
    if(!list.length){host.textContent='A evolução aparece quando você registrar este indicador.';return;}
    const unit=api.metricUnit(reference,metric),start=Date.parse(list[0].date),end=Date.parse(list.at(-1).date);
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
      tapeNames[selectedTape]+' · '+value(record[selectedTape],'cm')+' · '+api.dateLabel(api.sources[selectedTape].date)+'.':
      tapeNames[selectedTape]+' sem medida registrada. A forma exibida é estimada.';
  }
  function modelRecord(){
    const latest=history.at(-1);
    if(!latest)return null;
    const model={...latest};
    for(const key of ['weight','height','fat','muscle','visceral',...Object.keys(tapeNames)]){
      const source=api.sources[key];
      if(source)model[key]=source[key];
    }
    for(const [key,fields] of [['muscle',['muscleKind','muscleUnit']],['visceral',['visceralUnit']]]){
      for(const field of fields)model[field]=api.sources[key]?.[field];
    }
    return model;
  }
  function stamp(id,source,latest){
    const element=$(id),parent=element.parentElement;
    let date=parent.querySelector('.metric-measured-date');
    if(!source||source.id===latest?.id){date?.remove();return;}
    if(!date){date=document.createElement('small');date.className='metric-measured-date';parent.append(date);}
    date.textContent=api.dateLabel(source.date);
  }
  function draw(){
    const r=modelRecord(),canvas=$('sportCanvas');
    const model=r?{...r,height:api.profile(r).height,sex:api.profile(r).sex}:r;
    window.SportBody.draw(canvas,model,profileView,selectedTape,r&&api.hologramTone?api.hologramTone(r):'neutral');
    updateTape(r);
    document.querySelectorAll('[data-sport-view]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.sportView==='side')===profileView)));
    $('sportView').querySelector('span').textContent=profileView?'Perfil corporal':'Vista corporal';
    $('sportBodyEmpty').textContent=model?.height&&model?.weight?'':'Adicione peso e altura para ver seu modelo.';
  }
  window.SportHome={goal,update(rows,plan,helpers){
    history=rows;api=helpers;planState=plan||{};const r=rows.at(-1);
    const identity=JSON.stringify([api.scope,r?.id,r?.personId,r?.date]);
    if(identity!==lastIdentity){selectedTape=null;profileView=false;lastIdentity=identity;}
    const src=helpers.sources,weights=rows.filter(x=>Number(x.weight)>0);
    $('sportAge').textContent=value(src.bodyAge?.bodyAge,'',0);
    const delta=$('sportWeightDelta');delta.textContent='';delete delta.dataset.direction;
    if(weights.length>=2){
      const d=Number(src.weight.weight)-Number(weights.at(-2).weight);
      delta.textContent=(d<0?'▼ ':d>0?'▲ ':'')+value(d,'kg');delta.dataset.direction=d<0?'down':d>0?'up':'same';
    }
    const pair=src.remainder;
    $('sportOther').textContent=value(pair?100-Number(pair.fat)-Number(pair.muscle):null,'%');
    $('sportOther').title='Estimativa com gordura e músculo medidos juntos em porcentagem.';
    $('sportFat').textContent=value(src.fat?.fat,'%');
    $('sportMuscle').textContent=value(src.muscle?.muscle,src.muscle?api.metricUnit(src.muscle,'muscle'):'');
    $('sportVisceral').textContent=value(src.visceral?.visceral,src.visceral&&api.metricUnit(src.visceral,'visceral')==='cm²'?'cm²':'');
    $('sportRm').textContent=value(src.rm?api.readingBasal(src.rm):null,'',0);
    $('sportBmi').textContent=value(src.bmi?api.calcBmiValue(src.bmi.weight,api.profile(src.bmi).height):null);
    for(const [id,key] of Object.entries({homeWeight:'weight',sportAge:'bodyAge',sportFat:'fat',sportMuscle:'muscle',sportVisceral:'visceral',sportRm:'rm',sportBmi:'bmi',sportOther:'remainder'}))stamp(id,src[key],r);
    const count=Object.keys(tapeNames).filter(k=>src[k]).length;
    $('sportEstimate').textContent=r?'Proporções estimadas · '+count+'/6 medidas':'Medidas do modelo';
    draw();trend();goal(plan,src.weight);
  }};
  $('sportPeriod').addEventListener('change',()=>{if(api)trend();});
  $('sportCanvas').addEventListener('click',event=>{
    const region=window.SportBody.regionAt(event.currentTarget,event.clientX,event.clientY);
    if(region && history.length){selectedTape=region;draw();}
  });
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-trend]');if(btn&&api){metric=btn.dataset.trend;trend();}
    const view=e.target.closest('[data-sport-view]');if(view&&api){profileView=view.dataset.sportView==='side';if(profileView)selectedTape=null;draw();}
    if(e.target.closest('#sportView')&&api){profileView=!profileView;selectedTape=null;draw();}
    if(e.target.closest('#sportTapeToggle')&&api){
      if(!history.length){window.openNewWeighingModal();return;}
      selectedTape=selectedTape?null:(Object.keys(tapeNames).find(k=>api.sources[k])||'waist');
      profileView=false;draw();
    }
    const tape=e.target.closest('[data-tape]');
    if(tape&&api){selectedTape=tape.dataset.tape;profileView=false;draw();}
    if(e.target.closest('#sportTapeEdit')&&history.length)window.editReading((api.sources[selectedTape]||history.at(-1)).id);
  });
})();
