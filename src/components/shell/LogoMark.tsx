const B = "M0 0V-6H2.6A1.6 1.6 0 0 1 3.6 -3.1A1.7 1.7 0 0 1 2.8 0ZM1.4 -4.8V-3.6H2.4A.6 .6 0 0 0 2.4 -4.8ZM1.4 -2.5V-1.2H2.6A.65 .65 0 0 0 2.6 -2.5Z";
const M = "M0 0V-6H1.5L2.9 -3.2L4.3 -6H5.8V0H4.5V-3.6L3.35 -1.4H2.45L1.3 -3.6V0Z";
/** [shape, width, degrees clockwise from the top] */
const ARC: [string, number, number][] = [[B, 4.4, 22], [M, 5.8, 43.6], [B, 4.4, 65.2]];

/**
 * The compass. `letters` puts BMB in a thicker green arc, for 48 pixels and up; smaller, it blurs.
 * On its own so the login pages can show it without loading the menus. The same drawing is in src/app/apple-icon.png.
 */
export default function LogoMark({ className = "", letters }: { className?: string; letters?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden="true">
      <path className="fill-strong" fillRule="evenodd" d="M31.7 3.5A29 29 0 1 0 60.4 30.7H53.8A22.4 22.4 0 0 0 31.7 10.1ZM45.1 17.6Q46.3 17.2 45.9 18.4L36.7 37.1Q36.4 37.7 35.8 38L15.3 49.4Q14.2 49.8 14.6 48.7L25 28.6Q25.3 28 25.9 27.7Z" />
      <path className="fill-accent" d={letters ? "M34.5 .97A31.6 31.6 0 0 1 62.4 27.6H54.9A24.2 24.2 0 0 0 34.5 8.4Z" : "M34.5 2.6A30 30 0 0 1 61.1 27.6H55.9A24.9 24.9 0 0 0 34.5 7.8Z"} />
      <circle className="fill-accent" cx="30.8" cy="33.1" r="2.8" />
      {letters && ARC.map(([d, w, deg]) => <path key={deg} className="fill-on-accent" fillRule="evenodd" d={d} transform={`translate(31.2 32.4) rotate(${deg}) translate(0 -25.15) scale(.92) translate(${-w / 2} 0)`} />)}
    </svg>
  );
}
