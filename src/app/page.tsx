import Image from "next/image";
import Link from "next/link";
import { PlaceCard } from "@/components/place-card";
import { places } from "@/data/places";

export default function HomePage() {
  return <>
    <section className="hero"><Image src="/images/places/qinhuai_night/f72bf7740a71.webp" alt="南京秦淮河城市风光" fill priority sizes="100vw" className="hero-image" /><div className="hero-shade" /><div className="container hero-content"><span className="badge">我的家乡 · 南京</span><h1>遇见南京，<br />随时换个去处。</h1><p>先按你的兴趣排好行程。下午突然下雨？选中受影响的一站，看看换去哪里，比较时间和门票，再把新路线存进手机。</p><div className="actions"><Link className="button" href="/planner">开始规划</Link><Link className="button secondary" href="/explore">探索金陵</Link></div><small>当前覆盖精选地点，交通、费用与开放安排需在出发前核实。</small></div></section>
    <section className="container section"><span className="eyebrow">EXPLORE NANJING</span><h2>先认识这座城</h2><p className="intro">从明代帝陵到湖岸街巷，点开一处目的地，读懂它的来历与值得细看的故事。</p><div className="grid">{places.filter(place => ["mingxiaoling", "xuanwuhu", "laomendong"].includes(place.id)).map(place => <PlaceCard key={place.id} place={place} />)}</div></section>
  </>;
}
