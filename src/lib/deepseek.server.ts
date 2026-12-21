import { prepareSwap, swapTool, applySwap } from "@/lib/plan-swap";
import { plannerPrompt } from "@/lib/planner-prompt";
import { places, contentReviewedAt } from "@/data/places";
import { selectPlanningPlaces, planningContext, planningRequirements, assertRequiredStops } from "@/lib/planning-context";
import { cityChapters } from "@/data/city-guide";
import { itinerarySchema, unwrapItinerary } from "@/lib/itinerary-schema";
import { getAIConfig } from "@/lib/ai-config.server";
import { parsePlanDraft, type PlanRequest, type PlanResult, type PlanDraft } from "@/lib/plan-contract";
import { preflight, assessPlan, QualityError, policyFor, availablePlaces } from "@/lib/plan-quality";
import { visitReferences } from "@/data/travel-reference";
import { visitSchedule } from "@/lib/visit-schedule";

export class PlanError extends Error {
  generation?: PlanResult["generation"];
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

export async function generatePlan(input: PlanRequest, signal: AbortSignal, base?: PlanResult): Promise<PlanResult> {
  if (input.revision?.swap) {
    const selection = prepareSwap(input, base);
    return requestTool("suggest_replacements", swapTool(selection), signal, (data, generation) => {
      const { primary, secondary } = applySwap(selection, data);
      const present = (item: typeof primary) => ({
        ...presentPlan(item.draft, item.request, generation), request: item.request, change: item.change,
      });
      return { ...present(primary), ...(secondary ? { alternative: present(secondary) } : {}) };
    });
  }
  preflight(input, places);
  const requirements = planningRequirements(input, places);
  const policy = policyFor(input, places);
  const availableIds = new Set(availablePlaces(input, places).map(place => place.id));
  if (requirements.requiredPlaceIds.some(id => !availableIds.has(id))) throw new PlanError("CONFLICTING_REQUIREMENTS", "需要的游览体验与日期、室内、体力或预算条件冲突，请调整条件。尚未调用模型。", 422);
  if (requirements.shoppingOnly && input.duration === "两日游") throw new PlanError("INSUFFICIENT_SHOPPING_DATA", "目前购物资料集中在新街口一个商圈，不能可靠地编成两天不重复的路线。请改为半日/一日，或补充其他兴趣。尚未调用模型。", 422);
  if (requirements.singleDestination && input.duration === "两日游") throw new PlanError("INSUFFICIENT_DATA", "你只选择了一处目的地，目前不能将同一地点重复编成两天路线。请缩短时长或补充其他地点。尚未调用模型。", 422);
  const capacity = (input.duration === "半日游" || policy.lowWalking ? 2 : 3) * (input.duration === "两日游" ? 2 : 1);
  if (requirements.requiredPlaceIds.length > capacity) throw new PlanError("CONFLICTING_REQUIREMENTS", "点名的主要目的地超过这次时长的建议数量，请减少地点或增加游玩时间。尚未调用模型。", 422);
  const candidates = selectPlanningPlaces(input, places);
  if (candidates.length < (input.duration === "两日游" ? 2 : 1)) throw new PlanError("INSUFFICIENT_DATA", "符合偏好的地点数量不足，请放宽条件或缩短时长。尚未调用模型。",422);
  const singleStop = requirements.shoppingOnly || requirements.singleDestination || candidates.length === 1;
  const context = candidates.map(place => ({ ...planningContext(place, places), visitReference: visitReferences[place.id], dailyAvailability: visitSchedule(place.id, input) }));
  return requestTool("submit_itinerary", {
    system: plannerPrompt,
    parameters: itinerarySchema(input, candidates.map(place => place.id), policy.lowWalking, singleStop),
    payload: { request: input, requirements, policy, basePlan: base ? { title: base.title, summary: base.summary, days: base.days, budgetAdvice: base.budgetAdvice, tips: base.tips } : undefined, cityBackground: requirements.shoppingOnly ? [] : cityChapters, places: context },
  }, signal, (data, generation) => {
    const draft = parsePlanDraft(unwrapItinerary(data, input, policy.lowWalking, singleStop), input, candidates.map(place => place.id));
    assertRequiredStops(requirements.requiredPlaceIds, draft.days.flatMap(day => day.stops.filter(stop => !stop.optional).map(stop => stop.placeId)));
    if (requirements.sightseeing && requirements.food && !singleStop) {
      for (const day of draft.days) {
        const min = input.duration === "半日游" || policy.lowWalking ? 1 : 2;
        if (day.stops.length < min || !day.stops.some(s => s.placeId !== "kexiang") || !/鸭|汤包|锅贴|牛肉|糕|豆腐|馄饨|小笼|面条|皮肚|元宵|糖芋|烧卖|烧饼/.test(day.meal)) {
          throw new QualityError("UNSATISFIED_INTERESTS", "本次建议没有同时覆盖游览和具体南京风味，已保留输入，没有自动重试。",502);
        }
      }
    }
    return presentPlan(draft, input, generation);
  }).catch(error => {
    // 只剥离已识别的排除项，保留其他限制。备选仍需通过完整行程校验。
    const generic = places.filter(p => policy.excluded.includes(p.id))
      .reduce((s,p) => s.replaceAll(p.name, ""), input.interests);
    const simple = requirements.food && requirements.sightseeing && !input.revision && !requirements.requiredPlaceIds.length &&
      input.duration !== "半日游" && !policy.indoorOnly &&
      !generic.replace(/第一次|头一回|头一趟|初来|首次|头次|好玩的|地方|去过了|逛过了|不想再去|小吃|初次|初访|来|到|南京|旅游|旅行|好吃的|推荐|给我|一些|些|特色|景点|美食|想看|想吃|和|与|经典|必去|热门|当地|请|[，。、！？,!?\s]/g,"");
    if (!simple || !(error instanceof PlanError) || !["INVALID_AI_OUTPUT","UNSATISFIED_INTERESTS","UNSATISFIED_CONSTRAINTS"].includes(error.code)) throw error;
    try { return firstVisitGuide(input, error.generation); } catch { throw error; }
  });
}

function firstVisitGuide(input: PlanRequest, generation: PlanResult["generation"]) {
  const routes = [
    { ids: ["fuzimiao","laomendong"], theme: "秦淮城南的文庙与街巷", meal: "夫子庙附近用鸭血粉丝汤配小笼汤包。下午逛老门东时，按食量分一份牛肉锅贴，先看菜单和排队情况。" },
    { ids: ["zhongshanling","xuanwuhu"], theme: "钟山与湖岸", meal: "离开钟山后再吃午饭，可选一份盐水鸭配米饭和时蔬。下午到玄武湖，只走一段湖岸，晚餐可在出园后找一碗皮肚面。" },
  ];
  const days = routes.slice(0, input.duration === "两日游" ? 2 : 1).map(({ ids,theme,meal }, d) => ({
    day: d+1, theme, meal, stops: ids.map((id,i) => {
      const p = places.find(place => place.id === id)!;
      return { placeId:id, period:i ? "下午" : "上午", optional:false, reason:p.description,
        activities:p.highlights.slice(0,2).map(h => h.detail), transition:p.practical.arrival };
    }),
  }));
  return presentPlan({
    title:"本地参考路线 · 初访南京", summary:"模型结果未通过校验，以下路线来自本地资料，已按日期和预算复核，未再次调用模型。建议先确认从出发地进城和返程的时间。",
    days, budgetAdvice:["先留出正餐和进城、返程的费用。","场馆另购票和购物按需安排。"], tips:["出发前核实开放情况和预约要求。"],
  }, input, generation);
}

async function requestTool(name: string, tool: { system: string; parameters: object; payload: object }, signal: AbortSignal,
  validate: (data: unknown, generation: PlanResult["generation"]) => PlanResult): Promise<PlanResult> {
  const started = Date.now();
  let config: ReturnType<typeof getAIConfig>;
  try { config = getAIConfig(); } catch {
    throw new PlanError("AI_NOT_CONFIGURED", "服务端模型配置不完整，请检查本地环境配置并重启服务。", 503);
  }
  let upstream: Response;
  try {
    upstream = await fetch(new URL("/beta/chat/completions", config.endpoint).href, {
      method: "POST", cache: "no-store", redirect: "error", signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
      body: JSON.stringify({
        model: config.model, stream: false, max_tokens: 6000,
        thinking: { type: "disabled" }, temperature: 0.3,
        tools: [{ type: "function", function: { name, strict: true, parameters: tool.parameters } }],
        tool_choice: { type: "function", function: { name } },
        messages: [{ role: "system", content: tool.system }, { role: "user", content: JSON.stringify(tool.payload) }],
      }),
    });
  } catch {
    if (signal.aborted) throw new PlanError("TIMEOUT", "生成已取消或等待超时，请稍后重试。", 504);
    throw new PlanError("UPSTREAM_UNAVAILABLE", "暂时无法连接模型服务，请稍后重试。", 502);
  }
  if (!upstream.ok) {
    // 不返回上游原始错误，避免意外暴露密钥或服务端细节。
    const errors: Record<number, [string, string, number]> = {
      401: ["AI_AUTH_FAILED", "模型服务认证失败，请检查 API Key 后重启服务。", 503],
      402: ["AI_BALANCE_REQUIRED", "模型账户余额不足，请检查 API 账户额度。", 503],
      429: ["AI_RATE_LIMITED", "模型服务繁忙或请求过于频繁，请稍后重试。", 429],
    };
    const [code, message, status] = errors[upstream.status] || ["UPSTREAM_ERROR", "模型服务暂时无法完成请求，请稍后重试。", 502];
    throw new PlanError(code, message, status);
  }
  let generation: PlanResult["generation"] = { model: config.model, elapsedMs: Date.now() - started };
  let rawArguments: string | undefined;
  try {
    const payload = await upstream.json();
    const usage = payload.usage;
    generation = { model: config.model, elapsedMs: Date.now() - started, ...(usage && [usage.prompt_tokens, usage.completion_tokens, usage.total_tokens].every(n => Number.isInteger(n) && n >= 0) ? { usage: { promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens, totalTokens: usage.total_tokens } } : {}) };
    const choice = payload.choices?.[0];
    const calls = choice?.message?.tool_calls;
    if (!["stop", "tool_calls"].includes(choice?.finish_reason) || !Array.isArray(calls) || calls.length !== 1 || calls[0].function?.name !== name || typeof calls[0].function.arguments !== "string") throw new Error("Incomplete");
    rawArguments = calls[0].function.arguments;
    return validate(JSON.parse(calls[0].function.arguments), generation);
  } catch (error) {
    if (process.env.EVAL_CAPTURE_OUTPUTS === "1") {
      // 仅显式开启的本地评估使用；默认不记录用户原文，不向浏览器返回。
      try { const fs = await import("node:fs/promises"); await fs.mkdir(".local/evaluations", { recursive: true }); await fs.writeFile(`.local/evaluations/rejected-${Date.now()}.json`, JSON.stringify({ tool: name, rawArguments, reason: error instanceof Error ? error.message : "Unknown" }), "utf8"); } catch {}
    }
    const failure = signal.aborted ? new PlanError("TIMEOUT", "等待超时，没有自动再次调用模型。", 504) : error instanceof QualityError ? new PlanError(error.code, error.message, error.status) : error instanceof Error && error.message === "UNSATISFIED_INTERESTS" ? new PlanError("UNSATISFIED_INTERESTS", "模型结果遗漏了你明确要求的地点或购物安排，已阻止展示不匹配的攻略。没有自动再次调用模型。", 502) : new PlanError("INVALID_AI_OUTPUT", "模型未返回可用的行程，没有自动再次调用模型。", 502);
    failure.generation = generation; throw failure;
  }
}

function presentPlan(draft: PlanDraft, input: PlanRequest, generation: PlanResult["generation"]): PlanResult {
  const selected = new Set(draft.days.flatMap(day => day.stops.map(stop => stop.placeId)));
  const quality = assessPlan(draft, input, places);
  return {
    ...draft,
    generation, quality,
    warnings: [
      "停留时长是编辑参考，不含转场、排队与餐休；按天气和体力灵活调整。",
      `每人 ${input.budget} 元是预算目标，门票、餐饮和交通的实际支出需另核实，尚未汇总报价。`,
      `历史文化资料整理于 ${contentReviewedAt}；${input.date} 的开放、预约与实际交通请在出发前确认。`,
    ],
    sources: places.filter(place => selected.has(place.id)).map(place => ({
      id: place.id, name: place.name, description: place.description, region: place.region, image: place.image,
      durationMinutes: place.practical.durationMinutes, effort: place.practical.effort,
      arrival: visitReferences[place.id]?.entry || place.practical.arrival,
      ticket: visitReferences[place.id] ? `${visitReferences[place.id].booking} ${visitReferences[place.id].ticketYuan !== undefined ? `成人参考${visitReferences[place.id].ticketYuan}元；` : ""}${visitReferences[place.id].ticketScope}。核对于${visitReferences[place.id].checkedAt}。` : place.practical.ticket,
      reminder: visitReferences[place.id] ? `${visitReferences[place.id].opening} ${place.practical.reminder}` : place.practical.reminder,
      references: [...place.sources, ...(visitReferences[place.id] && !place.sources.some(source => source.url === visitReferences[place.id].source.url) ? [visitReferences[place.id].source] : [])],
    })),
  };
}
