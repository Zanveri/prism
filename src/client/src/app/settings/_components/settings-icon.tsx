import type { ComponentProps } from "react";
import { SlidersHorizontal } from "lucide-react";

import { cn } from "@/lib/utils/cn";

/**
 * O ícone de Configurações (`SlidersHorizontal` de `lucide-react`).
 */
export function SettingsIcon({ className, width = 16, height = 16, strokeWidth = 2, ...props }: ComponentProps<"svg">) {
  return <SlidersHorizontal width={width} height={height} strokeWidth={strokeWidth} aria-hidden="true" data-icon="settings" className={cn("flex-none", className)} {...props} />;
}
