import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Class name helper used by Blok components (same as Blok's src/lib/utils.ts). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
