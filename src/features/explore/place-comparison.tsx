"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Place } from "@/types/place";
import styles from "./place-comparison.module.css";

const comparisons = {
  museums: {
    label: "南博和市博",
    question: "想去中山东路看展，还是去朝天宫逛院落？",
    choices: [
      {
        id: "nanjing-museum", clue: "中山东路 · 展厅与文物",
        note: "大家常说的“南博”在中山东路。常设展免费，出发前请通过院方渠道实名预约。",
      },
      {
        id: "chaotian-palace", clue: "朝天宫 · 古建与院落",
        note: "南京市博物馆在朝天宫。想看棂星门和古建筑中轴线，认准这里。公共外部空间和二进收费区请分开核对。",
      },
    ],
  },
  walls: {
    label: "看展和登城",
    question: "想进展厅读一块城砖，还是登上城墙看湖？",
    choices: [
      {
        id: "citywall-museum", clue: "中华门附近 · 室内看展",
        note: "从砖上的铭文读懂城墙怎样建成，可以去中华门附近的展厅。入馆和登城是两项独立安排。",
      },
      {
        id: "citywall", clue: "玄武湖周边 · 户外登城",
        note: "想从高处看湖，可选神策门至太平门一带的城段。沿途有台阶，出发前请核对具体登城入口和票务。",
      },
    ],
  },
};

type Group = keyof typeof comparisons;

// 只对容易混淆的叫法补充对照。南博、朝天宫、南京城墙博物馆等明确名称仍直接搜索。
export function comparisonFor(query: string): Group | undefined {
  const name = query.replace(/\s/g, "");
  if (/^(南京博物馆|南京市博物院|南博物馆|南博和市博)$/.test(name)) return "museums";
  if (/^(南京城墙|城墙|(?:南京)?明城墙博物馆|(?:南京)?城墙博物院|城墙看展|登城)$/.test(name)) return "walls";
}

export function PlaceComparison({ places, suggested }: { places: Place[]; suggested?: Group }) {
  const [group, setGroup] = useState<Group | undefined>(suggested);
  const [selected, setSelected] = useState<string>();
  const current = group && comparisons[group];
  const choice = current?.choices.find(item => item.id === selected);
  const destination = choice && places.find(place => place.id === choice.id);

  return <section className={styles.guide} aria-label="南京别走错">
    <div className={styles.bar}>
      <strong>南京别走错</strong>
      {(Object.keys(comparisons) as Group[]).map(key => (
        <button key={key} type="button" aria-expanded={key === group} onClick={() => {
          setGroup(group === key ? undefined : key);
          setSelected(undefined);
        }}>
          {comparisons[key].label} <span aria-hidden="true">{group === key ? "−" : "+"}</span>
        </button>
      ))}
    </div>
    {current && <div className={styles.panel}>
      <h3>{current.question}</h3>
      <div className={styles.pair}>
        {current.choices.map(item => {
          const place = places.find(place => place.id === item.id);
          if (!place) return null;
          return <button type="button" key={item.id} className={styles.choice}
            aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
            <Image src={place.image} alt="" width={144} height={96} sizes="(max-width: 700px) 84px, 144px" />
            <span><strong>{place.name}</strong><small>{item.clue}</small></span>
          </button>;
        })}
      </div>
      <div aria-live="polite">
        {destination && choice ? <div className={styles.result}>
          <p><strong>{destination.name}</strong>　{choice.note}</p>
          <div className={styles.links}>
            <a href={destination.sources[0].url} target="_blank" rel="noreferrer">{destination.sources[0].title} ↗</a>
            <Link href={`/explore/${destination.id}`}>查看详情</Link>
            <Link className={styles.plan} href={`/planner?interest=${encodeURIComponent(`想游览${destination.name}`)}`}>带入规划 ↗</Link>
          </div>
        </div> : <p className={styles.hint}>选一张图，看看具体去哪里。</p>}
      </div>
    </div>}
  </section>;
}
