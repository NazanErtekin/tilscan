/**
 * The Tilscan logo and name. The logo is the drawing in icon.svg; on the app's dark
 * screens (`dark`) it goes without its square, which has the same color as the page.
 */
export function Brand({ dark = false, className = "" }: { dark?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 font-semibold ${className}`}>
      <svg viewBox={dark ? "3.5 3.5 25 25" : "0 0 32 32"} className="size-[1.2em] shrink-0" aria-hidden="true">
        {!dark && <rect width="32" height="32" rx="7" className="fill-pine" />}
        <path
          d="M5 11V7a2 2 0 0 1 2-2h4M21 5h4a2 2 0 0 1 2 2v4M27 21v4a2 2 0 0 1-2 2h-4M11 27H7a2 2 0 0 1-2-2v-4"
          fill="none"
          className="stroke-gold"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path d="M10.5 11.5h11M16 11.5V22" fill="none" className="stroke-white" strokeWidth="3.6" strokeLinecap="round" />
      </svg>
      Tilscan
    </span>
  );
}
