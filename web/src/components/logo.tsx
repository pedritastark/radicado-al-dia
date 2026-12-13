import { FaScaleBalanced } from "react-icons/fa6";
import { marca } from "@/lib/fuentes";

/** La marca: la balanza de la justicia y "LitiGO", con "GO" resaltado. */
export function Logo({ tamano = "md", className = "" }: { tamano?: "md" | "lg"; className?: string }) {
  const grande = tamano === "lg";
  return (
    <span className={`${marca.className} inline-flex items-center ${grande ? "gap-3" : "gap-2"} ${className}`}>
      <FaScaleBalanced aria-hidden className={grande ? "size-10 sm:size-11" : "size-5"} />
      <span className={`font-extrabold tracking-[-0.04em] ${grande ? "text-4xl sm:text-5xl" : "text-xl"}`}>
        Liti<span className="opacity-60">GO</span>
      </span>
    </span>
  );
}
