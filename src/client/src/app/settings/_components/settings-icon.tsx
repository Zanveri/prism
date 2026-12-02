import type { ComponentProps } from "react";

import { LucideSlidersHorizontalIcon } from "@/components/ui/lucide-animated-registry";

/**
 * O ícone de Configurações (`sliders-horizontal` de `lucide-animated.com`).
 */
export function SettingsIcon(props: ComponentProps<"svg">) {
  return <LucideSlidersHorizontalIcon data-icon="settings" {...props} />;
}
