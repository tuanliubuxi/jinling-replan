import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { loadModule } from "./load-module.mjs";

const cache = new Map();
const load = name => loadModule("../src/lib/" + name + ".ts", {
  "@/lib/ai-config.server": { getAIConfig: () => ({ endpoint:"https://api.deepseek.com",model:"test",apiKey:"mock" }) },
},cache);
const { prepareSwap, applySwap } = load("plan-swap");
const { generatePlan } = load("deepseek.server");
const { parsePlanRequest } = load("plan-contract");
const { isPlanResult } = load("plan-job-contract");
const { PlanJobs } = load("plan-jobs");
const request = { interests:"上午明孝陵、下午玄武湖、傍晚新街口，只去这三站", date:"2026-12-25", startPoint:"南京南站", walking:"适中", budget:300, duration:"一日游" };
const base = { request, requestId:randomUUID(), title:"玄武湖", summary:"玄武湖", tips:["玄武湖"],
  days:[{day:1,theme:"玄武湖",meal:"玄武湖",stops:["mingxiaoling","xuanwuhu","xinjiekou"].map((placeId,i) => ({
    placeId,period:["上午","下午","傍晚"][i],optional:false,reason:"停留后去玄武湖",transition:"离开玄武湖继续",activities:["活动","玄武湖"],
  }))}] };
function change(instruction, filters={}) {
  return parsePlanRequest({...request,revision:{baseRequestId:base.requestId,instruction,swap:{targetId:"xuanwuhu",indoor:false,easy:false,free:false,...filters}}});
}
const six = {fact:"six-dynasties:1",reason:"从器物看生活。",activity:"读说明，对照器形。"};
const none = {fact:"none",reason:"",activity:""};
const indoor = change("想看六朝历史",{indoor:true});

test("只替换下午，更新衔接、正文、原必选地点，核对资料和全日差额",()=>{
  const snapshot=structuredClone(base);
  const {primary}=applySwap(prepareSwap(indoor,base), {primary:six,secondary:none});
  assert.deepEqual(base,snapshot);
  assert.doesNotMatch(JSON.stringify([primary.draft,primary.request]),/玄武湖/);
  assert.deepEqual(primary.draft.days[0].stops.map(s=>s.placeId),["mingxiaoling","six-dynasties","xinjiekou"]);
  assert.match(primary.change.evidence,/器物里的生活/);
  assert.equal(primary.change.minutes,30);
  assert.equal(primary.change.tickets,30);
  assert.equal(primary.request.revision,undefined);
});

test("拒绝伪造的日期、预算、已保留站和不受支持的游玩时长",()=>{
  for (const patch of [{budget:500},{date:"2026-12-28"},{walking:"少走路"},{interests:"购物"}]) {
    assert.throws(()=>prepareSwap({...indoor,...patch},base),/全天条件/);
  }
  assert.throws(()=>prepareSwap(change("想去新街口"),base),/已在原行程/);
  assert.throws(()=>parsePlanRequest({...indoor,duration:"两日游"}));
  assert.throws(()=>prepareSwap(change("想去六朝博物馆",{targetId:"unknown"}),base));
});

test("否定博物馆、正向美食及未加标点的保留说明分开理解",()=>{
  assert.ok(prepareSwap(change("不想去博物馆"),base).options.every(o=>o.place.category!=="博物场馆"));
  assert.ok(prepareSwap(change("不去博物馆，想吃小吃"),base).options.every(o=>["kexiang","fuzimiao","laomendong","xinanli"].includes(o.place.id)));
  assert.deepEqual(prepareSwap(change("保留上午和傍晚只把下午换去六朝博物馆"),base).options.map(o=>o.place.id),["six-dynasties"]);
});

test("已排除地点和已知预算仍生效，未知票价不按零元算差额",()=>{
  const altered={...request,interests:request.interests+"，不去六朝博物馆"};
  assert.throws(()=>prepareSwap({...indoor,interests:altered.interests},{...base,request:altered}),/已明确排除/);
  const selection=prepareSwap(change("想去总统府"),base);
  const {primary}=applySwap(selection,{primary:{...six,fact:"presidential-palace:0"},secondary:none});
  assert.equal(primary.change.tickets,null);
  assert.throws(()=>prepareSwap(change("想去总统府",{free:true}),base),/未确认/);
});

test("拒绝越界资料和重复候选，说明含其他站或票务承诺时只使用本地资料",()=>{
  for (const fact of ["six-dynasties:9","nanjing-museum:0","none"]) {
    assert.throws(()=>applySwap(prepareSwap(indoor,base),{primary:{...six,fact},secondary:none}));
  }
  assert.throws(()=>applySwap(prepareSwap(indoor,base),{primary:six,secondary:six}));
  for(const reason of ["免费入馆","再去总统府","已预约成功","门票一百元"]) {
    const {primary}=applySwap(prepareSwap(indoor,base),{primary:{...six,reason},secondary:none});
    assert.match(primary.draft.days[0].stops[1].reason,/本地看点/);
    assert.ok(!JSON.stringify(primary.draft).includes(reason));
  }
});

