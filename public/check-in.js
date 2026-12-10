(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon=name=>'<i class="bio-icon bio-icon-'+name+'" aria-hidden="true"></i>';
  const format=(n,d=1)=>n.toLocaleString('pt-BR',{maximumFractionDigits:d});
  const shortDate=d=>new Date(d+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}).replace(/ de |, /g,' ').replaceAll('.','');
  const fields={
    mWeight:['Quanto você pesa hoje?','kg','Peso'],
    mFat:['Qual foi o percentual de gordura?','%','Gordura corporal'],
    mMuscle:['Qual foi a medida de músculo?','%','Músculo'],
    mVisc:['Qual foi o resultado de gordura visceral?','nível','Gordura visceral'],
    mBodyAge:['Qual foi a idade corporal indicada?','anos','Idade corporal'],
    mRm:['Qual foi o metabolismo basal indicado?','kcal/dia','Metabolismo basal'],
    mWaist:['Qual foi a medida da cintura?','cm','Cintura'],
    mHip:['Qual foi a medida do quadril?','cm','Quadril'],
    mArmLeft:['Qual foi a medida do braço esquerdo?','cm','Braço esquerdo'],
    mArmRight:['Qual foi a medida do braço direito?','cm','Braço direito'],
    mThighLeft:['Qual foi a medida da coxa esquerda?','cm','Coxa esquerda'],
    mThighRight:['Qual foi a medida da coxa direita?','cm','Coxa direita']
  };
  let api,screen=null,field='mWeight',buffer='',parent='choices',opener,rows=[],scope,indicator='weight',inKg=false,selected=null,expanded=false,submitting=false;
  const flow=()=>$('bioCheckIn'), card=()=>$('bioCheckCard'), evo=()=>$('bioEvolution');
  const recordField=id=>$(id).value;
  const unitOf=id=>id==='mMuscle'&&$('mMuscleUnit').value==='kg'?'kg':id==='mVisc'&&$('mVisceralUnit').value==='cm2'?'cm²':fields[id][1];
  const tapeFields=['mWaist','mHip','mArmLeft','mArmRight','mThighLeft','mThighRight'];
  const filled=()=>Object.keys(fields).filter(recordField);
  function hide(restore=false) {
    flow().hidden=true; $('newWeighingModal').inert=false; screen=null; $('newWeighingModal').classList.remove('bio-form-behind');
    if(restore)opener?.focus?.({preventScroll:true});
  }
  function close() {
    if(!screen||api.isSaving())return;
    api.closeNewWeighingModal();
  }
  function start() {
    if(api.isSaving())return;
    opener=document.activeElement;api.openNewWeighingModal();
    $('newWeighingModal').inert=true;$('newWeighingModal').classList.add('bio-form-behind');
    flow().hidden=false;
    showField('mWeight','choices');
  }
  function showField(id,from) {
    field=id;parent=from;buffer=recordField(id).replace('.',',');screen='number';renderFlow();
  }
  function dateChip() {
    const d=$('mDate').value;
    return '<div class="bio-date-wrap"><label class="bio-date">'+icon('calendar')+'<span id="bioDateLabel">'+esc((d===api.localDate()?'Hoje · ':'')+shortDate(d))+'</span><input id="bioDate" type="date" aria-label="Data da pesagem" value="'+esc(d)+'"></label></div>';
  }
  function btn(action,text,cls,attrs='') {return '<button type="button" class="'+cls+'" data-bio="'+action+'" '+attrs+'>'+text+'</button>';}
  function renderFlow() {
    const main=screen==='number'&&field==='mWeight';
    flow().classList.toggle('bio-full',!main);
    const header=(main?'<div class="bio-grip"></div>':'')+'<header class="bio-header">'+(!main?btn('back',icon('chevron-left'),'bio-back','aria-label="Voltar"'):'')+'<h2 tabindex="-1">Nova pesagem</h2>'+btn('close',icon('xmark'),'bio-dismiss','aria-label="Fechar pesagem"')+'</header>'+dateChip();
    let content='';
    if(screen==='number') {
      const keys=['1','2','3','4','5','6','7','8','9',',','0','del'];
      content='<h3 class="bio-question">'+fields[field][0]+'</h3>'+
        (field==='mMuscle'?'<label class="bio-note">Unidade <select id="bioMuscleUnit"><option value="percent">Percentual (%)</option><option value="kg">Quilos (kg)</option></select></label>':'')+
        (field==='mVisc'?'<label class="bio-note">Unidade <select id="bioVisceralUnit"><option value="index">Índice / nível</option><option value="cm2">Área estimada (cm²)</option></select></label>':'')+
        '<div class="bio-number"><output id="bioNumber" aria-live="polite">'+esc(buffer||'—')+'</output><span id="bioUnit">'+unitOf(field)+'</span></div><div class="bio-keys" aria-label="Teclado numérico">'+keys.map(k=>btn('key:'+k,k==='del'?icon('delete-left'):k,'','aria-label="'+(k==='del'?'Apagar':k===','?'Vírgula':k)+'"')).join('')+'</div><p class="bio-message" role="status"></p>'+
        btn('continue',main?'Continuar':'Confirmar','bio-primary')+btn('skip','Hoje não','bio-skip');
    }
    if(screen==='choices'||screen==='tape') {
      const count=filled().length, weightOnly=count===1&&recordField('mWeight');
      const actions=(count?btn('save',weightOnly?'Salvar só o peso':'Salvar pesagem','bio-primary'):btn('save','Salvar pesagem','bio-primary','disabled'));
      if(screen==='choices'){
        const choice=(key,fa,title,subtitle)=>btn(key,icon(fa)+'<span>'+title+(subtitle?'<small>'+esc(subtitle)+'</small>':'')+'</span>','bio-big-choice');
        const tapeCount=filled().filter(id=>tapeFields.includes(id)).length;
        content='<h3 class="bio-question">O que você mediu hoje?</h3><div class="bio-choice-stack">'+
          choice('field:mFat','percent','Gordura corporal',recordField('mFat')?recordField('mFat').replace('.',',')+' %':'')+
          choice('field:mMuscle','hand-fist','Músculo',recordField('mMuscle')?recordField('mMuscle').replace('.',',')+' '+unitOf('mMuscle'):'')+
          choice('field:mVisc','percent','Gordura visceral',recordField('mVisc')?recordField('mVisc').replace('.',',')+' '+unitOf('mVisc'):'')+
          choice('field:mBodyAge','calendar','Idade corporal',recordField('mBodyAge')?recordField('mBodyAge')+' anos':'')+
          choice('field:mRm','percent','Metabolismo basal',recordField('mRm')?recordField('mRm')+' kcal/dia':'')+
          choice('tape','ruler-horizontal','Medidas com fita',tapeCount?tapeCount+' registrada'+(tapeCount===1?'':'s'):'')+
          '</div>'+btn('advanced','Outros resultados e editar perfil (idade real, altura, sexo)','bio-extra');
      }else{
        content='<h3 class="bio-question">Qual região você mediu?</h3><canvas id="bioTapeBody" aria-label="Figura ilustrativa para selecionar a região; use também os botões abaixo"></canvas><div class="bio-fields">'+Object.entries(fields).filter(([id])=>tapeFields.includes(id)).map(([id,f])=>btn('field:'+id,f[2]+(recordField(id)?'<br>'+esc(recordField(id).replace('.',','))+' cm':''),'')).join('')+'</div>'+btn('choose','Voltar aos resultados','bio-skip');
      }
      content+='<div class="bio-actions"><p class="bio-message" role="status"></p>'+actions+'</div>';
    }
    card().innerHTML=header+content;
    if(field==='mMuscle'&&$('bioMuscleUnit'))$('bioMuscleUnit').value=$('mMuscleUnit').value;
    if($('bioVisceralUnit'))$('bioVisceralUnit').value=$('mVisceralUnit').value;
    if(screen==='tape'){
      const canvas=$('bioTapeBody');
      const taps={waist:'mWaist',hip:'mHip',armLeft:'mArmLeft',armRight:'mArmRight',thighLeft:'mThighLeft',thighRight:'mThighRight'};
      void window.SportBody?.draw(canvas,rows.at(-1)||{},false,null,'neutral');
      canvas.addEventListener('click',event=>{const key=window.SportBody?.regionAt(canvas,event.clientX,event.clientY);if(taps[key])showField(taps[key],'tape');});
    }
    card().scrollTop=0; card().querySelector('h2').focus({preventScroll:true});
  }
  function choose(next='choices'){screen=next;renderFlow();}
  function handleKey(k) {
    if(k==='del')buffer=buffer.slice(0,-1);
    else if(k===','&&!buffer.includes(','))buffer=(buffer||'0')+',';
    else if(/^\d$/.test(k)&&buffer.length<7&&(!buffer.includes(',')||buffer.split(',')[1].length<1))buffer=(buffer==='0'?'':buffer)+k;
    $('bioNumber').textContent=buffer||'—'; card().querySelector('.bio-message').textContent='';
  }
  function advance(skip=false) {
    const input=$(field);
    if(skip){input.value='';choose(parent);return;}
    if(!buffer||buffer.endsWith(',')){card().querySelector('.bio-message').textContent='Digite um valor ou toque em Hoje não.';return;}
    const saved=input.value;input.value=buffer.replace(',','.');
    if(!input.checkValidity()||!input.value){input.value=saved;card().querySelector('.bio-message').textContent='Confira se o valor está entre '+input.min+' e '+input.max+' '+unitOf(field)+'.';return;}
    api.autoCalcModalBmi();choose(parent);
  }
  function advanced(extra=false) {
    hide();
    if(extra)$('weighingExtraDetails').open=true;
    $('weighingModalTitle').focus({preventScroll:true});
  }
  async function save() {
    if(submitting||api.isSaving())return;
    if(!$('weighingForm').checkValidity()){advanced();await api.saveWeighing({preventDefault(){}});return;}
    submitting=true;
    const button=card().querySelector('.bio-primary');
    if(button){button.disabled=true;button.textContent='Salvando…';}
    try{
      await api.saveWeighing({preventDefault(){}});
      if($('newWeighingModal').classList.contains('hidden'))hide(!document.querySelector('#goalPlanModal:not(.hidden)'));
      else {renderFlow();card().querySelector('.bio-message').textContent=$('saveStatus').textContent;}
    } finally{submitting=false;}
  }
  function closeEvolution() {
    evo().hidden=true;document.body.classList.remove('bio-evo-open');
  }
  function showEvolution() {
    evo().hidden=false;document.body.classList.add('bio-evo-open');renderEvolution(true);
  }
  function setHistory(next,nextScope) {
    rows=next;
    if(scope!==nextScope){scope=nextScope;indicator='weight';inKg=false;selected=null;expanded=false;}
    if(!rows.some(r=>r.id===selected))selected=null;
    if(!evo().hidden)renderEvolution();
  }
  function statUnit(d,record){
    if(['muscle','visceral'].includes(d.key)&&record)return api.metricUnit(record,d.key);
    return d.key==='whr'?'':d.unit;
  }
  function renderEvolution(enter=false) {
    const def=api.progressDefinitions.find(x=>x.key===(inKg?indicator+'Kg':indicator))||api.progressDefinitions[0];
    const i=rows.findIndex(r=>r.id===selected);
    let dataRows=rows;
    if(indicator==='muscle'&&!inKg)dataRows=rows.filter(r=>api.muscleUnit(r)==='percent');
    const included=i<0?dataRows:dataRows.filter(r=>rows.indexOf(r)<=i);
    const {current,previous,first,series}=api.progressValues(included,def);
    const full=api.progressValues(dataRows,def);
    const fullSeries=full.series||[];
    const points=current&&!fullSeries.some(p=>p.record.id===current.record.id)?series||[]:fullSeries;
    const u=statUnit(def,current?.record);
    const digits=def.key==='visceral'&&current&&api.visceralUnit(current.record)==='cm2'?1:(def.digits??1);
    const mass=inKg&&(indicator==='fat'||(current&&api.muscleUnit(current.record)!=='kg'));
    const row=(label,v)=>{
      const diff=v?Number((current.value-v.value).toFixed(digits)):NaN;
      const delta=Number.isFinite(diff)?(diff===0?'Sem mudança':(diff<0?'−':'+')+format(Math.abs(diff),digits)+(u?' '+(u==='%'?'p.p.':u):'')):'—';
      return '<div class="bio-comparison"><div>'+label+'<time>'+esc(v?shortDate(v.record.date):'Sem referência')+'</time></div><b>'+delta+'</b></div>';
    };
    const tabs=[['weight','Peso'],['fat','Gordura'],['muscle','Músculo']].map(([key,name])=>btn('metric:'+key,name,'bio-chip','aria-pressed="'+(indicator===key)+'"')).join('');
    const extra=api.progressDefinitions.filter(d=>!['weight','muscle','fat','fatKg','muscleKg'].includes(d.key));
    const more=btn('more',icon('ellipsis'),'bio-chip bio-dots','aria-label="Outros indicadores e datas" aria-expanded="'+expanded+'" aria-pressed="'+!['weight','fat','muscle'].includes(indicator)+'"');
    const menu='<div class="bio-menu" '+(expanded?'':'hidden')+'><label>Outros indicadores<select id="bioOther"><option value="">Escolher</option>'+extra.map(d=>'<option value="'+d.key+'" '+(d.key===indicator?'selected':'')+'>'+esc(d.label)+'</option>').join('')+'</select></label><label>Data da pesagem<select id="bioReading"><option value="">Mais recente</option>'+[...rows].reverse().map(r=>'<option value="'+esc(r.id)+'" '+(r.id===selected?'selected':'')+'>'+esc(api.dateLabel(r.date))+'</option>').join('')+'</select></label>'+btn('longcharts','Gráficos detalhados','bio-chip')+'</div>';
    const toggle=['fat','muscle'].includes(indicator)?'<div class="bio-unit-set" aria-label="Unidade">'+btn('unit:percent','%','bio-chip','aria-pressed="'+!inKg+'"')+btn('unit:kg','kg','bio-chip','aria-pressed="'+inKg+'"')+'</div>':'';
    const dates=points.length<=3?points:[points[0],points[Math.floor(points.length/2)],points.at(-1)];
    const charts=points.length?'<div class="bio-chart-wrap">'+chartMarkup(points,current)+'<div class="bio-point-controls">'+dates.map((p,n)=>btn('point:'+points.indexOf(p),esc(shortDate(p.record.date)),'','data-position="'+n+'"')).join('')+'</div></div>':'';
    evo().innerHTML='<div class="bio-evo-inner"><h2 tabindex="-1">Minha evolução</h2><div class="bio-filters" aria-label="Indicador">'+tabs+more+'</div>'+menu+
      (!['weight','fat','muscle'].includes(indicator)?'<p class="bio-note">'+esc(def.label)+'</p>':'')+
      '<div class="bio-evo-date"><div class="bio-date-current">'+esc(current?shortDate(current.record.date)+' '+current.record.date.slice(0,4):'Sem medida nesta unidade')+'</div>'+toggle+'</div>'+
      '<div class="bio-current" aria-live="polite"><strong>'+(current?(mass?'≈ ':'')+format(current.value,digits):'—')+'</strong><span>'+esc(u)+'</span></div>'+row('Desde a anterior',previous)+row('Desde o início',first)+charts+'</div>';
    if(points.length)bindChart(points,current);
    if(enter)evo().querySelector('h2').focus({preventScroll:true});
    evo()._points=points;
  }
  function chartMarkup(points,current) {
    const w=360,h=125, vals=points.map(p=>p.value);
    const max=Math.max(...vals),min=Math.min(...vals),span=Math.max(max-min,Math.abs(max)*.035,.02);
    const pxy=points.map((p,j)=>[points.length>1?20+j*320/(points.length-1):w/2,66+(max-p.value)/span*54-(max-min)/span*27]);
    return '<svg id="bioChart" viewBox="0 0 360 125" tabindex="0" role="img" aria-label="Gráfico de evolução. Use os botões de data ou toque nos pontos."><path d="M0 124H360" stroke="#515963"/><polyline points="'+pxy.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="#a6ddef" stroke-width="2"/>'+pxy.map(([x,y],j)=>'<circle cx="'+x+'" cy="'+y+'" r="'+(selected&&points[j].record.id===current?.record.id?6.5:5)+'" fill="#a6ddef"/>').join('')+'</svg>';
  }
  function bindChart(points,current) {
    const graph=$('bioChart');
    graph.addEventListener('click',event=>{
      const b=graph.getBoundingClientRect();
      const svgX=(event.clientX-b.left-b.width/2)/Math.min(b.width/360,b.height/125)+180;
      const j=Math.max(0,Math.min(points.length-1,Math.round((svgX-20)/320*(points.length-1))));
      selected=points[j].record.id;renderEvolution();
    });
    graph.addEventListener('keydown',event=>{
      if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
      event.preventDefault();
      const pos=points.findIndex(p=>p.record.id===current?.record.id);
      selected=points[Math.max(0,Math.min(points.length-1,pos+(event.key==='ArrowLeft'?-1:1)))].record.id;renderEvolution();$('bioChart')?.focus();
    });
  }
  function init(config) {
    api=config;
    flow().addEventListener('click',event=>{
      const a=event.target.closest('[data-bio]')?.dataset.bio;if(!a||submitting)return;
      const [k,v]=a.split(':');
      if(k==='key')handleKey(v);
      if(k==='continue')advance();
      if(k==='skip')advance(true);
      if(k==='close')close();
      if(k==='back'){if(screen==='number')choose(parent);else if(screen==='tape')choose();else showField('mWeight','choices');}
      if(k==='field')showField(v,screen);
      if(k==='choose'||k==='tape')choose(k==='tape'?'tape':'choices');
      if(k==='advanced')advanced(true);
      if(k==='save')void save();
    });
    flow().addEventListener('change',event=>{
      if(event.target.id==='bioDate'&&event.target.value){$('mDate').value=event.target.value;$('bioDateLabel').textContent=($('mDate').value===api.localDate()?'Hoje · ':'')+shortDate($('mDate').value);}
      if(event.target.id==='bioVisceralUnit'){$('mVisceralUnit').value=event.target.value;api.updateMeasurementSourceForm();$('bioUnit').textContent=unitOf(field);}
      if(event.target.id==='bioMuscleUnit'){$('mMuscleUnit').value=event.target.value;api.updateMeasurementSourceForm();$('bioUnit').textContent=unitOf(field);}
    });
    flow().addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.stopPropagation();close();return;}
      if(event.key==='Tab'){
        const nodes=[...card().querySelectorAll('button,input,select')].filter(n=>!n.disabled&&n.getClientRects().length);
        if(event.shiftKey&&document.activeElement===nodes[0]){event.preventDefault();nodes.at(-1)?.focus();}
        if(!event.shiftKey&&document.activeElement===nodes.at(-1)){event.preventDefault();nodes[0]?.focus();}
      }
      if(screen!=='number'||['INPUT','SELECT'].includes(event.target.tagName))return;
      if(/^[0-9,.]$/.test(event.key)||event.key==='Backspace'){event.preventDefault();handleKey(event.key==='Backspace'?'del':event.key==='.'?',':event.key);}
    });
    evo().addEventListener('click',event=>{
      const a=event.target.closest('[data-bio]')?.dataset.bio;if(!a)return;
      const [k,v]=a.split(':');
      if(k==='metric'){indicator=v;inKg=false;if(v==='muscle'&&!rows.some(r=>api.muscleUnit(r)==='percent'&&Number(r.muscle)>0)&&rows.some(r=>Number(r.muscle)>0))inKg=true;}
      if(k==='unit')inKg=v==='kg';
      if(k==='more')expanded=!expanded;
      if(k==='longcharts'){closeEvolution();api.openQuickPanel('chart');return;}
      if(k==='point')selected=evo()._points[Number(v)]?.record.id||null;
      renderEvolution();
      evo().querySelector('[data-bio="'+a+'"]')?.focus({preventScroll:true});
    });
    evo().addEventListener('change',event=>{
      if(event.target.id==='bioOther'&&event.target.value){indicator=event.target.value;inKg=false;}
      if(event.target.id==='bioReading')selected=event.target.value||null;
      renderEvolution();
      $(event.target.id)?.focus({preventScroll:true});
    });
    window.addEventListener('resize',()=>{if(!evo().hidden)renderEvolution();});
  }
  window.BioCheckIn={init,start,close,resetFlow:()=>{if(screen)hide(true);},showEvolution,closeEvolution,setHistory};
})();
