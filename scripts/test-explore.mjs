import { chromium, devices, expect } from "@playwright/test";
import { loadModule } from "../tests/load-module.mjs";
import { mkdir } from "node:fs/promises";

const base = process.env.SMOKE_BASE_URL || "http://127.0.0.1:3110";
const { places } = loadModule("../src/data/places.ts");
const { placeImages } = loadModule("../src/data/place-images.ts");
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  for (const mobile of [false, true]) {
    const context = await browser.newContext(mobile ? devices["Pixel 7"] : { viewport: { width: 1440, height: 1000 } });
    let planRequests = 0;
    await context.route("**/api/plan**", route => { planRequests++; return route.abort(); });
    const page = await context.newPage();
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${base}/explore`);
    await expect(page.locator(".destination-card")).toHaveCount(30);
    const guide = page.getByRole("region", { name: "南京别走错" });
    const search = page.locator("#place-search");
    const choose = async (button) => {
      if (mobile) await button.tap();
      else await button.press("Enter");
    };
    const verifySelection = async (id) => {
      const place = places.find(item => item.id === id);
      const button = guide.getByRole("button", { name: place.name });
      await choose(button);
      await expect(button).toHaveAttribute("aria-pressed", "true");
      await expect(guide.locator("button[aria-pressed=true]")).toHaveCount(1);
      await expect(guide.getByRole("link", { name: place.sources[0].title })).toHaveAttribute("href", place.sources[0].url);
      await expect(guide.getByRole("link", { name: "查看详情" })).toHaveAttribute("href", `/explore/${id}`);
      const href = await guide.getByRole("link", { name: /带入规划/ }).getAttribute("href");
      expect(new URL(href, base).searchParams.get("interest")).toBe(`想游览${place.name}`);
      expect(await guide.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    };
    // 默认只显示入口。切组或更换搜索词后，不能沿用上一站的跳转与来源。
    await expect(guide.getByRole("heading")).toHaveCount(0);
    await choose(guide.getByRole("button", { name: "南博和市博" }));
    await verifySelection("chaotian-palace");
    await choose(guide.getByRole("button", { name: "看展和登城" }));
    await expect(guide.getByRole("link")).toHaveCount(0);
    await verifySelection("citywall");
    await search.fill("南京博物馆");
    await expect(guide.locator("img")).toHaveCount(2);
    await expect(guide.getByRole("link")).toHaveCount(0);
    await verifySelection("nanjing-museum");
    await verifySelection("chaotian-palace");
    await search.fill("南京明城墙博物馆");
    await expect(guide.getByRole("link")).toHaveCount(0);
    await verifySelection("citywall-museum");
    await choose(guide.getByRole("link", { name: /带入规划/ }));
    await expect(page.locator("#interests")).toHaveValue("想游览南京城墙博物馆");
    expect(planRequests).toBe(0);
    await page.goto(`${base}/explore`);
    await search.fill("无匹配的景点");
    await expect(guide).toHaveCount(0);
    await expect(page.locator(".empty-collection")).toBeVisible();
    await search.fill("南博");
    await expect(guide).toHaveCount(0);
    await expect(page.locator(".destination-card")).toHaveCount(1);
    await expect(page.locator(".destination-card h3")).toHaveText("南京博物院");
    await page.locator("#place-search").fill("");
    await page.getByRole("button", { name: "美食街巷", exact: true }).click();
    await expect(page.locator(".destination-card")).toHaveCount(3);
    await page.getByRole("button", { name: "全部", exact: true }).click();
    await page.locator("#place-region").selectOption("钟山片区");
    await expect(page.locator(".destination-card")).toHaveCount(3);
    await page.goto(`${base}/explore/mingxiaoling`);
    await expect(page.locator(".gallery-thumbnails button")).toHaveCount(placeImages.mingxiaoling.length);
    await page.getByRole("button", { name: "下一张图片", exact: true }).click();
    await expect(page.locator(".gallery-count")).toHaveText(`2 / ${placeImages.mingxiaoling.length}`);
    await page.locator(".gallery-open").click();
    await expect(page.locator("dialog")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".gallery-count")).toHaveText(`3 / ${placeImages.mingxiaoling.length}`);
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).not.toBeVisible();
    await expect(page.locator(".gallery-open")).toBeFocused();
    if (mobile) {
      await page.locator(".gallery-stage").evaluate(element => {
        const start = new Event("touchstart", { bubbles: true }); Object.defineProperty(start, "touches", { value: [{ clientX: 280 }] }); element.dispatchEvent(start);
        const end = new Event("touchend", { bubbles: true }); Object.defineProperty(end, "changedTouches", { value: [{ clientX: 100 }] }); element.dispatchEvent(end);
      });
      await expect(page.locator(".gallery-count")).toHaveText(`4 / ${placeImages.mingxiaoling.length}`);
      await expect(page.locator("dialog")).not.toBeVisible();
    }
    await page.locator(".gallery-credit summary").click();
    await expect(page.locator(".gallery-credit a").first()).toHaveAttribute("href", /^https:\/\/commons.wikimedia.org\//);
    await page.waitForFunction(() => { const photo = document.querySelector(".gallery-open img"); return photo?.complete && photo.naturalWidth > 0; });
    await mkdir(".local/previews", { recursive: true });
    await page.screenshot({ path: `.local/previews/gallery-${mobile ? "mobile" : "desktop"}.jpg`, fullPage: false });
    if (errors.length) throw new Error(errors.join("\n"));
    await context.close(); console.log(`${mobile ? "Mobile" : "Desktop"}: place comparison, planning handoff, search, category, region, gallery, lightbox and credits passed`);
  }
  for (const place of places) {
    const response = await fetch(`${base}/explore/${place.id}`);
    if (response.status !== 200) throw new Error(`Page failed: ${place.id}`);
    const html = await response.text();
    const links = html.match(/href="https:\/\/www\.bilibili\.com\/video\/BV1[0-9a-zA-Z]{9}\/[^"]*"/g) || [];
    expect(links.length).toBeGreaterThanOrEqual(1);
    expect(links.length).toBeLessThanOrEqual(3);
    if (place.id === "yuyuan") expect(links.join()).toContain("?p=6");
    for (const photo of placeImages[place.id] || []) {
      const image = await fetch(base + photo.src);
      if (!image.ok || !(image.headers.get("content-type") || "").includes("image/")) throw new Error(`Image failed: ${photo.src}`);
    }
  }
  for (const id of ["mingwalang", "hongmiao", "sangi-lane", "nanhu", "yanziji"]) {
    const response = await fetch(`${base}/explore/${id}`);
    if (response.status !== 404) throw new Error(`Removed destination still accessible: ${id}`);
  }
  console.log("All 30 detail pages and registered images returned successfully; no model calls");
} finally { await browser.close(); }
