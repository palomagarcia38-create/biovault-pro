const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
const flow=html.slice(html.indexOf('let okokPending=null;'),html.indexOf('function closeNewWeighingModal()'));
assert.ok(flow.includes('window.onOkokWeightResult'));
const elements=new Map(),notice=[],saved=[],requests=[];
function get(id){
  if(!elements.has(id))elements.set(id,{value:'',disabled:false,classList:{contains:()=>true}});
  return elements.get(id);
}
let next=0;
const ctx={
  window:{BioVaultNative:{startOkokWeighing:(uid,token)=>requests.push([uid,token])}},
  currentUser:{uid:'test-user'},authReady:true,storageBlocked:false,saving:false,accountEpoch:1,
  PREFS_KEY:'test',currentReading:null,readings:[],crypto:{randomUUID:()=>String(++next)},
  $:get,readJSON:()=>({name:'Test',age:32,sex:'F'}),accountOwnerName:()=>'Test',
  number:v=>v==null||v===''?NaN:Number(v),fmtWeight:v=>Number(v).toFixed(2),
  localDate:()=> '2026-01-01',notify:m=>notice.push(m),openNewWeighingModal:()=>{},autoCalcModalBmi:()=>{},
  saveWeighing:async (e,method)=>{saved.push({weight:get('mWeight').value,method});return true;},
  Date,Math,Number,String
};
vm.createContext(ctx);vm.runInContext(flow,ctx);
(async()=>{
  const begin=()=>ctx.window.beginOkokWeighing();
  const result=(token,weight,status='')=>ctx.window.onOkokWeightResult(token,weight,status);
  begin();assert.deepEqual(requests,[['test-user','1']]);
  begin();assert.equal(requests.length,1,'no parallel scan');
  await result('old',8125);assert.equal(saved.length,0,'stale callback rejected');
  await result('1',8125);assert.deepEqual(saved,[{weight:'81.25',method:'bluetooth-okok'}]);
  await result('1',8125);assert.equal(saved.length,1,'one write per scan');
  ctx.readings=[{personId:'test-user',entryMethod:'bluetooth-okok',weight:81.25,date:ctx.localDate(),createdAt:new Date().toISOString()}];
  begin();await result('2',8125);assert.equal(saved.length,1,'duplicate within 2 minutes ignored');
  begin();ctx.accountEpoch=2;ctx.currentUser={uid:'other-user'};
  await result('3',8125);assert.equal(saved.length,1,'account switch rejects reading');
  begin();await result('4',0,'cancelled');assert.equal(saved.length,1,'cancelled scan not saved');
  begin();await result('5',8050);assert.equal(saved.length,2,'different account can weigh independently');
  ctx.currentUser=null;begin();assert.equal(requests.length,5,'guest cannot save to wrong account');
  assert.match(html,/step="\.01" min="1" max="500" id="mWeight"/);
  console.log('OKOK web flow: all tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
