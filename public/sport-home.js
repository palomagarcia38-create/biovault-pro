(() => {
  const $=id=>document.getElementById(id);
  let history=[],api,metric='weight',profileView=false;
  const present=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
  const value=(v,unit='',digits=1)=>present(v)?Number(v).toLocaleString('pt-BR',{maximumFractionDigits:digits})+(unit?' '+unit:''):'—';
  function trend(){
    const latest=history.at(-1),host=$('sportTrend');
    const list=history.filter(r=>present(r[metric])&&api.comparableMetric(latest,r,metric));
    document.querySelectorAll('[data-trend]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.trend===metric)));
    if(!list.length){host.textContent='A evolução aparece quando você registrar este indicador.';return;}
    const unit=api.metricUnit(latest,metric),start=Date.parse(list[0].date),end=Date.parse(list.at(-1).date);
    const vals=list.map(r=>Number(r[metric])),min=Math.min(...vals),max=Math.max(...vals),margin=Math.max((max-min)*.25,unit==='kg'?1:.5);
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
    const p=$('sportGoalProgress');p.hidden=true;$('sportGoalValue').textContent='';
    $('sportGoalTitle').textContent=configured?api.objectives[plan.objective]:'Definir minha meta';
    if(!configured||!present(target))return;
    $('sportGoalTitle').textContent='Meta de peso · '+value(target,'kg');
    const result=api.goalMetricProgress(plan.baseline?.weight,r?.weight,target);
    if(result.available){p.hidden=false;p.value=result.progress;$('sportGoalValue').textContent=Math.round(result.progress)+'%';}
  }
  function draw(){
    const r=history.at(-1),canvas=$('sportCanvas');
    window.SportBody.draw(canvas,r,profileView);
    $('sportView').querySelector('span').textContent=profileView?'Perfil':'Vista 3D';
    $('sportBodyEmpty').textContent=r?.height?'':'Adicione peso e altura para ver seu modelo.';
  }
  window.SportHome={goal,update(rows,plan,helpers){
    history=rows;api=helpers;const r=rows.at(-1);
    $('sportFat').textContent=value(r?.fat,'%');
    $('sportMuscle').textContent=value(r?.muscle,r?api.metricUnit(r,'muscle'):'');
    $('sportVisceral').textContent=value(r?.visceral,r&&api.metricUnit(r,'visceral')==='cm²'?'cm²':'');
    $('sportRm').textContent=value(r?api.readingBasal(r):null,'',0);
    $('sportBmi').textContent=value(r?api.calcBmiValue(r.weight,api.profile(r).height):null);
    const count=r?['waist','hip','armLeft','armRight','thighLeft','thighRight'].filter(k=>r[k]>0).length:0;
    $('sportEstimate').textContent=r?'Modelo estimado · '+count+'/6 medidas':'';
    draw();trend();goal(plan,r);
  }};
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-trend]');if(btn&&api){metric=btn.dataset.trend;trend();}
    if(e.target.closest('#sportView')){profileView=!profileView;draw();}
  });
})();
