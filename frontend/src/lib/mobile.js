import { useSyncExternalStore } from "react";
import { isNative } from "./server";

// "Phone interface" = the Android app, or any window narrower than a tablet.
// The Windows app has a 1000px minimum width, so it can never match this.
const mq = typeof matchMedia !== "undefined" ? matchMedia("(max-width: 767px)") : null;
export const isMobileNow = () => isNative() || !!mq?.matches;
export function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      mq?.addEventListener?.("change", cb);
      return () => mq?.removeEventListener?.("change", cb);
    },
    isMobileNow
  );
}
