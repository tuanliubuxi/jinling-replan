import { loadModule } from "../tests/load-module.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

if (!process.argv.includes("--live")) throw Error("需显式传入 --live，将调用 DeepSeek 至多两次。");
if (!process.env.AI_API_KEY) process.loadEnvFile(".env.local");
const { generatePlan } = loadModule("../src/lib/deepseek.server.ts");
const input = {
  duration: "一日游", startPoint: "南京南站", date: "2026-12-25", walking: "适中", budget: 300,
  interests: "上午明孝陵、下午玄武湖、傍晚新街口，只去这三站",
};
function route(plan) {
  return plan.days[0].stops.map(s => s.period + "/" + s.placeId);
}
try {
  const base = await generatePlan(input, AbortSignal.timeout(90000));
  base.requestId = randomUUID();
  base.request = input;
  console.log("原版", route(base), base.generation);
  assert.deepEqual(route(base), ["上午/mingxiaoling","下午/xuanwuhu","傍晚/xinjiekou"]);
  const updated = await generatePlan({ ...input, revision: { baseRequestId: base.requestId,
    instruction: "想知道六朝人怎么生活", swap: { targetId:"xuanwuhu", indoor:true, easy:false, free:false } } },
    AbortSignal.timeout(90000), base);
  console.log("换站", route(updated), updated.generation, updated.change, updated.days[0].stops[1].reason, updated.days[0].stops[1].activities);
  assert.deepEqual(route(updated), ["上午/mingxiaoling","下午/six-dynasties","傍晚/xinjiekou"]);
  assert.equal(updated.change.tickets, 30);
  assert.equal(updated.change.minutes, 30);
  assert.ok(!JSON.stringify([updated.title,updated.summary,updated.days,updated.budgetAdvice,updated.tips]).includes("玄武湖"));
} catch (error) {
  console.error(error.code || "FAILED", error.message, error.generation);
  process.exitCode = 1;
}