test("双候选只生成一次，重读同一任务不重复调用，采用备选后继续换站", async t=>{
  let calls=0;
  const input=change("室内看历史");
  t.mock.method(globalThis,"fetch",async (_url,init)=>{
    calls++;
    const body=JSON.parse(init.body);
    assert.equal(body.tool_choice.function.name,"suggest_replacements");
    assert.ok(body.tools[0].function.strict);
    assert.doesNotMatch(body.messages[1].content,/南京南站/);
    const output={primary:six,secondary:{...six,fact:"nanjing-museum:0"}};
    return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{function:{name:"suggest_replacements",arguments:JSON.stringify(output)}}]}}]});
  });
  const disk=new Map();
  const jobs=new PlanJobs({ read:async id=>disk.get(id),write:async job=>disk.set(job.requestId,structuredClone(job)),prune:async()=>{} },generatePlan);
  const id=randomUUID();
  const {settled}=await jobs.submit(id,"hash",input,base);
  await settled;
  const {job}=await jobs.submit(id,"hash",input,base);
  assert.equal(job.status,"completed");
  assert.equal(calls,1);
  assert.ok(isPlanResult(job.result));
  const alt=job.result.alternative;
  assert.ok(alt.change.alternative);
  assert.equal(alt.requestId,id);
  assert.match(alt.request.interests,/南京博物院/);
  const next={ ...alt.request,revision:{...indoor.revision,alternative:true,baseRequestId:id,swap:{...indoor.revision.swap,targetId:"nanjing-museum"}} };
  assert.equal(prepareSwap(next,alt).options[0].place.id,"six-dynasties");
  assert.equal(isPlanResult({...job.result,change:{}}),false);
  assert.equal(isPlanResult({...job.result,alternative:{}}),false);
});

test("室内指定户外地点不请求模型，模型异常不重试且不改写原版", async t=>{
  const snapshot=structuredClone(base);
  const fetch=t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[]}));
  const signal=AbortSignal.timeout(5000);
  await assert.rejects(generatePlan(change("想去老门东",{indoor:true}),signal,base),/尚未调用模型/);
  assert.equal(fetch.mock.callCount(),0);
  await assert.rejects(generatePlan(indoor,signal,base),/没有自动再次调用模型/);
  assert.equal(fetch.mock.callCount(),1);
  assert.deepEqual(base,snapshot);
});
test("原站被抱怨时不把它再次设为必去",()=>{
  const original = structuredClone(base);
  original.request.interests = "第一次来南京，给我推荐一些特色景点和美食";
  original.days[0].stops = [{...original.days[0].stops[0],placeId:"kexiang"}];
  const input = change("第一次来就推荐科巷吗？我从来没听说过，你倒是给我推荐一些特色景点啊。",{targetId:"kexiang"});
  const trial = prepareSwap({...input,interests:original.request.interests},original);
  assert.ok(trial.options.some(o=>o.place.id==="mingxiaoling"));
  assert.ok(trial.options.every(o=>o.place.id!=="kexiang"));
});
test("初访混合需求遇到无效输出时，展示明确标注且经过校验的本地路线",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[]}));
  for(const duration of ["一日游","两日游"]){
    const r=await generatePlan({...request,duration,interests:"第一次来南京，给我推荐一些特色景点和美食"},AbortSignal.timeout(5000));
    assert.match(r.title,/本地参考/);
    assert.ok(r.days.every(d=>d.stops.length>=2 && d.meal.includes("鸭")));
    assert.equal(r.days.length,duration==="一日游"?1:2);
  }
  assert.equal(mock.mock.callCount(),2);
});
test("口语化初访两日游的备选避开已去过的科巷，不追加调用",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[]}));
  const r=await generatePlan({...request,duration:"两日游",interests:"头一回来南京，给我推荐些好玩的地方和当地小吃，科巷去过了，不想再去"},AbortSignal.timeout(5000));
  assert.match(r.title,/本地参考/);
  assert.equal(r.days.length,2);
  assert.ok(r.days.every(day=>day.stops.length>=2 && day.stops.every(s=>s.placeId!=="kexiang")));
  assert.equal(mock.mock.callCount(),1);
});
test("不同天数、预算、主题和指定站的无效模型结果均由原候选试排，保留用量",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[],usage:{prompt_tokens:32,completion_tokens:3,total_tokens:35}}));
  const cases=[
    {interests:"只去玄武湖",duration:"半日游",budget:0,ids:["xuanwuhu"]},
    {interests:"六朝博物馆和玄武湖",duration:"两日游",date:"2026-12-28",ids:["six-dynasties","xuanwuhu"]},
    {interests:"上午明孝陵、下午玄武湖、傍晚新街口，只去这三站",ids:["mingxiaoling","xuanwuhu","xinjiekou"]},
    {interests:"想找明代历史，避开明孝陵",ids:["citywall"]},
    {interests:"想看夜景和湖景",ids:["xuanwuhu","qinhuai_night"]},
  ];
  for (const {ids,...params} of cases) {
    const r=await generatePlan({...request,...params},AbortSignal.timeout(5000));
    const stops=r.days.flatMap(d=>d.stops);
    assert.match(r.title,/本地参考/);
    assert.equal(r.generation.usage.totalTokens,35);
    assert.ok(ids.every(id=>stops.some(s=>s.placeId===id)),params.interests);
    assert.equal(new Set(stops.map(s=>s.placeId)).size,stops.length);
    if(params.date) assert.ok(r.days[1].stops.some(s=>s.placeId==="six-dynasties"));
    if(params.budget===0) assert.equal(r.quality.knownTicketsYuan,0);
    if(params.interests.includes("避开")) assert.ok(!stops.some(s=>s.placeId==="mingxiaoling"));
  }
  assert.equal(mock.mock.callCount(),cases.length);
});
test("特殊饮食、未知需求和不可满足的时段不能用通用备选替代",async t=>{
  const mock=t.mock.method(globalThis,"fetch",async()=>Response.json({choices:[]}));
  for (const interests of ["景点和美食，对牛肉过敏","只去夜间六朝博物馆","看星际飞船发射"]) {
    await assert.rejects(generatePlan({...request,interests},AbortSignal.timeout(5000)),e=>e.code==="INVALID_AI_OUTPUT");
  }
  assert.equal(mock.mock.callCount(),3);
});
