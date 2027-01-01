const B = "M0 0V-6H2.6A1.6 1.6 0 0 1 3.6 -3.1A1.7 1.7 0 0 1 2.8 0ZM1.4 -4.8V-3.6H2.4A.6 .6 0 0 0 2.4 -4.8ZM1.4 -2.5V-1.2H2.6A.65 .65 0 0 0 2.6 -2.5Z";
const M = "M0 0V-6H1.5L2.9 -3.2L4.3 -6H5.8V0H4.5V-3.6L3.35 -1.4H2.45L1.3 -3.6V0Z";
/** [shape, width, degrees clockwise from the top] */
const LETTERS: [string, number, number][] = [[B, 4.4, 17], [M, 5.8, 45], [B, 4.4, 73]];

/**
 * The compass in its ring. `letters` puts BMB in the green part, for 48 pixels and up; smaller, they blur, so the
 * plain one has a thicker ring instead. On its own so the login pages can show it without loading the menus.
 * The same drawing is in src/app/apple-icon.png (with letters) and src/app/icon.svg (plain).
 */
export default function LogoMark({ className = "", letters }: { className?: string; letters?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden="true">
      <g transform="translate(31.7 32.4) scale(.84) translate(-30.4 -33.5)">
        <path className="fill-strong" fillRule="evenodd" d="M30.76 9.21A23.81 23.81 0 1 1 30.75 9.21ZM45.1 17.6Q46.3 17.2 45.9 18.4L36.7 37.1Q36.4 37.7 35.8 38L15.3 49.4Q14.2 49.8 14.6 48.7L25 28.6Q25.3 28 25.9 27.7Z" />
        <circle className="fill-accent" cx="30.8" cy="33.1" r="2.8" />
      </g>
      <path className="fill-strong" d={letters ? "M59.46 38.85A28.3 28.3 0 1 1 25.15 4.54L25.88 7.45A25.3 25.3 0 1 0 56.55 38.12Z" : "M59.94 38.97A28.8 28.8 0 1 1 25.03 4.06L26.05 8.13A24.6 24.6 0 1 0 55.87 37.95Z"} />
      <path className="fill-accent stroke-accent" strokeWidth="1.4" strokeLinejoin="round" d="M32.00 1.00A31 31 0 0 1 63.00 32.00L54.60 32.00A22.6 22.6 0 0 0 32.00 9.40Z" />
      {letters && LETTERS.map(([d, w, deg]) => <path key={deg} className="fill-on-accent" fillRule="evenodd" d={d} transform={`translate(32 32) rotate(${deg}) translate(${-w / 2} -23.9)`} />)}
    </svg>
  );
}
