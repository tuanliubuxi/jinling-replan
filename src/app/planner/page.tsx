import { PlannerForm } from "@/features/planner/planner-form";

export const metadata = { title: "规划行程" };

export default async function PlannerPage({ searchParams }: { searchParams: Promise<{ interest?: string | string[] }> }) {
  const interest = (await searchParams).interest;
  const initialInterests = typeof interest === "string" ? interest.slice(0, 500) : "";
  return <section className="container section planner"><span className="eyebrow">YOUR NANJING JOURNEY</span><h1>这次，你想怎样遇见南京？</h1><p className="intro">安排看点、停留、用餐与转场。一日游还可以单独换一站，先比较时间和门票，再决定是否采用。</p><PlannerForm key={initialInterests} initialInterests={initialInterests} /></section>;
}
