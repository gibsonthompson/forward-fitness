// A small drawing of a route. No streets, so lists stay fast and work offline.
import { useMemo } from "react";
import { routePath } from "../lib/runTracker";
import { decodePolyline } from "../lib/shareWidget";

export default function RouteThumb(props) {
  const size = props.size || 54;
  const d = useMemo(() => {
    const all = decodePolyline(props.route), step = Math.max(1, Math.floor(all.length / 120));
    return routePath(all.filter((p, i) => i % step === 0 || i === all.length - 1), 100, 100, 16).d;
  }, [props.route]);
  return (
    <span aria-hidden="true" style={Object.assign({ width: size, height: size, borderRadius: 14, background: "#fff1e6", flexShrink: 0, display: "block" }, props.style)}>
      <svg viewBox="0 0 100 100" width="100%" height="100%"><path d={d} fill="none" stroke={props.color || "#ea580c"} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}
