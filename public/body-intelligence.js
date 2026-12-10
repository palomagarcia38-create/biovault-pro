(() => {
'use strict';
const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const fmt=(x,d=1)=>Number(x).toLocaleString('pt-BR',{minimumFractionDigits:d,maximumFractionDigits:d});
const signed=(x,u)=> (x>0?'+':x<0?'−':'')+fmt(Math.abs(x))+' '+u;
const source=r=>String(r?.equipment||'').trim().toLowerCase().replace(/\s+/g,' ');
const kind=r=>r?.muscleKind==='total'?'total':'skeletal';
const fatMass=r=>positive(r?.weight)&&positive(r?.fat)&&r.fat<=100?r.weight*r.fat/100:null;
const muscleMass=r=>positive(r?.muscle)?r.muscleUnit==='kg'?r.muscle:positive(r.weight)&&r.muscle<=100?r.weight*r.muscle/100:null:null;
const metrics=[
 ['weight','Peso','kg',r=>r.weight],['fat','Gordura','p.p.',r=>r.fat],
 ['fatKg','Gordura estimada','kg',fatMass],['muscleKg','Músculo estimado / informado','kg',muscleMass],
 ['waist','Cintura','cm',r=>r.waist],['hip','Quadril','cm',r=>r.hip],
 ['armLeft','Braço esquerdo','cm',r=>r.armLeft],['armRight','Braço direito','cm',r=>r.armRight],
 ['thighLeft','Coxa esquerda','cm',r=>r.thighLeft],['thighRight','Coxa direita','cm',r=>r.thighRight]];
function pair(a,b){
 if(!a||!b||a.id===b.id)return [];
 return metrics.flatMap(([key,label,unit,value])=>{
  const x=value(a),y=value(b);
  if(!positive(x)||!positive(y)||((key==='muscleKg')&&kind(a)!==kind(b)))return [];
  return [{key,label,unit,before:x,after:y,delta:y-x}];
 });
}
function summary(a,b){
 const rows=pair(a,b),get=k=>rows.find(x=>x.key===k);
 const changedDevice=!!(source(a)&&source(b)&&source(a)!==source(b));
 const f=get('fatKg'),m=get('muscleKg'),w=get('weight'),waist=get('waist');
 let title='Seus registros em perspectiva',message='Compare as medidas disponíveis nas duas datas. Dados ausentes não entram no cálculo.';
 if(!rows.length){title='Ainda não há medidas comparáveis';message='Registre outra medição com os mesmos indicadores para acompanhar a evolução.';}
 else if(changedDevice){title='Equipamentos diferentes';message='As diferenças podem refletir métodos de medição distintos, não apenas mudanças corporais.';}
 else if(f&&m&&f.delta<-.1&&m.delta>.1){title='Mudanças compatíveis com recomposição';message='Os registros sugerem menos gordura estimada e mais músculo. Confirme a tendência em novas avaliações semelhantes; bioimpedância não comprova mudança de tecido.';}
 else if(f&&f.delta<-.1){title='Gordura estimada em redução';message='A estimativa diminuiu entre as datas. Observe também as medidas e a tendência ao longo do tempo.';}
 else if(w&&Math.abs(w.delta)<.1&&waist&&Math.abs(waist.delta)>=.1){title='Peso semelhante, medidas diferentes';message='O peso isolado não explica toda a evolução corporal.';}
 else if(w){title=w.delta<-.1?'Peso registrado em redução':w.delta>.1?'Peso registrado em aumento':'Peso registrado semelhante';message='O peso pode variar por hidratação, alimentação e outros fatores; observe a tendência, sem interpretar um único registro como ganho ou perda de gordura.';}
 return {rows,title,message,changedDevice};
}
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const fields=[['water','Água (mL)',0,20000,1],['sleep','Sono (horas)',0,24,.1],['energy','Calorias registradas (kcal)',0,15000,1],['protein','Proteína (g)',0,1000,.1],['carbs','Carboidrato (g)',0,2000,.1],['fat','Gorduras (g)',0,1000,.1],['activity','Atividade (min)',0,1440,1]];
function validDay(date){if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;const d=new Date(date+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date;}
function validateDay(raw){if(!raw||typeof raw!=='object'||!validDay(raw.date))return null;const out={date:raw.date};for(const [k,,lo,hi] of fields){const v=raw[k];if(v==null||v==='')continue;if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)return null;out[k]=v;}for(const [k,max] of [['meals',3000],['cycle',80],['notes',2000]]){if(raw[k]==null||raw[k]==='')continue;if(typeof raw[k]!=='string'||raw[k].length>max)return null;out[k]=raw[k];}return out;}
const api={pair,summary,validateDay};
if(typeof module==='object'&&module.exports){module.exports=api;return;}
let scope='',rows=[],deps={},beforeId='',afterId='',angle=0,period='initial',journalDate='',days={},storageOK=true;
const $=id=>document.getElementById(id);
const today=()=>deps.localDate?.()||new Date().toLocaleDateString('en-CA');
function dayLabel(d){return deps.dateLabel?.(d)||d.split('-').reverse().join('/');}
const root=()=>$('biIntelligence');
function configure(key){if(scope===key)return;close();scope=key;rows=[];beforeId=afterId='';angle=0;period='initial';journalDate='';days={};storageOK=true;
 if(scope)try{const raw=JSON.parse(localStorage.getItem(scope+'__health_diary_v1')||'{}');if(!raw||Array.isArray(raw)||typeof raw!=='object')throw Error();for(const [d,value]of Object.entries(raw)){const item=validateDay(value);if(!item||item.date!==d)throw Error();days[d]=item;}}catch{storageOK=false;days={};}
}
function update(records,config){const key=config.scope||'';configure(key);deps=config;rows=Array.isArray(records)?records:[];if(!root())return;renderSummary();}
function selectedPair(){const b=rows.at(-1);if(!b)return [];const a=period==='previous'?rows.at(-2):rows[0];return [a,b];}
function renderSummary(){const [a,b]=selectedPair(),s=summary(a,b);const title=!b?'Sua evolução começa aqui':rows.length<2?'Registre sua próxima pesagem':s.title;
 $('biHeadline').textContent=title;$('biExplanation').textContent=!b||rows.length<2?'Adicione pelo menos duas medições para comparar resultados reais.':s.message;
 $('biDates').textContent=a&&b&&a.id!==b.id?dayLabel(a.date)+' → '+dayLabel(b.date):'Sem intervalo comparável';
 $('biStats').innerHTML=s.rows.filter(x=>['weight','fatKg','muscleKg','waist'].includes(x.key)).map(x=>'<div><span>'+esc(x.label)+'</span><strong>'+signed(x.delta,x.unit)+'</strong></div>').join('');
 $('biCompareOpen').disabled=rows.length<2;$('biDiaryOpen').disabled=!scope;
}
function show(which){const dialog=$('biDialog');if(!dialog)return;dialog.hidden=false;dialog.dataset.page=which;document.body.classList.add('bi-open');$('biDialogTitle').textContent=which==='compare'?'Evolução corporal 3D':'Meu diário de saúde';$('biComparePage').hidden=which!=='compare';$('biDiaryPage').hidden=which!=='diary';if(which==='compare'){beforeId=rows[0]?.id;afterId=rows.at(-1)?.id;angle=0;renderCompare();}else{journalDate=today();renderDiary();}$('biClose').focus();}
function close(){const dialog=$('biDialog');if(dialog){dialog.hidden=true;document.body.classList.remove('bi-open');$('biDiaryPage').hidden=true;$('biComparePage').hidden=true;const form=$('biDiaryForm');if(form)form.reset();$('biJournalHistory').replaceChildren();$('biCompareRows').replaceChildren();for(const id of ['biBodyBefore','biBodyAfter'])$(id).replaceChildren();}}
function mesh(svg,record,scaleHeight){svg.replaceChildren();const model=deps.geometry?.(record);if(!model){svg.setAttribute('viewBox','-90 0 180 235');const t=document.createElementNS('http://www.w3.org/2000/svg','text');t.setAttribute('x','0');t.setAttribute('y','110');t.setAttribute('text-anchor','middle');t.setAttribute('fill','#b3c1ce');t.setAttribute('font-size','9');t.textContent='Sem peso e altura na data';svg.append(t);return false;}
 const scale=206/scaleHeight,co=Math.cos(angle),si=Math.sin(angle);
 const project=(r,t)=>{const x=r.x+r.rx*Math.cos(t),z=r.rz*Math.sin(t);return [scale*(x*co+z*si),217-scale*r.y,z*co-x*si];};
 const faces=[];for(const segment of model.sections){const rings=segment.map(r=>Array.from({length:17},(_,i)=>project(r,i*Math.PI/8)));for(let i=0;i<rings.length-1;i++)for(let j=0;j<16;j++){const q=[rings[i][j],rings[i][j+1],rings[i+1][j+1],rings[i+1][j]];faces.push({d:q.reduce((n,p)=>n+p[2],0)/4,q,light:.35+.55*(.5+.5*Math.sin((j+.5)*Math.PI/8+angle))});}}
 svg.setAttribute('viewBox','-95 0 190 235');const ns='http://www.w3.org/2000/svg',fragment=document.createDocumentFragment();
 for(const f of faces.sort((a,b)=>a.d-b.d)){const p=document.createElementNS(ns,'path');p.setAttribute('d','M'+f.q.map(q=>q[0].toFixed(2)+','+q[1].toFixed(2)).join('L')+'Z');p.setAttribute('fill','rgb('+Math.round(100+100*f.light)+','+Math.round(80+100*f.light)+','+Math.round(25+95*f.light)+')');p.setAttribute('stroke','#ead28b');p.setAttribute('stroke-opacity','.28');p.setAttribute('stroke-width','.38');fragment.append(p);}
 svg.append(fragment);return true;
}
function renderCompare(){const a=rows.find(r=>r.id===beforeId),b=rows.find(r=>r.id===afterId);for(const [id,value]of [['biBefore',beforeId],['biAfter',afterId]]){const el=$(id);el.replaceChildren();for(const r of rows){const opt=document.createElement('option');opt.value=r.id;opt.textContent=dayLabel(r.date)+(positive(r.weight)?' · '+fmt(r.weight)+' kg':' · parcial');el.append(opt);}el.value=value;}
 const h=Math.max(1,...[a,b].map(r=>positive(r?.height)?r.height:0));
 mesh($('biBodyBefore'),a,h);mesh($('biBodyAfter'),b,h);
 const s=summary(a,b);$('biCompareMessage').textContent=s.changedDevice?'Atenção: equipamentos diferentes. ':'';$('biCompareMessage').textContent+=a&&b&&a.id===b.id?'Selecione duas pesagens diferentes.':'Somente medidas registradas nas datas; sem preenchimento artificial de valores.';
 $('biCompareRows').innerHTML=s.rows.map(x=>'<div><span>'+esc(x.label)+'</span><small>'+fmt(x.before)+' → '+fmt(x.after)+' </small><b>'+signed(x.delta,x.unit)+'</b></div>').join('')||'<p>Não há indicadores comparáveis neste intervalo.</p>';
}
function renderDiary(){const d=days[journalDate]||{};$('biDay').value=journalDate;$('biDay').max=today();const form=$('biDiaryForm');for(const [key]of fields)form.elements[key].value=d[key]??'';for(const key of ['meals','cycle','notes'])form.elements[key].value=d[key]??'';$('biDiaryStatus').textContent=!storageOK?'Dados locais ilegíveis; não serão substituídos.':!scope?'Entre em sua conta para registrar.':days[journalDate]?'Registro salvo neste aparelho.':'Preencha apenas o que desejar.';$('biSaveDay').disabled=!scope||!storageOK;
 const recent=Object.values(days).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,30);$('biJournalHistory').replaceChildren();for(const day of recent){const button=document.createElement('button');button.type='button';button.dataset.biDate=day.date;button.textContent=dayLabel(day.date)+ (day.water!=null?' · Água '+fmt(day.water,0)+' mL':'')+(day.sleep!=null?' · Sono '+fmt(day.sleep)+' h':'');$('biJournalHistory').append(button);}}
function saveDay(event){event.preventDefault();if(!scope||!storageOK)return;const form=$('biDiaryForm');if(!form.reportValidity())return;const raw={date:journalDate};for(const [key]of fields)if(form.elements[key].value!=='')raw[key]=Number(form.elements[key].value);for(const key of ['meals','cycle','notes'])raw[key]=form.elements[key].value.trim();const day=validateDay(raw);if(!day||day.date>today()){$('biDiaryStatus').textContent='Confira a data e os valores.';return;}if(Object.keys(day).length===1){$('biDiaryStatus').textContent='Informe pelo menos um campo.';return;}const next={...days,[journalDate]:day};try{localStorage.setItem(scope+'__health_diary_v1',JSON.stringify(next));days=next;renderDiary();$('biDiaryStatus').textContent='Registro salvo neste aparelho.';}catch{$('biDiaryStatus').textContent='Não foi possível salvar. Seus registros anteriores foram preservados.';}}
function init(){if(!root())return;$('biPeriod').addEventListener('change',e=>{period=e.target.value;renderSummary();});$('biCompareOpen').addEventListener('click',()=>show('compare'));$('biDiaryOpen').addEventListener('click',()=>show('diary'));$('biClose').addEventListener('click',close);$('biDialog').addEventListener('click',e=>{if(e.target===$('biDialog'))close();});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('biDialog').hidden)close();});$('biBefore').addEventListener('change',e=>{beforeId=e.target.value;renderCompare();});$('biAfter').addEventListener('change',e=>{afterId=e.target.value;renderCompare();});$('biRotate').addEventListener('input',e=>{angle=Number(e.target.value)*Math.PI/180;renderCompare();});$('biDay').addEventListener('change',e=>{if(validDay(e.target.value)&&e.target.value<=today()){journalDate=e.target.value;renderDiary();}});$('biDiaryForm').addEventListener('submit',saveDay);$('biJournalHistory').addEventListener('click',e=>{const d=e.target.closest('[data-bi-date]')?.dataset.biDate;if(d&&days[d]){journalDate=d;renderDiary();}});$('biExportDiary').addEventListener('click',()=>{if(scope&&storageOK)deps.download?.(JSON.stringify({format:'bioshape-health-diary',schema:1,days},null,2),'application/json','BIOSHAPE_diario_'+today()+'.json');});}
window.BioIntelligence={...api,update,close,configure};init();
})();