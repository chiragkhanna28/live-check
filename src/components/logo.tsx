import { useId } from "react";
import { cn } from "@/lib/utils";

/** The app logo, inline so it needs no request. */
export function Logo({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 512 512" className={cn("size-9 shrink-0", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C4DFF" />
          <stop offset="1" stopColor="#4316C4" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${id})`} />
      <g transform="translate(256 256) scale(1.18) translate(-260 -252)">
        <path d="M391.7 231.6A138 138 0 1 1 280.4 120.3" fill="none" stroke="#fff" strokeWidth="34" strokeLinecap="round" />
        <path d="M197 265l42 42 70-77" fill="none" stroke="#fff" strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="353.6" cy="158.4" r="42" fill="#3FE3A4" />
      </g>
    </svg>
  );
}
