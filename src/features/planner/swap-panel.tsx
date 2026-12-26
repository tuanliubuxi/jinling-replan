import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { PlanRequest, PlanResult } from "@/lib/plan-contract";
import { GenerationStats } from "./generation-stats";
import styles from "./swap-panel.module.css";

type Props = {
  result: PlanResult; input: PlanRequest; preview: PlanResult | null; target: string;
  choose: (id: string) => void; submit: (request: PlanRequest) => void; adopt: (plan: PlanResult | null) => void;
  waiting: boolean; error: string; seconds: number; pending: boolean; resume: () => void;
};
const signed = (delta: number) => delta > 0 ? "+" + delta : String(delta);
export function SwapPanel({ result, input, preview, target, choose, submit, adopt, waiting, error, seconds, pending, resume }: Props) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (target || preview) panel.current?.scrollIntoView({ block: "start" });
  }, [target, preview]);
  const find = (id: string) => result.sources.find(p => p.id === id)!;
  const selected = result.days[0].stops.find(s => s.placeId === target);
  const route = preview ?? result;
  const station = (plan: PlanResult, id: string) => plan.sources.find(p => p.id === id)!.name;
  const choices = preview ? [preview, ...(preview.alternative ? [preview.alternative] : [])] : [];
  return <section className={styles.panel} aria-label="局部调整" ref={panel}>
    <span className="eyebrow">CHANGE ONE STOP</span>
    <h3>{preview ? "换站预览 · 首选路线" : selected ? selected.period + " · 换掉" + find(target).name : "计划有变？只换一站"}</h3>
    <p>{preview ? "采用后更新行程，其余站点和时段保留。" : "选一个主要站点，其余地点、时段和顺序保持不变。"}全天预算仍为每人 {input.budget} 元。</p>
    <div className={styles.route}>
      {route.days[0].stops.map(stop =>
        <button key={stop.placeId} type="button" disabled={stop.optional || waiting || pending || !!preview}
          aria-pressed={preview ? preview.change?.toId === stop.placeId : target === stop.placeId} onClick={() => choose(stop.placeId)}>
          <span>{stop.period} · {stop.optional ? "备选" : preview ? preview.change?.toId === stop.placeId ? "建议改去" : "保留" : target ? target === stop.placeId ? "待替换" : "保留" : "选择"}</span>
          <strong>{station(route, stop.placeId)}</strong>
        </button>)}
    </div>
    {selected && !preview && <form key={target} onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      submit({ ...input, revision: { baseRequestId: result.requestId!, instruction: String(fields.get("preference")).trim() || "按原时段另选一处",
        ...(result.change?.alternative ? { alternative: true } : {}),
        swap: { targetId: target, indoor: fields.has("indoor"), easy: fields.has("easy"), free: fields.has("free") } } });
    }}>
      <fieldset disabled={waiting || pending} className={styles.options}>
        <legend>只对新站生效</legend>
        <label><input type="checkbox" name="indoor"/>室内避雨</label>
        <label><input type="checkbox" name="easy"/>步行轻松</label>
        <label><input type="checkbox" name="free"/>已知免票</label>
      </fieldset>
      <label htmlFor="preference">想换成什么体验？（选填）</label>
      <textarea id="preference" name="preference" maxLength={300} disabled={waiting || pending} rows={2} placeholder="例如，想知道六朝人怎么生活" />
      <small>先检查时段、门票和体力。通过后调用一次 DeepSeek，最多给出两个选择。确认前保留原版。</small>
      {error && <div role="alert" className="error-message">{error}</div>}
      {waiting ? <p role="status">正在准备换站建议，已等待 {seconds} 秒…</p> :
        pending ? <button type="button" className="button" onClick={resume}>继续查看换站建议</button> :
        <div className="actions"><button className="button" type="submit">生成替换建议</button>
          <button type="button" className="text-button" onClick={() => choose("")}>取消</button></div>}
    </form>}
    {preview && <>
      <p role="status">原站：{find(target).name}。选择下方方案并点击“采用”后保存新版。</p>
      <div className={styles.choices}>
        {choices.map(option => {
          const change = option.change!;
          const place = option.sources.find(p => p.id === change.toId)!;
          const stop = option.days[0].stops.find(s => s.placeId === place.id)!;
          return <article key={place.id} className={styles.choice}>
            <Image src={place.image} alt={place.name} width={480} height={200} loading="eager" />
            <div>
              <span className="eyebrow">{change.alternative ? "另一种选择" : "首选"} · {place.region}</span>
              <h4><Link href={"/explore/" + place.id}>{place.name} ↗</Link></h4>
              <p className={styles.path}>{option.days[0].stops.map(s => station(option, s.placeId)).join(" → ")}</p>
              <p>建议停留 {place.durationMinutes.join("–")} 分钟 · {place.effort}</p>
              <div className={styles.delta}><strong>全天 {option.quality?.days[0].totalReferenceMinutes} 分钟（{signed(change.minutes)}）</strong>
                <strong>{change.tickets === null ? "门票差额待核实" : "成人门票 " + signed(change.tickets) + " 元"}</strong></div>
              <p>{stop.reason}</p>
              <p className={styles.evidence}><b>依据</b>　{change.evidence}</p>
              {!change.evidence.includes(stop.activities[0]) && <p>{stop.activities[0]}</p>}
              <p>{place.ticket}</p>
              <small>{change.schedule}</small>
              <details><summary>查看衔接与资料出处</summary><p>{stop.transition}</p>
                {option.quality?.days[0].legs.filter(leg => leg.from === place.name || leg.to === place.name).map(leg =>
                  <p key={leg.from}>{leg.from} → {leg.to} · 预留 {leg.minutes.join("–")} 分钟</p>)}
                {place.references.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.title} ↗</a>)}
              </details>
              <button type="button" className="button" onClick={() => adopt(option)}>采用{place.name}</button>
            </div>
          </article>;
        })}
      </div>
      <small>差额相对原版。全天参考时间按主要站点最短停留、转场与餐休预留计算，未接入实时交通。</small>
      {!!preview.change?.excluded.length && <details><summary>为什么没选其他地点？</summary>{preview.change.excluded.map(reason => <p key={reason}>{reason}</p>)}</details>}
      <GenerationStats generation={preview.generation}/>
      <button type="button" className="text-button" onClick={() => adopt(null)}>放弃建议，保留原版</button>
    </>}
  </section>;
}
