/** The compass. On its own so the login pages can show it without loading the menus. */
export default function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`shrink-0 ${className}`} aria-hidden="true">
      <path className="fill-strong" fillRule="evenodd" d="M31.7 3.5A29 29 0 1 0 60.4 30.7H53.8A22.4 22.4 0 0 0 31.7 10.1ZM45.1 17.6Q46.3 17.2 45.9 18.4L36.7 37.1Q36.4 37.7 35.8 38L15.3 49.4Q14.2 49.8 14.6 48.7L25 28.6Q25.3 28 25.9 27.7Z" />
      <path className="fill-accent" d="M34.5 2.6A30 30 0 0 1 61.1 27.6H55.9A24.9 24.9 0 0 0 34.5 7.8Z" />
      <circle className="fill-accent" cx="30.8" cy="33.1" r="2.8" />
    </svg>
  );
}
