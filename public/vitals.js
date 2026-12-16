(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  let scope=null, chart=null, kind='bp', period=30, dialog=null;
  const prefix='bioshape_vitals_v1_';
  function key(){return scope===null?null:prefix+scope;}
  function read(){
    const k=key();if(!k)return [];
    const raw=localStorage.getItem(k);if(raw===null)return [];
    const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Histórico inválido');
    return rows;
  }
  function configure({uid,local}={}){
    close();scope=uid?'uid_'+uid:local?'device':null;
    if($('vitalsOpen'))$('vitalsOpen').hidden=scope===null;
  }
  function close(){if(dialog?.open)dialog.close();if(chart){chart.destroy();chart=null;}if(dialog){$('vitalsHistory').replaceChildren();$('vitalsForm').reset();$('vitalsStatus').textContent='';}}
  function localNow(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
  function typeChange(){
    kind=$('vitalsKind').value;
    $('vitalsBpFields').hidden=kind!=='bp';$('vitalsGlucoseFields').hidden=kind!=='glucose';
    for(const id of ['vitalsSys','vitalsDia'])$(id).required=kind==='bp';
    $('vitalsSugar').required=kind==='glucose';
    render();
  }
  function field(id){return $(id).value===''?null:Number($(id).value);}
  function range(v,min,max){return Number.isFinite(v)&&v>=min&&v<=max;}
  function save(e){
    e.preventDefault();const k=key();if(!k)return;
    const time=$('vitalsDate').value, timestamp=new Date(time).getTime();
    if(!Number.isFinite(timestamp)||timestamp>Date.now()+60000){$('vitalsStatus').textContent='Confira a data e a hora.';return;}
    const row={id:crypto.randomUUID(),kind,time:new Date(timestamp).toISOString(),notes:$('vitalsNotes').value.trim().slice(0,300)};
    if(kind==='bp'){
      row.sys=field('vitalsSys');row.dia=field('vitalsDia');row.pulse=field('vitalsPulse');
      if(!range(row.sys,20,350)||!range(row.dia,10,250)||row.dia>row.sys||(row.pulse!==null&&!range(row.pulse,10,300))){$('vitalsStatus').textContent='Confira os valores e as unidades digitadas.';return;}
    }else{
      row.sugar=field('vitalsSugar');row.context=$('vitalsContext').value;
      if(!range(row.sugar,1,1500)){ $('vitalsStatus').textContent='Confira a glicemia em mg/dL.';return;}
    }
    try{const rows=read();rows.push(row);localStorage.setItem(k,JSON.stringify(rows));$('vitalsForm').reset();$('vitalsKind').value=kind;$('vitalsDate').value=localNow();$('vitalsStatus').textContent='Registro salvo neste aparelho.';render();}
    catch(e){$('vitalsStatus').textContent='Não foi possível salvar. Seu histórico anterior foi preservado.';}
  }
  function render(){
    if(!dialog?.open)return;
    let rows;try{rows=read().filter(r=>r&&r.kind===kind&&Number.isFinite(Date.parse(r.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));}catch(e){$('vitalsStatus').textContent='Não foi possível ler o histórico; nenhum dado foi apagado.';return;}
    const latest=rows.at(-1);
    $('vitalsLatest').textContent=latest?(kind==='bp'?latest.sys+'/'+latest.dia+' mmHg':latest.sugar+' mg/dL'):'Sem registros';
    $('vitalsLatestDate').textContent=latest?new Date(latest.time).toLocaleString('pt-BR'):'Adicione sua primeira medição.';
    const subset=rows.filter(r=>period===0||Date.parse(r.time)>=Date.now()-period*86400000);
    if(chart){chart.destroy();chart=null;}
    if(window.Chart&&subset.length){
      const datasets=kind==='bp'?[{label:'Sistólica',data:subset.map(r=>r.sys),borderColor:'#38bdf8',tension:.2},{label:'Diastólica',data:subset.map(r=>r.dia),borderColor:'#a78bfa',tension:.2}]:[{label:'Glicemia (mg/dL)',data:subset.map(r=>r.sugar),borderColor:'#34d399',tension:.2}];
      chart=new Chart($('vitalsChart'),{type:'line',data:{labels:subset.map(r=>new Date(r.time).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})),datasets},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{labels:{color:'#e2e8f0'}}},scales:{x:{ticks:{color:'#94a3b8',maxTicksLimit:5}},y:{ticks:{color:'#94a3b8'}}}}});
    }
    const list=$('vitalsHistory');list.replaceChildren();
    $('vitalsCount').textContent=subset.length+' registro(s) no período';
    for(const r of subset.slice().reverse()){
      const el=document.createElement('article');el.className='vitals-entry';
      const title=document.createElement('strong');title.textContent=kind==='bp'?r.sys+'/'+r.dia+' mmHg'+(r.pulse==null?'':' · '+r.pulse+' bpm'):r.sugar+' mg/dL · '+r.context;
      const sub=document.createElement('small');sub.textContent=new Date(r.time).toLocaleString('pt-BR')+(r.notes?' · '+r.notes:'');
      el.append(title,sub);list.append(el);
    }
  }
  function open(){
    if(!key())return;
    $('vitalsForm').reset();$('vitalsKind').value=kind;$('vitalsDate').value=localNow();$('vitalsStatus').textContent='';
    if(!dialog.open)dialog.showModal();typeChange();
  }
  function init(){
    if(dialog)return;
    dialog=document.createElement('dialog');dialog.id='vitalsDialog';
    dialog.innerHTML=`<div class="vitals-wrap"><header><div><small>BIOSHAPE · Saúde</small><h2>Pressão e glicemia</h2></div><button type="button" id="vitalsClose" aria-label="Fechar">✕</button></header>
    <p class="vitals-muted">Registros manuais, separados por conta e salvos somente neste aparelho. Não substituem avaliação clínica.</p>
    <label>Indicador<select id="vitalsKind"><option value="bp">Pressão arterial</option><option value="glucose">Glicemia</option></select></label>
    <section class="vitals-card"><small>Última medição</small><b id="vitalsLatest">—</b><small id="vitalsLatestDate"></small></section>
    <form id="vitalsForm"><h3>Nova medição</h3><label>Data e hora<input id="vitalsDate" type="datetime-local" required></label>
    <div id="vitalsBpFields"><div class="vitals-two"><label>Sistólica (mmHg)<input id="vitalsSys" type="number" inputmode="numeric" min="20" max="350" step="1" placeholder="120"></label><label>Diastólica (mmHg)<input id="vitalsDia" type="number" inputmode="numeric" min="10" max="250" step="1" placeholder="80"></label></div><label>Pulso (bpm) · opcional<input id="vitalsPulse" type="number" inputmode="numeric" min="10" max="300" step="1"></label></div>
    <div id="vitalsGlucoseFields" hidden><label>Glicemia (mg/dL)<input id="vitalsSugar" type="number" inputmode="decimal" min="1" max="1500" step="any"></label><label>Momento da medição<select id="vitalsContext"><option>Jejum</option><option>Antes da refeição</option><option>1 hora após refeição</option><option>2 horas após refeição</option><option>Ao acaso</option><option>Antes de dormir</option></select></label></div>
    <label>Observação · opcional<textarea id="vitalsNotes" maxlength="300" rows="2"></textarea></label>
    <button type="submit" class="vitals-save">Salvar medição</button><p id="vitalsStatus" role="status"></p></form>
    <section class="vitals-card"><div class="vitals-two"><h3>Evolução</h3><select id="vitalsPeriod" aria-label="Período"><option value="7">7 dias</option><option selected value="30">30 dias</option><option value="90">90 dias</option><option value="0">Tudo</option></select></div><div style="height:190px"><canvas id="vitalsChart"></canvas></div><small id="vitalsCount"></small></section>
    <h3>Histórico</h3><div id="vitalsHistory"></div></div>`;
    document.body.append(dialog);
    const style=document.createElement('style');style.textContent=`#vitalsDialog{border:1px solid #334155;border-radius:22px;background:#0b1426;color:#f1f5f9;width:min(94vw,520px);max-height:88dvh;overflow:auto;padding:0;margin:auto}#vitalsDialog::backdrop{background:#020617cc}.vitals-wrap{padding:18px;display:grid;gap:14px}.vitals-wrap header{display:flex;justify-content:space-between;align-items:center}.vitals-wrap h2{font-size:21px;font-weight:800}.vitals-wrap h3{font-weight:700}.vitals-wrap label{display:grid;gap:5px;font-size:12px;margin:7px 0}.vitals-wrap input,.vitals-wrap select,.vitals-wrap textarea{width:100%;min-width:0;border:1px solid #334155;border-radius:10px;padding:10px;background:#0f172a;color:#f1f5f9;font-size:16px}.vitals-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:center}.vitals-card,.vitals-entry{background:#132139;border:1px solid #25354d;border-radius:14px;padding:12px;display:grid;gap:5px}.vitals-card b{font-size:26px;color:#67e8f9}.vitals-muted,.vitals-wrap small{color:#94a3b8;font-size:12px}.vitals-save{width:100%;padding:12px;background:#67e8f9;color:#082f49;border-radius:12px;font-weight:800}.vitals-entry{margin-bottom:7px}#vitalsStatus{font-size:12px;color:#67e8f9}#vitalsClose{padding:10px}#vitalsDialog [hidden]{display:none!important}`;document.head.append(style);
    $('vitalsClose').onclick=close;$('vitalsKind').onchange=typeChange;$('vitalsPeriod').onchange=()=>{period=Number($('vitalsPeriod').value);render();};$('vitalsForm').onsubmit=save;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  }
  window.BioshapeVitals={init,configure,open,close};
})();
