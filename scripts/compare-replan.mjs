// 旧版通过冻结的同题请求与实测输出对照，当前版本每次执行真实试排。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadModule } from "../tests/load-module.mjs";

const baseline = "16929dbaa8a27c73556c8f4c0a68e8fe3ecbf7cf";
const snapshots = JSON.parse(readFileSync(new URL("../tests/provincial-preflight.json", import.meta.url), "utf8"));
function modules(read) {
  const cache = new Map();
  const load = path => loadModule("../src/" + path + ".ts", {}, cache, read);
  return { ...load("lib/plan-quality"), ...load("lib/plan-contract"), ...load("data/places"), load };
}

const current = modules();
const { prepareSwap } = current.load("lib/plan-swap");
const { visitReferences } = current.load("data/travel-reference");
const placeById = id => current.places.find(p => p.id === id);
const six = "想去六朝博物馆";
const cases = [
  { id: "1a", query: "上午明孝陵已经逛完，傍晚新街口不变，下雨了，想看六朝历史", indoor: true, easy: true, expect: "six-dynasties" },
  { id: "1b", query: "下雨了，想去南京博物院", indoor: true, free: true, expect: "nanjing-museum" },
  { id: "2a", query: six, expect: "six-dynasties" },
  { id: "2b", query: "想去南京博物院", after: "2a", target: "six-dynasties", expect: "nanjing-museum" },
  { id: "3a", query: six, date: "2026-12-28", reject: "常规闭馆" },
  { id: "3b", query: six, date: "2026-10-05", expect: "six-dynasties", uncertain: true },
  { id: "4a", query: six, budget: 100, expect: "six-dynasties", tight: true },
  { id: "4b", query: six, budget: 99, reject: "已知门票小计超预算" },
  { id: "4c", query: "想去总统府", expect: "presidential-palace", unpriced: true },
  { id: "5a", query: "想去新街口", reject: "已在原行程中" },
  { id: "5b", query: "想去总统府", indoor: true, reject: "无法满足室内要求" },
  { id: "5c", query: six, free: true, reject: "未确认常设参观免费" },
  { id: "5d", query: six, target: "xinjiekou", reject: "原时段不适合" },
];

function result(draft, request, requestId) {
  const sources = draft.days[0].stops.map(({ placeId }) => {
    const { id, name, description, region, image, practical, sources } = placeById(placeId);
    return { id, name, description, region, image, ...practical, references: sources };
  });
  const quality = current.assessPlan(draft, request, current.places);
  return { ...draft, requestId, request, sources, quality, warnings: [] };
}

function start({ date = "2026-12-25", budget = 300 }) {
  const request = { duration: "一日游", startPoint: "南京南站", interests: "上午明孝陵、下午玄武湖、傍晚新街口，只去这三站", walking: "适中", date, budget };
  const stops = ["mingxiaoling", "xuanwuhu", "xinjiekou"].map((placeId, i) => ({
    placeId, period: ["上午", "下午", "傍晚"][i], optional: false,
    reason: "按原要求游览" + placeById(placeId).name, activities: ["查看导览", "留出休息时间"], transition: "预留转场时间",
  }));
  const draft = { title: "南京一日游", summary: request.interests, days: [{ day: 1, theme: "南京", meal: "午间就近用餐", stops }], tips: [], budgetAdvice: ["门票单列", "餐饮另计"] };
  for (const version of [current]) {
    version.preflight(request, version.places);
    version.assessPlan(draft, request, version.places);
  }
  return result(draft, request, "12345678-1234-4123-8123-123456789abc");
}

