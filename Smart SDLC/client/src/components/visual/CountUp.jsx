import React, { useEffect, useRef, useState } from "react";

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Eases a number from 0 up to `target` when it first shows, and from the old value to a new one after. */
export const useCountUp = (target, duration = 900) => {
  const to = Number(target) || 0;
  const [shown, setShown] = useState(() => (reducedMotion() ? to : 0));
  const current = useRef(shown);

  useEffect(() => {
    if (reducedMotion()) {
      current.current = to;
      setShown(to);
      return undefined;
    }
    const from = current.current;
    const start = performance.now();
    let frame;
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const next = from + (to - from) * (1 - Math.pow(1 - t, 3)); // ease-out cubic
      current.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, duration]);

  return shown;
};

/**
 * Shows a number counting up. Accepts a number or a string like "46%" or "12";
 * anything else (such as "—") is shown as it is.
 */
const CountUp = ({ value, duration }) => {
  const match =
    typeof value === "number" && Number.isFinite(value)
      ? [null, String(value), ""]
      : typeof value === "string"
        ? value.match(/^(\d+(?:\.\d+)?)(%?)$/)
        : null;
  const shown = useCountUp(match ? Number(match[1]) : 0, duration);
  if (!match) return value ?? null;
  const decimals = (match[1].split(".")[1] || "").length;
  return (
    <>
      {shown.toFixed(decimals)}
      {match[2]}
    </>
  );
};

export default CountUp;
