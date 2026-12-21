import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import ts from "typescript";
import { loadModule } from "./load-module.mjs";

async function load(path) {
  const code = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}
const { places } = loadModule("../src/data/places.ts");
const { selectPlanningPlaces, planningRequirements, assertRequiredStops } = loadModule("../src/lib/planning-context.ts");
const input = { duration: "一日游", budget: 300, interests: "明朝历史", startPoint: "南京南站", date: "2026-11-18", walking: "适中" };

test("所有目的地都有完整图文、官方参考与有效关联，图片可用", () => {
  assert.equal(places.length, 30);
  const ids = new Set(places.map(place => place.id));
  assert.equal(ids.size, places.length);
  for (const place of places) {
    assert.ok(place.history.length >= 2 && place.highlights.length >= 3 && place.walk.length >= 3);
    assert.ok(place.sources.length >= 1);
    for (const source of place.sources) assert.equal(new URL(source.url).protocol, "https:");
    for (const id of place.nearbyIds) assert.ok(ids.has(id) && id !== place.id);
    assert.ok(existsSync(new URL(`../public${place.image}`, import.meta.url)));
    assert.ok(place.practical.durationMinutes[0] > 0 && place.practical.durationMinutes[1] >= place.practical.durationMinutes[0]);
  }
});

test("商场同义词会选中新街口，纯购物不混入明史景点", () => {
  for (const interests of ["逛商场", "购物", "想去逛街", "去德基买东西", "想去金鹰", "shopping", "mall"]) {
    const choices = selectPlanningPlaces({ ...input, interests }, places);
    assert.deepEqual(choices.map(place => place.id), ["xinjiekou"]);
    assert.deepEqual(planningRequirements({ ...input, interests }, places).requiredPlaceIds, ["xinjiekou"]);
  }
});

test("混合明史和购物不能挤掉购物；否定表达不强制购物", () => {
  const mixed = { ...input, interests: "想看明孝陵和明城墙，也要逛商场" };
  const requirements = planningRequirements(mixed, places);
  assert.deepEqual(new Set(requirements.requiredPlaceIds), new Set(["mingxiaoling", "citywall", "xinjiekou"]));
  assert.ok(selectPlanningPlaces(mixed, places).some(place => place.id === "xinjiekou"));
  assert.throws(() => assertRequiredStops(requirements.requiredPlaceIds, ["mingxiaoling", "citywall"]));
  assert.doesNotThrow(() => assertRequiredStops(requirements.requiredPlaceIds, ["mingxiaoling", "citywall", "xinjiekou"]));
  assert.equal(planningRequirements({ ...input, interests: "不想逛商场，只想看明史" }, places).shopping, false);
});

test("明史查询优先明孝陵与明城墙，明确点名优先返回", () => {
  const ming = selectPlanningPlaces(input, places);
  assert.deepEqual(new Set(ming.slice(0, 2).map(place => place.id)), new Set(["mingxiaoling", "citywall"]));
  const explicit = selectPlanningPlaces({ ...input, interests: "我想去南京长江大桥" }, places);
  assert.equal(explicit[0].id, "bridge");
  assert.equal(ming.length, 12);
});

test("新收录目的地和别名能成为实际需求，博物馆名称不串台", () => {
  for (const [interests, expected] of [["科巷", "kexiang"], ["南博", "nanjing-museum"], ["南京市博物馆", "chaotian-palace"], ["红山动物园", "hongshan-zoo"], ["南京城墙博物馆", "citywall-museum"], ["新街口孙中山像", "xinjiekou"]]) {
    assert.deepEqual(planningRequirements({ ...input, interests }, places).requiredPlaceIds, [expected]);
    assert.equal(selectPlanningPlaces({ ...input, interests }, places)[0].id, expected);
  }
});

test("纯逛吃不会用观光景点代替，远郊不挤入普通市内候选", () => {
  const food = selectPlanningPlaces({ ...input, interests: "只想吃小吃和逛吃" }, places);
  assert.ok(food.length >= 1 && food.every(place => place.category === "美食街巷" || ["laomendong","fuzimiao","xinanli"].includes(place.id)));
  const half = selectPlanningPlaces({...input, duration:"半日游", interests:"只想吃小吃"},places);
  assert.deepEqual(half.map(p=>p.id),["kexiang"]);
  assert.ok(!selectPlanningPlaces({ ...input, interests: "第一次来，随便看看" }, places).some(place => place.remote));
});

