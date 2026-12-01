const nav = typeof navigator !== "undefined" ? navigator : {};
const lowEnd =
  (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) ||
  (nav.deviceMemory && nav.deviceMemory <= 4) ||
  (typeof window !== "undefined" &&
    !!window.matchMedia &&
    window.matchMedia("(pointer: coarse)").matches);

let slow = !!lowEnd;

export function createFrameGovernor() {
  let prev = 0,
    ema = 0,
    n = 0;
  return {
    get slow() {
      return slow;
    },
    skip(now, lastRendered) {
      if (!slow) {
        if (prev && now > 3000 && !document.hidden) {
          const dt = now - prev;
          if (dt < 200) {
            ema = n ? ema + (dt - ema) * 0.1 : dt;
            if (++n >= 60 && ema > 26) slow = true;
          } else {
            n = 0;
          }
        }
        prev = now;
        return false;
      }
      return !!lastRendered && now - lastRendered < 28;
    },
  };
}
