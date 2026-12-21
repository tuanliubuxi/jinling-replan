"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { PlanResult } from "@/lib/plan-contract";
import type { ItineraryImage } from "./itinerary-image";
import styles from "./portable-itinerary.module.css";

export function PortableItinerary({ result }: { result: PlanResult }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [preview, setPreview] = useState<ItineraryImage | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);

  // Closing or switching versions invalidates pending work and releases the PNG.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let url: string | undefined;
    setError(false);
    setPreview(null);
    void import("./itinerary-image")
      .then(({ makeItineraryImage }) => makeItineraryImage(result, controller.signal))
      .then(image => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(image.blob);
        setPreview({ ...image, url });
      })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, result]);

  return (
    <section className={styles.panel} aria-label="保存行程">
      <div>
        <h3>把行程带在身边</h3>
        <p>将当前版本存成一张长图，没网也能看。仅在本机生成，省去出发位置和原始需求。</p>
      </div>
      <button type="button" className="button" onClick={() => {
        dialog.current?.showModal();
        setOpen(true);
      }}>生成行程卡</button>
      <dialog ref={dialog} aria-labelledby={titleId} className={styles.dialog}
        onClose={() => { setOpen(false); setPreview(null); setError(false); }}>
        <div className={styles.toolbar}>
          <h3 id={titleId}>便携行程卡</h3>
          <button type="button" onClick={() => dialog.current?.close()}>关闭预览</button>
        </div>
        {error ? (
          <p role="alert" className={styles.message}>图片生成失败，请关闭后重试，或直接截屏保存当前行程。</p>
        ) : preview ? (
          <>
            <div className={styles.actions}>
              <a className="button" href={preview.url} download={preview.filename}>下载 PNG</a>
              <p>手机可长按下图保存。<br />分享前请确认出行日期和地点。</p>
            </div>
            {preview.missingPhotos && <p className={styles.message} role="status">部分照片加载失败，已保留对应站点的文字。</p>}
            <div className={styles.scroll} tabIndex={0} role="region" aria-label="行程卡图片预览">
              {/* A native image lets mobile browsers offer their own long-press menu. */}
              <img src={preview.url} alt={preview.description} width={preview.width} height={preview.height} />
            </div>
          </>
        ) : <p className={styles.message} role="status">正在排版行程卡…</p>}
      </dialog>
    </section>
  );
}
