/* Six measured regions on the restored Sport Luxe hologram. */
(() => {
  const $=id=>document.getElementById(id);
  const panel=$('holoTapePanel'), list=$('holoTapeRows'), detail=$('holoTapeDetail');
  const names={waist:'Cintura',hip:'Quadril',armRight:'Braço direito',armLeft:'Braço esquerdo',thighRight:'Coxa direita',thighLeft:'Coxa esquerda'};
  const value=(r,k)=>Number.isFinite(r?.[k])&&r[k]>0?r[k]:null;
  const fmt=x=>x.toLocaleString('pt-BR',{maximumFractionDigits:1});
  const date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?s.split('-').reverse().join('/'):'data não informada';
  const buttons={};
  let record=null,history=[],sources={},canvas=null,side=false,active='',tone='neutral';
  for(const [key,label] of Object.entries(names)){
    const b=document.createElement('button');b.type='button';b.dataset.holoMeasure=key;
    const title=document.createElement('span'),number=document.createElement('b'),sub=document.createElement('small');
    title.textContent=label;b.append(title,number,sub);list.append(b);
    buttons[key]={b,number,sub};
    b.addEventListener('click',()=>select(key));
  }
  function select(key) {
    if(!names[key]||!record)return;
    active=key;
    if(side&&value(record,key)!==null){$('holoViewToggle').click();return;}
    refresh();
  }
  function refresh() {
    panel.hidden=!record;
    let message='Toque numa medida para destacar a região no holograma.';
    for(const [key,label] of Object.entries(names)){
      const source=sources[key]||record,idx=history.findIndex(x=>x.id===source?.id);
      const now=value(record,key),prior=idx>0?history.slice(0,idx).reverse().find(r=>value(r,key)!==null):null;
      const diff=now!==null&&prior?Math.round((now-prior[key])*10)/10:null,{b,number,sub}=buttons[key];
      b.setAttribute('aria-pressed',String(active===key));
      b.dataset.tone=now===null?'empty':diff>0?'up':diff<0?'down':'measured';
      number.textContent=now===null?'Não medida':fmt(now)+' cm';
      sub.textContent=now===null?'':diff===null?'Sem comparação anterior':(diff>0?'+':diff<0?'−':'')+fmt(Math.abs(diff))+' cm vs. '+date(prior.date);
      if(source && source.id!==record?.id)sub.textContent=date(source.date)+(diff===null?'':' · '+sub.textContent);
      if(active===key)message=label+': '+(now===null?'não medida nesta pesagem.':fmt(now)+' cm.'+(prior?' Anterior: '+fmt(prior[key])+' cm em '+date(prior.date)+'.':''));
    }
    detail.textContent=message;
    if(canvas)void window.SportBody?.draw(canvas,record,side,value(record,active)!==null?active:null,tone);
  }
  $('holoTapeEdit').onclick=()=>record&&window.editReading((sources[active]||record).id);
  window.HoloTape={update(c,r,h,p,signal,metricSources={}){
    if(!canvas&&c)c.addEventListener('click',e=>{
      if(side)return;
      const key=window.SportBody?.regionAt(c,e.clientX,e.clientY);
      if(key&&value(record,key)!==null)select(key);
    });
    if(r?.id!==record?.id||r?.personId!==record?.personId)active='';
    canvas=c;record=r;history=h;sources=metricSources;side=p;tone=signal||'neutral';refresh();
  }};
})();
