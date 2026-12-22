import type { PlanDraft, PlanRequest } from "@/lib/plan-contract";
import type { Place } from "@/types/place";
import type { planningRequirements } from "@/lib/planning-context";
import { visitSchedule } from "@/lib/visit-schedule";
import { visitReferences, transferReserve } from "@/data/travel-reference";
import { affirmative, namesFor } from "@/lib/place-match";

type Requirements = ReturnType<typeof planningRequirements>;
type Day = PlanDraft["days"][number];
const periods = ["上午", "下午", "傍晚", "夜间"];

// 只用本次检索结果。模型文本不参与补写，保留原有业务校验作为最终裁决。
export function localItinerary(input: PlanRequest, candidates: Place[], needs: Requirements,
  lowWalking: boolean, accept: (draft: PlanDraft) => boolean) {
  const query = input.interests;
  if (input.revision || /过敏|忌口|清真|素食|吃素|不吃|不喝|轮椅|无障碍|第[一二12]天|[0-9]时|\d+点|\d+:|赶车|赶飞机/.test(query)) return;
  const days = input.duration === "两日游" ? 2 : 1;
  const half = input.duration === "半日游";
  const required = new Set(needs.requiredPlaceIds);
  // 没有可识别的主题或地点时，不把默认排序当成个性化结果。
  const themes = new Set(candidates.flatMap(p=>p.themes.filter(theme=>affirmative(query,theme))));
  if (!required.size && !needs.sightseeing && !needs.food && !themes.size) return;
  if (needs.foodOnly || (needs.food && !input.budget)) return;
  const only = needs.singleDestination || needs.shoppingOnly || /只去这|只去那|不要其他|不加其他/.test(query);
  const max = half || lowWalking ? 2 : 3;
  const min = !half && !lowWalking && !only && needs.sightseeing && candidates.length >= days*2 ? 2 : 1;
  const target = only ? required.size : Math.min(candidates.length, Math.max(required.size, (half || lowWalking ? 1 : 2) * days));
  const pool = candidates.filter(p => !only || required.has(p.id));
  const schedule = new Map(pool.map(p => [p.id, visitSchedule(p.id, input)]));
  const fixed = new Map<string,string>();
  for (const clause of query.split(/[，。；、,;]/)) {
    const slots = periods.filter(t => clause.includes(t));
    const mentioned = pool.filter(p => namesFor(p).some(n => clause.includes(n)));
    if (slots.length && (slots.length !== 1 || mentioned.length !== 1)) return;
    if (slots.length) fixed.set(mentioned[0].id,slots[0]);
  }
  const used = new Set<string>();
  const route: Day[] = [];
  let remaining = 3000;
  let validations = 24;
  function search(index: number, total: number): boolean {
    if (--remaining < 0) return false;
    if (index === days) {
      if (used.size !== total || [...required].some(id => !used.has(id))) return false;
      if (themes.size && !pool.some(p=>used.has(p.id) && p.themes.some(t=>themes.has(t)))) return false;
      if (--validations < 0) { remaining = 0; return false; }
      return accept({
        title: "本地参考路线 · " + input.duration,
        summary: "模型结果未通过校验，已用本次筛选的地点重新试排，未再次调用模型。已检查已识别的地点、开放规则、体力和已知票价。请核对其他偏好与出行安排。",
        days: route.slice(), budgetAdvice: ["先核对各站票务和优惠条件。","另留餐饮与往返交通费用。"],
        tips: ["请核实临时闭馆、预约和当天交通。"],
      });
    }
    const left = total - used.size;
    const count = Math.ceil(left / (days-index));
    for (const size of [count,count-1,count+1]) {
      const rest = left-size;
      if (size<min || size>max || rest<(days-index-1)*min || rest>(days-index-1)*max) continue;
      const chosen: Place[] = [];
      const stops: Day["stops"] = [];
      function fill(minutes: number, next: number): boolean {
        if (--remaining < 0) return false;
        if (stops.length === size) {
          if (needs.sightseeing && chosen.every(p=>p.category==="美食街巷")) return false;
          if (needs.ming && index===days-1 && !pool.some(p=>used.has(p.id) && p.themes.includes("明代"))) return false;
          const meal = !input.budget ? "自带餐食和饮水，提前确认允许用餐的区域。" :
            `在${chosen[0].region}附近留时间休息。` + (needs.food ? (index ? "可尝尝盐水鸭配米饭，按食量点菜。" : "可尝尝鸭血粉丝汤和牛肉锅贴，先看菜单再点餐。") : chosen[0].foodNote);
          route.push({ day:index+1, theme:chosen.map(p=>p.name).join(" → "), meal, stops:stops.slice() });
          if (search(index+1,total)) return true;
          route.pop();
          return false;
        }
        const prev = chosen.at(-1);
        const order = pool.filter(p=>!used.has(p.id)).sort((a,b)=>
          Number(required.has(b.id))-Number(required.has(a.id)) ||
          Number(prev?.region===b.region)-Number(prev?.region===a.region));
        for (const p of order) {
          if (remaining<=0) return false;
          if (!schedule.get(p.id)?.[index].available) continue;
          const slot = fixed.get(p.id);
          const time = slot ? periods.indexOf(slot) : p.id==="qinhuai_night" ? Math.max(2,next) : next;
          if (time<next || time>=periods.length || (time>=2 && visitReferences[p.id]?.daytimeOnly)) continue;
          const sum = minutes+p.practical.durationMinutes[0]+(prev ? transferReserve(prev.region,p.region)[0] : 0);
          if (sum>(half ? 180 : 540)) continue;
          used.add(p.id);
          chosen.push(p);
          stops.push({placeId:p.id,period:periods[time],optional:false,reason:p.description,
            activities:p.highlights.slice(0,2).map(h=>h.detail),transition:p.practical.arrival});
          if (fill(sum,time+1)) return true;
          stops.pop();
          chosen.pop();
          used.delete(p.id);
        }
        return false;
      }
      if (fill(0,0)) return true;
    }
    return false;
  }
  for (let total=target; total>=Math.max(min*days,required.size); total--) {
    if (search(0,total)) return;
  }
}