// 2b 以 2a 的试排为已采用的行程。基线按当时表单逻辑将上次指令并入兴趣。
const adopted = new Map();
function compare(test) {
  const { target = "xuanwuhu", indoor = false, easy = false, free = false } = test;
  const previous = adopted.get(test.after);
  if (test.after) assert.ok(previous, "前置题 " + test.after + " 没有可采用的试排");
  const base = previous?.base ?? start(test);
  const snapshot = structuredClone(base);
  const { period } = base.days[0].stops.find(s => s.placeId === target);
  const oldRequest = previous?.oldRequest ?? base.request;
  const flags = [indoor && "只去室内", easy && "少走路", free && "只去免费场馆"].filter(Boolean);
  const instruction = ["去掉" + placeById(target).name, "仅" + period + "调整", ...flags, test.query, "其他站和时段不变"].join("，");
  const oldInput = current.parsePlanRequest({
    ...oldRequest, interests: [oldRequest.interests, oldRequest.revision?.instruction].filter(Boolean).join("。"),
    revision: { baseRequestId: base.requestId, instruction },
  });
  const input = current.parsePlanRequest({
    ...base.request, revision: { baseRequestId: base.requestId, instruction: test.query, swap: { targetId: target, indoor, easy, free } },
  });
  const row = { id: test.id, oldInput, input, baseline: "放行", expected: test.reject ?? test.expect, options: [] };
  const snapshotRow = snapshots.find(record => record.id === test.id);
  assert.deepEqual(oldInput, snapshotRow.oldInput, "题目已改变，请重新采集基线");
  row.baseline = snapshotRow.baseline;
  row.baselineReason = snapshotRow.baselineReason;
  row.baselineDecisionMatch = Boolean(test.reject) === (row.baseline !== "放行");
  let trial;
  try {
    trial = prepareSwap(input, base);
  } catch (error) {
    if (!(error instanceof current.QualityError)) throw error;
    row.rejection = error.code;
    row.reason = error.message;
  }
  try {
    assert.deepEqual(base, snapshot, "试排更改了原版");
    if (trial) {
      row.options = trial.options.map(({ place, quality, draft, request }) => ({
        id: place.id, route: draft.days[0].stops.map(s => [s.period, s.placeId, s.optional]),
        interests: request.interests, ticketItems: quality.ticketItems,
        known: quality.knownTicketsYuan, minutes: quality.days[0].totalReferenceMinutes, notes: quality.notes,
      }));
    }
    if (test.reject) {
      assert.equal(row.rejection, "CONFLICTING_REQUIREMENTS");
      assert.ok(row.reason.includes(test.reject), row.reason);
    } else {
      assert.ok(trial, row.reason);
      assert.deepEqual(row.options.map(o => o.id), [test.expect]);
      const { draft, request, quality, place } = trial.options[0];
      const original = base.days[0].stops;
      assert.deepEqual(row.options[0].route, original.map(s => [s.period, s.placeId === target ? test.expect : s.placeId, s.optional]));
      assert.ok(request.interests.includes(place.name) && !/玄武湖/.test(request.interests));
      if (test.after) assert.doesNotMatch(request.interests, /六朝博物馆/);
      if (indoor) assert.equal(visitReferences[place.id].environment, "indoor");
      if (easy) assert.equal(place.practical.effort, "轻松");
      if (free) assert.equal(visitReferences[place.id].ticketYuan, 0);
      assert.equal(quality.knownTicketsYuan, test.expect === "six-dynasties" ? 100 : 70);
      assert.ok(quality.ticketItems.every(item => item.source?.url && item.checkedAt));
      const notes = quality.notes.join(" ");
      if (test.uncertain) assert.match(notes, /特殊开放.*未确认可入场/);
      if (test.tight) assert.ok(quality.budgetTight && quality.suggestedReserveYuan > request.budget);
      if (test.unpriced) {
        assert.match(notes, /尚未核价的必需门票：总统府/);
        assert.ok(!quality.ticketItems.some(item => item.place === "总统府"));
      }
      if (test.id === "2a") adopted.set(test.id, {
        base: result(draft, request, "22345678-1234-4123-8123-123456789abc"), oldRequest: oldInput,
      });
    }
  } catch (error) {
    row.failure = error.message;
  }
  return row;
}

const rows = cases.map(test => {
  try { return compare(test); }
  catch (error) { return { id: test.id, failure: error.stack }; }
});
const summary = {
  cases: rows.length,
  baselineAdmitted: rows.filter(r => r.baseline === "放行").length,
  baselineDecisionMismatch: rows.filter(r => r.baselineDecisionMatch === false).map(r => r.id),
  trialMatches: rows.filter(r => !r.failure && r.options.length).length,
  expectedRefusals: rows.filter(r => !r.failure && r.rejection).length,
  failed: rows.filter(r => r.failure).length,
};
if (process.argv.includes("--json")) console.log(JSON.stringify({ baseline, summary, rows }, null, 2));
else {
  console.log("离线对照，未调用模型。省赛仅记录预检，国赛检查试排与拒绝原因。");
  for (const row of rows) {
    const outcome = row.options?.map(o => o.id + " " + o.known + "元 " + o.minutes + "分钟").join("、") || row.reason;
    console.log(row.id, row.baseline, outcome, row.failure ? "未通过：" + row.failure : "符合预期");
  }
  console.log(summary);
}
if (summary.failed) process.exitCode = 1;
