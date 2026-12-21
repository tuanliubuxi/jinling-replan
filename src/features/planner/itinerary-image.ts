import { placeImages, type PlaceImage } from "@/data/place-images";
import { getPlace } from "@/data/places";
import { transferReserve, visitReferences } from "@/data/travel-reference";
import type { PlanResult } from "@/lib/plan-contract";

export type ItineraryImage = {
  url: string;
  filename: string;
  width: number;
  height: number;
  description: string;
  missingPhotos: boolean;
};

const WIDTH = 400;
const wine = "#58251d";
const rust = "#8a4225";
const muted = "#725949";
const gold = "#f3ce88";
const paper = "#fff9ef";
const font = '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

// Only local, credited photographs may enter the canvas. A failed image must
// never prevent the itinerary text from being saved.
function thumbnail(photo: PlaceImage | undefined, signal: AbortSignal) {
  return new Promise<HTMLCanvasElement | null>(resolve => {
    if (!photo?.src.startsWith("/images/places/") || signal.aborted) return resolve(null);
    const image = new Image();
    const timer = window.setTimeout(cancel, 5000);
    function finish(value: HTMLCanvasElement | null) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      image.onload = image.onerror = null;
      resolve(value);
    }
    function cancel() { finish(null); }
    signal.addEventListener("abort", cancel, { once: true });
    image.crossOrigin = "anonymous";
    image.onerror = cancel;
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        const scale = Math.min(246 / image.naturalWidth, 204 / image.naturalHeight);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return cancel();
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        finish(canvas);
      } catch { cancel(); }
    };
    image.src = photo.src;
  });
}

