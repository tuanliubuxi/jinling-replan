import { chromium, devices, expect } from "@playwright/test";
import { loadModule } from "../tests/load-module.mjs";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3103";
const data = new Map();
const load = path => loadModule("../src/" + path + ".ts", {}, data);
const { prepareSwap, applySwap } = load("lib/plan-swap");
const { places } = load("data/places");
const { assessPlan } = load("lib/plan-quality");
const { plannerSessionKey } = load("lib/planner-session");
const request = { budget:300, walking:"适中", duration:"一日游", startPoint:"私密出发位置", date:"2026-12-25",
  interests:"上午明孝陵、下午玄武湖、傍晚新街口，只去这三站" };
const initial = {
  title:"三站一日游", summary:"先看神道，午后逛湖，傍晚购物。",
  days:[{day:1, theme:"南京", meal:"就近用餐", stops:["mingxiaoling","xuanwuhu","xinjiekou"].map((placeId,i) => ({
    placeId,period:["上午","下午","傍晚"][i], reason:"原定安排",activities:["观察","参观"],transition:"从玄武湖转场",optional:false,
  }))}], tips:[],budgetAdvice:["建议一","建议二"],
};
function hydrate(draft,input,requestId,change) {
  return { ...draft, request:input, requestId, change, quality:assessPlan(draft,input,places), warnings:[],
    sources:draft.days[0].stops.map(stop => {
      const p = places.find(p => p.id === stop.placeId);
      return { id:p.id,name:p.name,image:p.image,description:p.description,region:p.region,...p.practical,references:p.sources };
    }) };
}
const original = hydrate(initial,request,randomUUID());
const browser = await chromium.launch({ channel:"msedge",headless:true });
await mkdir(".local/qa",{recursive:true});
try {
  for (const mobile of [false,true]) {
    const ctx = await browser.newContext({ ...(mobile ? devices["Pixel 7"] : {viewport:{width:1366,height:960}}),serviceWorkers:"block" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror",error => errors.push(error.message));
    let posts = 0, gets = 0, reply;
    await ctx.route("**/api/plan**", async route => {
      const req = route.request();
      if (req.method() === "GET") {
        gets++;
        return route.fulfill({json:reply});
      }
      posts++;
      const input = req.postDataJSON();
      const id = req.headers()["idempotency-key"];
      if (posts === 1) return route.fulfill({ status:422,json:{code:"CONFLICTING_REQUIREMENTS",message:"没有符合条件的替换站点。"} });
      const selection = prepareSwap(input,original);
      const {primary,secondary} = applySwap(selection,{
        primary:{fact:"six-dynasties:1",reason:"通过器物了解六朝生活。",activity:"留意材料和器形。"},
        secondary:{fact:"nanjing-museum:0",reason:"从综合展览串联历史。",activity:"对照不同年代。"},
      });
      const show = x => hydrate(x.draft,x.request,id,x.change);
      reply = {requestId:id,status:"completed",result:{...show(primary),alternative:show(secondary)}};
      if (posts === 2) return route.fulfill({status:202,json:{requestId:id,status:"pending"}});
      return route.fulfill({json:reply});
    });
    await page.goto(base+"/planner?interest="+encodeURIComponent("想游览明孝陵"));
    await page.evaluate(({plannerSessionKey,original,request}) => {
      const now=Date.now();
      sessionStorage.setItem(plannerSessionKey,JSON.stringify({version:2,prefill:"想游览明孝陵",savedAt:now,draft:{...request,budget:"300"},result:original,resultInput:request,
        history:[{requestId:original.requestId,result:original,input:request,completedAt:now}]}));
    },{plannerSessionKey,original,request});
    await page.reload();
    const title = page.locator("#plan-title");
    const panel = page.getByRole("region",{name:"局部调整"});
    const click = async button => mobile ? button.tap() : button.click();
    const press = name => click(page.getByRole("button",{name,exact:true}));
    const choose = async () => {
      await click(page.getByRole("button",{name:"换这一站",exact:true}).nth(1));
      await page.getByLabel("室内避雨").check();
      await page.locator("#preference").fill("室内看历史");
      await press("生成替换建议");
    };
    await choose();
    await expect(panel.getByRole("alert")).toContainText("没有符合条件");
    await expect(title).toHaveText(original.title);
    await press("生成替换建议");
    await expect(panel.getByRole("status")).toContainText("正在准备");
    await page.reload();
    await expect(panel.locator("article")).toHaveCount(2);
    expect(gets).toBeGreaterThan(0);
    await page.reload();
    await expect(panel.locator("article")).toHaveCount(2);
    await expect(title).toContainText("六朝博物馆");
    await expect(panel.locator("button[aria-pressed=true]")).toContainText("六朝博物馆");
    await expect(panel.locator("article").first()).toContainText("明孝陵 → 六朝博物馆 → 新街口");
    await expect(panel.locator("article").last()).toContainText("明孝陵 → 南京博物院 → 新街口");
    await expect(panel).toContainText("成人门票 +30 元");
    await expect(panel).toContainText("器物里的生活");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
    await expect.poll(() => panel.locator("article img").evaluateAll(nodes => nodes.every(img=>img.complete && img.naturalWidth>0))).toBe(true);
    await panel.screenshot({path:".local/qa/swap-"+mobile+".jpg",quality:85});
    await press("放弃建议，保留原版");
    await expect(title).toHaveText(original.title);
    expect(posts).toBe(2);
    await choose();
    const name = mobile ? "六朝博物馆" : "南京博物院";
    await press("采用"+name);
    await page.reload();
    await expect(title).toContainText(name);
    const saved=await page.evaluate(key=>JSON.parse(sessionStorage.getItem(key)),plannerSessionKey);
    expect(saved.result.change.alternative).toBe(!mobile);
    expect(saved.preview).toBeUndefined();
    expect(JSON.stringify(saved.result.days)).not.toContain("玄武湖");
    await press("生成行程卡");
    const image=page.getByRole("dialog").locator("img");
    await expect(image).toBeVisible();
    const desc=await image.getAttribute("alt");
    expect(desc).toContain("已换站"); expect(desc).toContain(name);
    for (const value of [request.startPoint,request.interests,original.requestId,saved.result.requestId]) expect(desc).not.toContain(value);
    const filePromise=page.waitForEvent("download");
    await click(page.getByRole("link",{name:"下载 PNG"}));
    const file=await filePromise;
    await file.saveAs(".local/qa/card-"+mobile+".png");
    expect(file.suggestedFilename()).toContain("调整版");
    await press("关闭预览");
    await click(page.getByRole("button",{name:/先前版本.*三站一日游/}));
    await expect(title).toHaveText(original.title);
    await page.reload();
    await expect(title).toHaveText(original.title);
    expect(posts).toBe(3); expect(errors).toEqual([]);
    console.log(mobile?"Mobile":"Desktop","PASS, rejected / resume / cancel / adopt / PNG / restore", {posts,gets});
    await ctx.close();
  }
} finally { await browser.close(); }
