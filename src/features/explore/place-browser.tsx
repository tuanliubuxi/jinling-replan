"use client";

import { useState } from "react";
import { PlaceCard } from "@/components/place-card";
import { categories } from "@/data/place-categories";
import type { Place } from "@/types/place";
import { comparisonFor, PlaceComparison } from "./place-comparison";

export function PlaceBrowser({ places }: { places: Place[] }) {
  const [category, setCategory] = useState<string>("全部");
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("全部区域");
  const regions = [...new Set(places.map(place => place.region))];
  const needle = query.trim().toLowerCase();
  const suggested = comparisonFor(needle);
  const filtered = places.filter(place => (category === "全部" || place.category === category || category === "美食街巷" && place.themes.includes("美食")) && (region === "全部区域" || place.region === region) && `${place.name} ${(place.aliases || []).join(" ")} ${place.region} ${place.themes.join(" ")}`.toLowerCase().includes(needle));
  return <>
    <div className="explore-controls"><div className="filter-tabs" role="group" aria-label="按主题浏览">{categories.map(item => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div><div className="place-search"><label className="sr-only" htmlFor="place-search">搜索地点、主题或区域</label><input type="search" id="place-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索明代、秦淮、摄影…" maxLength={100} /></div></div>
    <div className="region-filter"><label htmlFor="place-region">游览区域</label><select id="place-region" value={region} onChange={event => setRegion(event.target.value)}><option>全部区域</option>{regions.map(item => <option key={item}>{item}</option>)}</select></div>
    {(suggested || !needle) && <PlaceComparison key={needle} places={places} suggested={suggested} />}
    <p className="collection-count" role="status">
      {suggested && !filtered.length ? "当前筛选没有直接匹配的地点，可以对照上方两处名称相近的目的地。" : `找到 ${filtered.length} 处目的地 · 停留时长为编辑建议`}
    </p>
    <div className="grid">{filtered.map(place => <PlaceCard key={place.id} place={place} />)}</div>
    {!filtered.length && <div className={suggested ? undefined : "empty-collection"}>
      {!suggested && <><h3>换个关键词，再找找南京</h3><p>试试“美食”“看展”“慢游”，或查看全部目的地。</p></>}
      <button className="button" type="button" onClick={() => { setCategory("全部"); setRegion("全部区域"); setQuery(""); }}>查看全部</button>
    </div>}
  </>;
}