function tripDate(value: string | undefined, offset: number) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "";
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export async function makeItineraryImage(result: PlanResult, signal: AbortSignal) {
  // Read ids, dates, numbers and enumerated time slots only. Titles, prompt,
  // starting point and all model-written prose can contain private details.
  const days = result.days.map((day, i) => ({
    date: tripDate(result.request?.date, i),
    minutes: result.quality?.days[i]?.totalReferenceMinutes,
    stops: day.stops.map(stop => {
      const place = getPlace(stop.placeId);
      if (!place) throw new Error("未找到本站资料");
      return {
        place, photo: placeImages[place.id]?.[0], visit: visitReferences[place.id],
        optional: stop.optional, changed: result.change?.toId === place.id,
        period: ["上午", "下午", "傍晚", "夜间"].includes(stop.period) ? stop.period : "",
      };
    }),
  }));
  const stops = days.flatMap(day => day.stops);
  const pictures = await Promise.all(stops.map(stop => thumbnail(stop.photo, signal)));
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器无法生成图片");
  const credits = stops.filter((_, i) => pictures[i]);
  const description: string[] = [];

  // Measure with the same fonts and widths as the final draw. There is no
  // fixed stop height, including for long venue names and booking rules.
  function paint(c: CanvasRenderingContext2D, draw: boolean) {
    let y = 0;
    let index = 0;
    function box(x: number, top: number, width: number, height: number, color: string, radius = 0) {
      if (!draw) return;
      c.fillStyle = color;
      c.beginPath();
      if (radius && c.roundRect) c.roundRect(x, top, width, height, radius);
      else c.rect(x, top, width, height);
      c.fill();
    }
    function text(value: string, x: number, top: number, width: number, size: number, color = wine, bold = false) {
      if (draw) description.push(value);
      c.font = `${bold ? 700 : 400} ${size}px ${font}`;
      c.textBaseline = "top";
      c.fillStyle = color;
      const lines: string[] = [];
      let row = "";
      for (const char of value) {
        if (row && c.measureText(row + char).width > width && !/[。！？，、）]/.test(char)) {
          lines.push(row);
          row = "";
        }
        row += char;
      }
      if (row) lines.push(row);
      const lineHeight = Math.ceil(size * 1.5);
      if (draw) lines.forEach((line, i) => c.fillText(line, x, top + i * lineHeight));
      return top + lines.length * lineHeight;
    }

    box(0, 0, WIDTH, 106, wine);
    box(22, 21, 3, 61, gold);
    text("金陵随行    /    NANJING", 38, 20, 338, 12, gold, true);
    const duration = days.length === 2 ? "两日" : result.request?.duration === "半日游" ? "半日" : "一日";
    const version = result.change || result.request?.revision ? "  ·  已调整" : "";
    text(`南京${duration}行程${version}`, 36, 46, 340, 24, "#fffaf0", true);
    y = 124;
    days.forEach((day, d) => {
      text(`第 ${d + 1} 天`, 20, y, 95, 18, wine, true);
      if (day.date) text(day.date, 109, y + 3, 255, 15, rust, true);
      y += 31;
      if (day.minutes !== undefined) {
        y = text(`主要安排约 ${day.minutes} 分钟，含餐休和到达、返程预留`, 20, y, 360, 13, muted) + 5;
      }
      day.stops.forEach((stop, i) => {
        const { place, visit } = stop;
        if (i > 0) {
          const prev = day.stops[i - 1].place;
          const [min, max] = transferReserve(prev.region, place.region);
          box(27, y, 2, 31, "#d9b986");
          y = text(`${prev.region === place.region ? "同片区" : "跨区"}转场预留 ${min}–${max} 分钟${stop.optional ? "（另计）" : ""}`, 44, y + 6, 330, 13, muted) + 7;
        }
        const photo = pictures[index++];
        const top = y + 6;
        const x = photo ? 126 : 32;
        const w = WIDTH - 32 - x;
        const label = [String(i + 1).padStart(2, "0"), stop.period, place.region, stop.optional && "可选", stop.changed && "已换站"].filter(Boolean).join("  ·  ");
        if (photo && draw) {
          const width = photo.width / 3;
          const height = photo.height / 3;
          c.drawImage(photo, 32 + (82 - width) / 2, top + 16 + (68 - height) / 2, width, height);
        }
        let bottom = text(label, x, top + 14, w, 12, rust, true);
        bottom = text(place.name, x, bottom + 2, w, 18, wine, true);
        const [low, high] = place.practical.durationMinutes;
        const price = visit?.ticketYuan === undefined ? "票价待核实" : `参考票价 ${visit.ticketYuan} 元`;
        bottom = text(`停留 ${low}–${high} 分钟 · ${price}`, x, bottom + 3, w, 13, muted);
        const reminder = visit?.booking || place.practical.ticket;
        y = text(reminder, 32, Math.max(bottom + 8, top + 92), 336, 13, "#594638") + 12;
        // Draw behind the content now that the actual panel height is known.
        if (draw) {
          c.save();
          c.globalCompositeOperation = "destination-over";
          box(16, top, 368, y - top, stop.changed ? "#f9e8c5" : "#ffffff", 12);
          c.restore();
        }
      });
      y += 22;
    });

    box(20, y, 360, 1, "#d6b98a");
    y = text("费用与出行提醒", 20, y + 17, 360, 17, wine, true) + 6;
    const quality = result.quality;
    if (quality) {
      y = text(`每人建议准备 ${quality.suggestedReserveYuan} 元（门票 ${quality.knownTicketsYuan} 元 + 餐饮和市内交通 ${quality.suggestedReserveYuan - quality.knownTicketsYuan} 元）`, 20, y, 360, 14, rust, true) + 4;
      y = text("仅计主要站点，未核价门票、购物与可选项目另计。", 20, y, 360, 13, muted);
    }
    y = text("转场时间仅供参考。出发前核实开放时间、票价和余票。", 20, y, 360, 13, muted) + 17;
    if (credits.length) {
      y = text("图片与作者 · 图片许可及来源如下", 20, y, 360, 11, muted, true) + 3;
      for (const { place, photo } of credits) {
        const source = photo.sourceUrl.includes("/wiki/File:") ? "Wikimedia Commons · File:" + decodeURIComponent(photo.sourceUrl.split("/wiki/File:").pop()!) : photo.sourceUrl;
        y = text(`${place.name} · ${photo.author} · ${photo.license} · ${source}`, 20, y, 360, 10, muted) + 3;
      }
      const licenses = new Set(credits.map(stop => stop.photo.licenseUrl));
      for (const license of licenses) y = text(license, 20, y, 360, 10, muted);
    }
    box(0, y + 16, WIDTH, 5, "#c58642");
    return y + 21;
  }

  const height = paint(ctx, false);
  const scale = Math.min(3, 7900 / height);
  canvas.width = Math.ceil(WIDTH * scale);
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  paint(ctx, true);
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH + 1, height + 1);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("浏览器无法导出图片");
  return {
    blob, width: canvas.width, height: canvas.height,
    filename: ["金陵随行", days[0]?.date, result.change || result.request?.revision ? "调整版" : "行程卡"].filter(Boolean).join("-") + ".png",
    description: description.join("。"), missingPhotos: pictures.some(image => !image),
  };
}
