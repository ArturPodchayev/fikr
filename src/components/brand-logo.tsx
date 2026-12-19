/** Логотип fikrhaq: слово + знак «q-галочка» (design/team/fikrhaq-v4/logo). */
export function BrandLogo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline font-extrabold tracking-[-0.04em] ${className ?? ""}`}>
      fikr<span className="text-accent">ha</span>
      <svg
        viewBox="0 0 920 1000"
        aria-hidden
        className="ml-[0.04em] inline-block h-[0.72em] w-auto self-center text-accent"
      >
        <circle cx="300" cy="485" r="198" fill="none" stroke="currentColor" strokeWidth="146" />
        <path
          d="M501 293V868L820 549"
          fill="none"
          stroke="currentColor"
          strokeWidth="152"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="sr-only">q</span>
    </span>
  );
}
