"use client";

import { useEffect, useState } from "react";
import { cx } from "@/lib/cx";

/**
 * "1,840 / 2,000" under a text box, so a long name or message is never cut off silently: the box has no maxLength
 * (pasting keeps everything) and the form's own check turns down anything over the limit. Follows the field with
 * the given id (uncontrolled fields: listens for typing and the form being reset). Shown once the text reaches
 * `showFrom` characters; red when over the limit.
 */
export default function CharCount({ targetId, max, showFrom = 0 }: { targetId: string; max: number; showFrom?: number }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const field = document.getElementById(targetId) as HTMLInputElement | HTMLTextAreaElement | null;
    if (!field) return;
    const update = () => setCount(field.value.length);
    // After a reset the value changes only once the event has finished.
    const onReset = () => setTimeout(update, 0);
    update();
    field.addEventListener("input", update);
    field.form?.addEventListener("reset", onReset);
    return () => {
      field.removeEventListener("input", update);
      field.form?.removeEventListener("reset", onReset);
    };
  }, [targetId]);

  if (count === 0 || count < showFrom) return null;
  const over = count > max;
  return (
    <span
      aria-live={over ? "polite" : "off"}
      className={cx("ml-auto shrink-0 text-[12px] tabular-nums", over ? "font-medium text-danger" : "text-fg-subtle")}
    >
      {count.toLocaleString("en-IN")} / {max.toLocaleString("en-IN")}
    </span>
  );
}
