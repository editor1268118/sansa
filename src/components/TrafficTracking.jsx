import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { track } from "../utils/analytics";
let lastView = "";
export default function TrafficTracking() {
  const { pathname, key } = useLocation();
  useEffect(() => {
    if (lastView !== key) {
      lastView = key;
      track("pageview");
    }
    const click = (e) => {
      if (e.target.closest?.('a[href^="tel:"]')) track("phone_click");
    };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, [pathname, key]);
  return null;
}