test("删除的目的地不再出现在目录或推荐关联中；纪念馆别名可规划", () => {
  const removed = new Set(["mingwalang", "hongmiao", "sangi-lane", "nanhu", "yanziji"]);
  assert.ok(places.every(place => !removed.has(place.id) && place.nearbyIds.every(id => !removed.has(id))));
  const { placeImages } = loadModule("../src/data/place-images.ts");
  assert.ok(places.every(place => placeImages[place.id]?.length > 0));
  assert.ok(placeImages["nanjing-memorial"].length >= 4);
  for (const interests of ["南京大屠杀纪念馆", "南京大屠杀遇难同胞纪念馆", "江东门纪念馆"]) {
    assert.deepEqual(planningRequirements({ ...input, interests }, places).requiredPlaceIds, ["nanjing-memorial"]);
  }
});

test("单目的地需求只提供一个候选，避免同园区上午下午重复排站", () => {
  for (const interests of ["去牛首山，别安排市区", "只去红山动物园，不加其他地点", "只去南京博物院看展"]) {
    const request = { ...input, walking: "可以多走", interests };
    assert.equal(planningRequirements(request, places).singleDestination, true);
    assert.equal(selectPlanningPlaces(request, places).length, 1);
  }
});

test("图库文件、来源与逐图许可完整，明确登记素材缺口", () => {
  const { placeImages } = loadModule("../src/data/place-images.ts");
  let count = 0;
  for (const [id, photos] of Object.entries(placeImages)) {
    assert.ok(places.some(place => place.id === id));
    const seen = new Set();
    for (const photo of photos) {
      assert.ok(!seen.has(photo.src)); seen.add(photo.src);
      const bytes = readFileSync(new URL(`../public${photo.src}`, import.meta.url));
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
      assert.ok(photo.author && photo.caption && photo.width > 0 && photo.height > 0);
      const host = new URL(photo.sourceUrl).hostname;
      if (host === "www.pexels.com") assert.equal(photo.licenseUrl, "https://www.pexels.com/license/");
      else if (host === "unsplash.com") assert.equal(photo.licenseUrl, "https://unsplash.com/license");
      else { assert.equal(host, "commons.wikimedia.org"); assert.ok(photo.license.startsWith("CC")); }
      assert.equal(new URL(photo.sourceUrl).protocol, "https:");
      assert.equal(new URL(photo.licenseUrl).protocol, "https:");
      count++;
    }
  }
  assert.ok(count >= 118);
  assert.ok(placeImages.mingxiaoling.length >= 8);
});
test("初访景点与美食必须有多站候选，纯逛吃仍可单独规划",()=>{
  for (const duration of ["一日游","两日游"]) {
    const mixed={...input,duration,interests:"第一次来南京，给我推荐一些特色景点和美食"};
    assert.equal(planningRequirements(mixed,places).foodOnly,false);
    assert.ok(selectPlanningPlaces(mixed,places).filter(p=>p.category!=="美食街巷").length>=4);
  }
  assert.equal(planningRequirements({...input,interests:"只吃小吃，不去景点"},places).foodOnly,true);
});
test("所有地点提供一到三条可定位的视频，记录作者与播放量",()=>{
  const {placeVideos}=loadModule("../src/data/place-videos.ts");
  for(const p of places){
    const items=placeVideos[p.id];
    assert.ok(items.length>=1 && items.length<=3);
    assert.equal(new Set(items.map(x=>x.id)).size,items.length);
    for(const item of items){
      assert.match(item.id,/^BV1[A-Za-z0-9]{9}$/);
      assert.ok(item.title && item.author && Number.isInteger(item.views) && item.views>0);
    }
  }
});

test("口语初访、转折和否定句不应把复合需求缩减为单一商圈或美食街",()=>{
  for(const interests of ["头一回来南京，想转转再吃点当地菜","初访南京，有什么好吃的和好玩的","南京没来过，想尝尝鸭血粉丝汤","别只推荐美食，也想看看地标"]){
    const intent=planningRequirements({...input,interests},places);
    assert.ok(intent.food && intent.sightseeing && !intent.foodOnly,interests);
  }
  assert.ok(!planningRequirements({...input,interests:"逛商场顺便看几处经典景点"},places).shoppingOnly);
  assert.ok(planningRequirements({...input,interests:"第一次来，只想逛商场"},places).shoppingOnly);
  const market = selectPlanningPlaces({...input,duration:"两日游",interests:"科巷去过了，只想吃点南京菜"},places);
  assert.ok(market.length>=2 && !market.some(p=>p.id==="kexiang"));
  for(const interests of ["别去科巷，改去老门东","科巷就算了，想去老门东","不去科巷但是想去老门东"]){
    assert.deepEqual(planningRequirements({...input,interests},places).requiredPlaceIds,["laomendong"]);
  }
  assert.ok(planningRequirements({...input,interests:"不要错过明孝陵"},places).requiredPlaceIds.includes("mingxiaoling"));
});
