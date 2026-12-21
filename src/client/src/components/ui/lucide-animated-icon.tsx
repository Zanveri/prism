import { motion, MotionConfig, useAnimation, type MotionStyle, type SVGMotionProps, type Transition, type Variants } from "motion/react";
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export type AnimatedIconControls = ReturnType<typeof useAnimation>;
export type AnimatedIconProps = ComponentProps<"svg">;

/**
 * Seletor do controle interativo que envolve o ícone: no Prism, quem recebe o ponteiro do usuário
 * é o botão, item de menu, aba ou linha da árvore — passar o mouse ali dispara a animação do ícone
 * `lucide-animated`, respeitando estados `disabled` e `aria-disabled`.
 */
const HOVER_TRIGGER =
  'button, a, label, summary, [role="button"], [role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"], [role="tab"], [role="treeitem"], [role="option"], .group';

function isTriggerDisabled(el: Element): boolean {
  return el.matches(':disabled, [aria-disabled="true"]');
}

export function useAnimatedIconControls() {
  const controls = useAnimation();
  const ref = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const target = svg.closest(HOVER_TRIGGER) ?? svg;

    const onEnter = () => {
      if (!isTriggerDisabled(target)) void controls.start("animate");
    };
    const onLeave = () => {
      void controls.start("normal");
    };

    target.addEventListener("mouseenter", onEnter);
    target.addEventListener("mouseleave", onLeave);
    return () => {
      target.removeEventListener("mouseenter", onEnter);
      target.removeEventListener("mouseleave", onLeave);
    };
  }, [controls]);

  return { ref, controls };
}

type LucideAnimatedProps = Omit<AnimatedIconProps, "children"> & {
  iconName: string;
  svgVariants?: Variants;
  svgTransition?: Transition;
  svgStyle?: MotionStyle;
  children: ReactNode | ((controls: AnimatedIconControls) => ReactNode);
};

/**
 * Base para os ícones animados da biblioteca `lucide-animated.com` (`motion/react`), adaptada ao
 * tamanho padrão de 16×16 do Prism e sem envoltório `<div>` extra para manter alinhamento em botões,
 * menus e testes SSR.
 */
export function LucideAnimated({
  iconName,
  svgVariants,
  svgTransition,
  svgStyle,
  className,
  width = 16,
  height = 16,
  strokeWidth = 2,
  style,
  children,
  // Propriedades de evento de HTML que colidem com a assinatura do `motion.svg`.
  onAnimationStart: _onAnimationStart,
  onDrag: _onDrag,
  onDragStart: _onDragStart,
  onDragEnd: _onDragEnd,
  ...rest
}: LucideAnimatedProps) {
  void _onAnimationStart;
  void _onDrag;
  void _onDragStart;
  void _onDragEnd;
  const { ref, controls } = useAnimatedIconControls();
  const mergedStyle: MotionStyle | undefined = svgStyle ? { ...svgStyle, ...(style as MotionStyle) } : (style as MotionStyle | undefined);
  // Em testes SSR (sem DOM ou com `window` simulado sem `addEventListener`), renderiza `<svg>` puro
  // dentro de `<MotionConfig isStatic>` para evitar listeners de resize e `style="transform:none"` injetado.
  const isNonDomEnvironment = typeof window === "undefined" || typeof window.addEventListener !== "function";

  if (isNonDomEnvironment) {
    return (
      <MotionConfig isStatic>
        <svg
          width={width}
          height={height}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          data-icon={iconName}
          data-lucide-animated="true"
          style={style}
          className={cn("flex-none overflow-visible", className)}
          {...rest}
        >
          {typeof children === "function" ? children(controls) : children}
        </svg>
      </MotionConfig>
    );
  }

  return (
    <motion.svg
      ref={ref}
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={iconName}
      data-lucide-animated="true"
      initial={svgVariants ? "normal" : undefined}
      animate={svgVariants ? controls : undefined}
      variants={svgVariants}
      transition={svgTransition}
      style={mergedStyle}
      className={cn("flex-none overflow-visible", className)}
      {...(rest as SVGMotionProps<SVGSVGElement>)}
    >
      {typeof children === "function" ? children(controls) : children}
    </motion.svg>
  );
}
