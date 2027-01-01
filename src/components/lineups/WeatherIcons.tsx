import { cx } from "@/components/ui";
import type { Sky } from "@/lib/data/weather";

/** Filled weather icons that move a little. The motion and colors are the `wx-` rules in globals.css; it stops for people who ask for less motion. */
const svg = (className: string | undefined, d: React.ReactNode) => <svg viewBox="0 0 32 32" className={cx("wx shrink-0", className)} fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{d}</svg>;
type P = { className?: string };

const CLOUD = "M9.5 22a5.5 5.5 0 0 1-.4-11 7.5 7.5 0 0 1 14.3 1.8A4.7 4.7 0 0 1 23 22z";
const Cloud = ({ y = 0, dark }: { y?: number; dark?: boolean }) => <g transform={`translate(0 ${y})`}><path className={cx("wx-drift", dark ? "wx-cloud-dark" : "wx-cloud")} d={CLOUD} /></g>;
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const Sun = () => (
  <>
    <g className="wx-spin wx-sun-line" strokeWidth={2.4}>{RAYS.map((a) => <path key={a} d="M16 3v3" transform={`rotate(${a} 16 16)`} />)}</g>
    <circle className="wx-sun" cx="16" cy="16" r="6.5" />
  </>
);
const MOON = "M24.5 19.5A10 10 0 0 1 12.5 7.5a10 10 0 1 0 12 12z";
/** Each falling piece starts at its own moment. */
const late = (s: number) => ({ animationDelay: `${-s}s` });

const SKY: Record<Sky, React.ReactNode> = {
  clear: <Sun />,
  partly: <><g transform="translate(-3 -4) scale(.85)"><Sun /></g><g transform="translate(5.5 7) scale(.82)"><Cloud /></g></>,
  cloudy: <><g transform="translate(11 1) scale(.62)"><path className="wx-drift-back wx-cloud-dark" d={CLOUD} /></g><Cloud y={3} /></>,
  fog: <><Cloud y={-5} /><g className="wx-fog" strokeWidth={2.4}><path className="wx-drift" d="M6 21.5h17" /><path className="wx-drift-back" d="M9 26h17" /></g></>,
  rain: <><g className="wx-rain" strokeWidth={2.4}>{[10, 16, 22].map((x, i) => <path key={x} className="wx-fall" style={late(i * 0.5)} d={`M${x} 20l-1.2 3.5`} />)}</g><Cloud y={-3.5} dark /></>,
  snow: <><g className="wx-snow">{[10, 16, 22].map((x, i) => <circle key={x} className="wx-fall wx-slow" style={late(i * 1.1)} cx={x} cy="21" r="1.7" />)}</g><Cloud y={-3.5} /></>,
  storm: <><path className="wx-flash wx-sun" d="M17.5 16l-5.5 7.5h4L14.5 30l6.5-8.5h-4.2l2.2-5.5z" /><Cloud y={-3.5} dark /></>,
};

export function SkyIcon({ sky, night, className }: P & { sky: Sky; night?: boolean }) {
  if (!night || (sky !== "clear" && sky !== "partly")) return svg(className, SKY[sky]);
  return svg(className, sky === "clear"
    ? <><path className="wx-rock wx-moon" d={MOON} /><circle className="wx-twinkle wx-moon" cx="22" cy="7" r="1.5" /><circle className="wx-twinkle wx-moon" style={late(1.5)} cx="26.5" cy="12.5" r="1.1" /></>
    : <><g transform="translate(-3 -4) scale(.85)"><path className="wx-rock wx-moon" d={MOON} /></g><g transform="translate(5.5 7) scale(.82)"><Cloud /></g></>);
}
/** Takes the text's color, so it turns yellow with a wind warning. */
export const WindIcon = ({ className }: P) => svg(className, (
  <g stroke="currentColor" strokeWidth={2.4}>
    <path className="wx-gust" pathLength={100} d="M4 12h14a3.8 3.8 0 1 0-3.6-5" />
    <path className="wx-gust" style={late(0.5)} pathLength={100} d="M4 17.5h20a3.8 3.8 0 1 1-3.6 5" />
    <path className="wx-gust" style={late(1)} pathLength={100} d="M4 23h9" />
  </g>
));
export const DropIcon = ({ className }: P) => svg(className, <path className="wx-bob wx-drop" d="M16 4s8.5 8.6 8.5 14.8a8.5 8.5 0 0 1-17 0C7.5 12.6 16 4 16 4z" />);
/** Takes the drop's place when it's snow. */
export const FlakeIcon = ({ className }: P) => svg(className, (
  <g className="wx-spin wx-flake" strokeWidth={2.2}>{[0, 60, 120, 180, 240, 300].map((a) => <path key={a} d="M16 16V4M12.5 6l3.5 3.5L19.5 6" transform={`rotate(${a} 16 16)`} />)}</g>
));
/** A domed stadium: the roof, then lights that glow between the columns under its curved edge. */
export const DomeIcon = ({ className }: P) => svg(className, (
  <>
    <path className="wx-glow wx-sun" d="M4 20.5q12-3.5 24 0V25H4z" />
    <path stroke="var(--wx-cloud-dark)" strokeWidth={1.8} d="M4 20v5M8.6 19v6M13.5 18.5V25M18.5 18.5V25M23.4 19v6M28 20v5" />
    <path className="wx-cloud-dark" d="M2 24.5h28V27H2z" />
    <path className="wx-cloud" d="M1.8 20C1.8 11.5 8 5.5 16 5.5S30.2 11.5 30.2 20q-14.2-4-28.4 0z" />
  </>
));
