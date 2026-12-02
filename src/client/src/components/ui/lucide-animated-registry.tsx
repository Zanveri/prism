import { AnimatePresence, cubicBezier, motion, type Transition, type Variants } from "motion/react";

import { LucideAnimated, type AnimatedIconProps } from "./lucide-animated-icon";

/*
 * Componentes gerados a partir do registro oficial de https://lucide-animated.com/ (pqoqubbw/icons),
 * preservando os caminhos SVG, variantes e transições `motion/react` originais sobre `LucideAnimated`.
 */

const ALIGNLEFT_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 150,
  damping: 15,
  mass: 0.3,
};

export function LucideAlignLeftIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="align-left" {...props}>
      {(controls) => (
        <>
          <motion.line
                      animate={controls}
                      transition={ALIGNLEFT_DEFAULT_TRANSITION}
                      variants={{
                        normal: { x2: 21 },
                        animate: { x2: 21 },
                      }}
                      x1="3"
                      x2="21"
                      y1="6"
                      y2="6"
                    />
          
                    <motion.line
                      animate={controls}
                      transition={ALIGNLEFT_DEFAULT_TRANSITION}
                      variants={{
                        normal: { x2: 15 },
                        animate: { x2: 19 },
                      }}
                      x1="3"
                      x2="15"
                      y1="12"
                      y2="12"
                    />
          
                    <motion.line
                      animate={controls}
                      transition={ALIGNLEFT_DEFAULT_TRANSITION}
                      variants={{
                        normal: { x2: 17 },
                        animate: { x2: 12 },
                      }}
                      x1="3"
                      x2="17"
                      y1="18"
                      y2="18"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const ARROWDOWN_PATH_VARIANTS: Variants = {
  normal: { d: "m19 12-7 7-7-7", translateY: 0 },
  animate: {
    d: "m19 12-7 7-7-7",
    translateY: [0, -3, 0],
    transition: {
      duration: 0.4,
    },
  },
};

const ARROWDOWN_SECOND_PATH_VARIANTS: Variants = {
  normal: { d: "M12 5v14" },
  animate: {
    d: ["M12 5v14", "M12 5v9", "M12 5v14"],
    transition: {
      duration: 0.4,
    },
  },
};

export function LucideArrowDownIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="arrow-down" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m19 12-7 7-7-7"
                      variants={ARROWDOWN_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="M12 5v14"
                      variants={ARROWDOWN_SECOND_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const ARROWLEFT_PATH_VARIANTS: Variants = {
  normal: { d: "m12 19-7-7 7-7", translateX: 0 },
  animate: {
    d: "m12 19-7-7 7-7",
    translateX: [0, 3, 0],
    transition: {
      duration: 0.4,
    },
  },
};

const ARROWLEFT_SECOND_PATH_VARIANTS: Variants = {
  normal: { d: "M19 12H5" },
  animate: {
    d: ["M19 12H5", "M19 12H10", "M19 12H5"],
    transition: {
      duration: 0.4,
    },
  },
};

export function LucideArrowLeftIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="arrow-left" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m12 19-7-7 7-7"
                      variants={ARROWLEFT_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="M19 12H5"
                      variants={ARROWLEFT_SECOND_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const ARROWRIGHT_PATH_VARIANTS: Variants = {
  normal: { d: "M5 12h14" },
  animate: {
    d: ["M5 12h14", "M5 12h9", "M5 12h14"],
    transition: {
      duration: 0.4,
    },
  },
};

const ARROWRIGHT_SECONDARY_PATH_VARIANTS: Variants = {
  normal: { d: "m12 5 7 7-7 7", translateX: 0 },
  animate: {
    d: "m12 5 7 7-7 7",
    translateX: [0, -3, 0],
    transition: {
      duration: 0.4,
    },
  },
};

export function LucideArrowRightIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="arrow-right" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M5 12h14"
                      variants={ARROWRIGHT_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="m12 5 7 7-7 7"
                      variants={ARROWRIGHT_SECONDARY_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const ARROWUP_PATH_VARIANTS: Variants = {
  normal: { d: "m5 12 7-7 7 7", translateY: 0 },
  animate: {
    d: "m5 12 7-7 7 7",
    translateY: [0, 3, 0],
    transition: {
      duration: 0.4,
    },
  },
};

const ARROWUP_SECOND_PATH_VARIANTS: Variants = {
  normal: { d: "M12 19V5" },
  animate: {
    d: ["M12 19V5", "M12 19V10", "M12 19V5"],
    transition: {
      duration: 0.4,
    },
  },
};

export function LucideArrowUpIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="arrow-up" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m5 12 7-7 7 7"
                      variants={ARROWUP_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="M12 19V5"
                      variants={ARROWUP_SECOND_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const BADGEALERT_ICON_VARIANTS: Variants = {
  normal: { scale: 1, rotate: 0 },
  animate: {
    scale: [1, 1.1, 1.1, 1.1, 1],
    rotate: [0, -3, 3, -2, 2, 0],
    transition: {
      duration: 0.5,
      times: [0, 0.2, 0.4, 0.6, 1],
      ease: "easeInOut",
    },
  },
};

export function LucideBadgeAlertIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="badge-alert" svgVariants={BADGEALERT_ICON_VARIANTS} {...props}>
      <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
                <line x1="12" x2="12" y1="8" y2="12" />
                <line x1="12" x2="12.01" y1="16" y2="16" />
    </LucideAnimated>
  );
}

const BAN_CIRCLE_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    transition: {
      duration: 0.3,
      opacity: { duration: 0.1 },
    },
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    transition: {
      duration: 0.4,
      opacity: { duration: 0.1 },
    },
  },
};

const BAN_LINE_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    transition: {
      duration: 0.3,
      opacity: { duration: 0.1 },
    },
  },
  slash: () => ({
    opacity: [0, 1],
    pathLength: [0, 1],
    transition: {
      duration: 0.4,
      opacity: { duration: 0.1 },
    },
  }),
};

export function LucideBanIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="ban" {...props}>
      {(controls) => (
        <>
          <motion.circle
                      animate={controls}
                      cx="12"
                      cy="12"
                      initial="normal"
                      r="10"
                      variants={BAN_CIRCLE_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="m4.9 4.9 14.2 14.2"
                      initial="normal"
                      variants={BAN_LINE_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const BLOCKS_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: { translateX: -4, translateY: 4 },
};

export function LucideBlocksIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="blocks" {...props}>
      {(controls) => (
        <>
          <path d="M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3" />
                    <motion.path
                      animate={controls}
                      d="M14 3h7v7h-7z"
                      variants={BLOCKS_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const BOX_PATH_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    transition: {
      duration: 0.3,
      opacity: { duration: 0.1 },
    },
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    transition: {
      duration: 0.4,
      opacity: { duration: 0.1 },
    },
  },
};

export function LucideBoxIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="box" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"
                      initial="normal"
                      variants={BOX_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="m3.3 7 8.7 5 8.7-5"
                      initial="normal"
                      variants={BOX_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="M12 22V12"
                      initial="normal"
                      variants={BOX_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const CALENDARDAYS_DOTS = [
  { cx: 8, cy: 14 },
  { cx: 12, cy: 14 },
  { cx: 16, cy: 14 },
  { cx: 8, cy: 18 },
  { cx: 12, cy: 18 },
  { cx: 16, cy: 18 },
];

const CALENDARDAYS_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    transition: {
      duration: 0.2,
    },
  },
  animate: (i: number) => ({
    opacity: [1, 0.3, 1],
    transition: {
      delay: i * 0.1,
      duration: 0.4,
      times: [0, 0.5, 1],
    },
  }),
};

export function LucideCalendarDaysIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="calendar-days" {...props}>
      {(controls) => (
        <>
          <path d="M8 2v4" />
                  <path d="M16 2v4" />
                  <rect height="18" rx="2" width="18" x="3" y="4" />
                  <path d="M3 10h18" />
                  <AnimatePresence>
                    {CALENDARDAYS_DOTS.map((dot, index) => (
                      <motion.circle
                        animate={controls}
                        custom={index}
                        cx={dot.cx}
                        cy={dot.cy}
                        fill="currentColor"
                        initial="normal"
                        key={`${dot.cx}-${dot.cy}`}
                        r="1"
                        stroke="none"
                        variants={CALENDARDAYS_VARIANTS}
                      />
                    ))}
                  </AnimatePresence>
        </>
      )}
    </LucideAnimated>
  );
}

const CHARTCOLUMNINCREASING_LINE_VARIANTS: Variants = {
  visible: { pathLength: 1, opacity: 1 },
  hidden: { pathLength: 0, opacity: 0 },
};

export function LucideChartColumnIncreasingIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chart-column-increasing" {...props}>
      {(controls) => (
        <>
          <motion.path
                    animate={controls}
                    custom={1}
                    d="M13 17V9"
                    initial="visible"
                    variants={CHARTCOLUMNINCREASING_LINE_VARIANTS}
                  />
                  <motion.path
                    animate={controls}
                    custom={2}
                    d="M18 17V5"
                    initial="visible"
                    variants={CHARTCOLUMNINCREASING_LINE_VARIANTS}
                  />
                  <path d="M3 3v16a2 2 0 0 0 2 2h16" />
                  <motion.path
                    animate={controls}
                    custom={0}
                    d="M8 17v-3"
                    initial="visible"
                    variants={CHARTCOLUMNINCREASING_LINE_VARIANTS}
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const CHECK_PATH_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    scale: 1,
    transition: {
      duration: 0.3,
      opacity: { duration: 0.1 },
    },
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    scale: [0.5, 1],
    transition: {
      duration: 0.4,
      opacity: { duration: 0.1 },
    },
  },
};

export function LucideCheckIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="check" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M4 12 9 17L20 6"
                      initial="normal"
                      variants={CHECK_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const CHEVRONDOWN_DEFAULT_TRANSITION: Transition = {
  times: [0, 0.4, 1],
  duration: 0.5,
};

export function LucideChevronDownIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chevron-down" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m6 9 6 6 6-6"
                      transition={CHEVRONDOWN_DEFAULT_TRANSITION}
                      variants={{
                        normal: { y: 0 },
                        animate: { y: [0, 2, 0] },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const CHEVRONLEFT_DEFAULT_TRANSITION: Transition = {
  times: [0, 0.4, 1],
  duration: 0.5,
};

export function LucideChevronLeftIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chevron-left" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m15 18-6-6 6-6"
                      transition={CHEVRONLEFT_DEFAULT_TRANSITION}
                      variants={{
                        normal: { x: 0 },
                        animate: { x: [0, -2, 0] },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const CHEVRONRIGHT_DEFAULT_TRANSITION: Transition = {
  times: [0, 0.4, 1],
  duration: 0.5,
};

export function LucideChevronRightIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chevron-right" {...props}>
      {(controls) => (
        <>
          <motion.path
                    animate={controls}
                    d="m9 18 6-6-6-6"
                    transition={CHEVRONRIGHT_DEFAULT_TRANSITION}
                    variants={{
                      normal: { x: 0 },
                      animate: { x: [0, 2, 0] },
                    }}
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const CHEVRONUP_DEFAULT_TRANSITION: Transition = {
  times: [0, 0.4, 1],
  duration: 0.5,
};

export function LucideChevronUpIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chevron-up" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m18 15-6-6-6 6"
                      transition={CHEVRONUP_DEFAULT_TRANSITION}
                      variants={{
                        normal: { y: 0 },
                        animate: { y: [0, -2, 0] },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const CHEVRONSDOWNUP_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 250,
  damping: 25,
};

export function LucideChevronsDownUpIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chevrons-down-up" {...props}>
      {(controls) => (
        <>
          <motion.path
                    animate={controls}
                    d="m7 20 5-5 5 5"
                    initial="normal"
                    transition={CHEVRONSDOWNUP_DEFAULT_TRANSITION}
                    variants={{
                      normal: { translateY: "0%" },
                      animate: { translateY: "-2px" },
                    }}
                  />
                  <motion.path
                    animate={controls}
                    d="m7 4 5 5 5-5"
                    initial="normal"
                    transition={CHEVRONSDOWNUP_DEFAULT_TRANSITION}
                    variants={{
                      normal: { translateY: "0%" },
                      animate: { translateY: "2px" },
                    }}
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const CHEVRONSUPDOWN_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 250,
  damping: 25,
};

export function LucideChevronsUpDownIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="chevrons-up-down" {...props}>
      {(controls) => (
        <>
          <motion.path
                    animate={controls}
                    d="m7 15 5 5 5-5"
                    initial="normal"
                    transition={CHEVRONSUPDOWN_DEFAULT_TRANSITION}
                    variants={{
                      normal: { translateY: "0%" },
                      animate: { translateY: "2px" },
                    }}
                  />
                  <motion.path
                    animate={controls}
                    d="m7 9 5-5 5 5"
                    initial="normal"
                    transition={CHEVRONSUPDOWN_DEFAULT_TRANSITION}
                    variants={{
                      normal: { translateY: "0%" },
                      animate: { translateY: "-2px" },
                    }}
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const CLOCK_HAND_TRANSITION: Transition = {
  duration: 0.6,
  ease: [0.4, 0, 0.2, 1],
};

const CLOCK_HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "100%",
  },
  animate: {
    rotate: 360,
    originX: "0%",
    originY: "100%",
  },
};

const CLOCK_MINUTE_HAND_TRANSITION: Transition = {
  duration: 0.5,
  ease: "easeInOut",
};

const CLOCK_MINUTE_HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "100%",
  },
  animate: {
    rotate: 45,
    originX: "0%",
    originY: "100%",
  },
};

export function LucideClockIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="clock" {...props}>
      {(controls) => (
        <>
          <circle cx="12" cy="12" r="10" />
                    <motion.line
                      animate={controls}
                      initial="normal"
                      transition={CLOCK_HAND_TRANSITION}
                      variants={CLOCK_HAND_VARIANTS}
                      x1="12"
                      x2="12"
                      y1="12"
                      y2="6"
                    />
                    <motion.line
                      animate={controls}
                      initial="normal"
                      transition={CLOCK_MINUTE_HAND_TRANSITION}
                      variants={CLOCK_MINUTE_HAND_VARIANTS}
                      x1="12"
                      x2="16"
                      y1="12"
                      y2="12"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const COPY_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 160,
  damping: 17,
  mass: 1,
};

export function LucideCopyIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="copy" {...props}>
      {(controls) => (
        <>
          <motion.rect
                      animate={controls}
                      height="14"
                      rx="2"
                      ry="2"
                      transition={COPY_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateY: 0, translateX: 0 },
                        animate: { translateY: -3, translateX: -3 },
                      }}
                      width="14"
                      x="8"
                      y="8"
                    />
                    <motion.path
                      animate={controls}
                      d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"
                      transition={COPY_DEFAULT_TRANSITION}
                      variants={{
                        normal: { x: 0, y: 0 },
                        animate: { x: 3, y: 3 },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const CORNERDOWNLEFT_STRETCH_VARIANTS: Variants = {
  normal: { scaleX: 1, x: 0, opacity: 1 },
  animate: {
    scaleX: [1, 1.15, 1],
    x: [0, -2, 0],
    transition: {
      duration: 0.45,
      ease: "easeInOut",
    },
  },
};

export function LucideCornerDownLeftIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="corner-down-left" svgVariants={CORNERDOWNLEFT_STRETCH_VARIANTS} {...props}>
      <path d="M4 15h12a4 4 0 0 0 4-4V4" />
              <path d="m9 20-5-5 5-5" />
    </LucideAnimated>
  );
}

const CURSORCLICK_CURSOR_VARIANTS: Variants = {
  initial: { x: 0, y: 0 },
  hover: {
    x: [0, 0, -3, 0],
    y: [0, -4, 0, 0],
    transition: {
      duration: 1,
      bounce: 0.3,
    },
  },
};

const CURSORCLICK_LINE_VARIANTS: Variants = {
  initial: { opacity: 1, x: 0, y: 0 },
  spread: (custom: { x: number; y: number }) => ({
    opacity: [0, 1, 0, 0, 0, 0, 1],
    x: [0, custom.x, 0, 0],
    y: [0, custom.y, 0, 0],
    transition: {
      type: "spring",
      stiffness: 70,
      damping: 10,
      mass: 0.4,
    },
  }),
};

export function LucideCursorClickIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="cursor-click" {...props}>
      {(controls) => (
        <>
          <motion.path
            animate={controls}
            d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"
            variants={CURSORCLICK_CURSOR_VARIANTS}
          />
          <motion.path
            animate={controls}
            custom={{ x: 1, y: -1 }}
            d="M14 4.1 12 6"
            variants={CURSORCLICK_LINE_VARIANTS}
          />
          <motion.path
            animate={controls}
            custom={{ x: -1, y: 0 }}
            d="m5.1 8-2.9-.8"
            variants={CURSORCLICK_LINE_VARIANTS}
          />
          <motion.path
            animate={controls}
            custom={{ x: -1, y: 1 }}
            d="m6 12-1.9 2"
            variants={CURSORCLICK_LINE_VARIANTS}
          />
          <motion.path
            animate={controls}
            custom={{ x: 0, y: -1 }}
            d="M7.2 2.2 8 5.1"
            variants={CURSORCLICK_LINE_VARIANTS}
          />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideDatabaseBackupIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="database-backup" {...props}>
      {(controls) => (
        <>
          <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M3 12a9 3 0 0 0 5 2.69" />
                  <path d="M21 9.3V5" />
                  <path d="M3 5v14a9 3 0 0 0 6.47 2.88" />
          
                  <motion.g
                    animate={controls}
                    style={{ transformOrigin: "17.5px 17px" }}
                    transition={{ duration: 0.6, ease: "easeInOut" }}
                    variants={{
                      normal: { rotate: 0 },
                      animate: { rotate: 360 },
                    }}
                  >
                    <path d="M12 12v4h4" />
                    <path d="M13 20a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5c-1.33 0-2.54.54-3.41 1.41L12 16" />
                  </motion.g>
        </>
      )}
    </LucideAnimated>
  );
}

const DELETE_LID_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: { y: -1.1 },
};

const DELETE_SPRING_TRANSITION: Transition = {
  type: "spring",
  stiffness: 500,
  damping: 30,
};

export function LucideDeleteIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="delete" {...props}>
      {(controls) => (
        <>
          <motion.g
                      animate={controls}
                      transition={DELETE_SPRING_TRANSITION}
                      variants={DELETE_LID_VARIANTS}
                    >
                      <path d="M3 6h18" />
                      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                    </motion.g>
                    <motion.path
                      animate={controls}
                      d="M19 8v12c0 1-1 2-2 2H7c-1 0-2-1-2-2V8"
                      transition={DELETE_SPRING_TRANSITION}
                      variants={{
                        normal: { d: "M19 8v12c0 1-1 2-2 2H7c-1 0-2-1-2-2V8" },
                        animate: { d: "M19 9v12c0 1-1 2-2 2H7c-1 0-2-1-2-2V9" },
                      }}
                    />
                    <motion.line
                      animate={controls}
                      transition={DELETE_SPRING_TRANSITION}
                      variants={{
                        normal: { y1: 11, y2: 17 },
                        animate: { y1: 11.5, y2: 17.5 },
                      }}
                      x1="10"
                      x2="10"
                      y1="11"
                      y2="17"
                    />
                    <motion.line
                      animate={controls}
                      transition={DELETE_SPRING_TRANSITION}
                      variants={{
                        normal: { y1: 11, y2: 17 },
                        animate: { y1: 11.5, y2: 17.5 },
                      }}
                      x1="14"
                      x2="14"
                      y1="11"
                      y2="17"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const DOWNLOAD_ARROW_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: {
    y: 2,
    transition: {
      type: "spring",
      stiffness: 200,
      damping: 10,
      mass: 1,
    },
  },
};

export function LucideDownloadIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="download" {...props}>
      {(controls) => (
        <>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <motion.g animate={controls} variants={DOWNLOAD_ARROW_VARIANTS}>
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" x2="12" y1="15" y2="3" />
                    </motion.g>
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideDropletIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="droplet" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"
                      transition={{ duration: 0.6, delay: 0.2 }}
                      variants={{
                        normal: {
                          pathLength: 1,
                          opacity: 1,
                          pathOffset: 0,
                        },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                          pathOffset: [1, 0],
                        },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const EXPAND_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 250,
  damping: 25,
};

export function LucideExpandIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="expand" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m21 21-6-6m6 6v-4.8m0 4.8h-4.8"
                      transition={EXPAND_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "2px", translateY: "2px" },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M3 16.2V21m0 0h4.8M3 21l6-6"
                      transition={EXPAND_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "-2px", translateY: "2px" },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M21 7.8V3m0 0h-4.8M21 3l-6 6"
                      transition={EXPAND_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "2px", translateY: "-2px" },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M3 7.8V3m0 0h4.8M3 3l6 6"
                      transition={EXPAND_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "-2px", translateY: "-2px" },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const EXTERNALLINK_ARROW_VARIANTS: Variants = {
  normal: {
    scale: 1,
    translateX: 0,
    translateY: 0,
  },
  animate: {
    scale: [1, 0.92, 1],
    translateX: [0, 2, 0],
    translateY: [0, -2, 0],
    originX: 1,
    originY: 0,
    transition: {
      duration: 0.5,
      ease: "easeInOut",
    },
  },
};

export function LucideExternalLinkIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="external-link" {...props}>
      {(controls) => (
        <>
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <motion.g animate={controls} variants={EXTERNALLINK_ARROW_VARIANTS}>
                    <path d="M15 3h6v6" />
                    <path d="M10 14 21 3" />
                  </motion.g>
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideEyeIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="eye" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"
                      style={{ originY: "50%" }}
                      transition={{ duration: 0.4, ease: "easeInOut" }}
                      variants={{
                        normal: { scaleY: 1, opacity: 1 },
                        animate: { scaleY: [1, 0.1, 1], opacity: [1, 0.3, 1] },
                      }}
                    />
                    <motion.circle
                      animate={controls}
                      cx="12"
                      cy="12"
                      r="3"
                      transition={{ duration: 0.4, ease: "easeInOut" }}
                      variants={{
                        normal: { scale: 1, opacity: 1 },
                        animate: { scale: [1, 0.3, 1], opacity: [1, 0.3, 1] },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const EYEOFF_PATH_VARIANTS: Variants = {
  normal: { pathLength: 1, opacity: 1, pathOffset: 0 },
  animate: {
    pathLength: [0, 2],
    opacity: [0, 1],
    pathOffset: [0, 2],
    transition: { duration: 0.6 },
  },
};

export function LucideEyeOffIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="eye-off" {...props}>
      {(controls) => (
        <>
          <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                    <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                    <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                    <motion.path
                      animate={controls}
                      d="m2 2 20 20"
                      variants={EYEOFF_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideFileTextIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="file-text" svgVariants={{
            normal: { scale: 1 },
            animate: {
              scale: 1.05,
              transition: {
                duration: 0.3,
                ease: "easeOut",
              },
            },
          }} {...props}>
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
                <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      
                <motion.path
                  d="M10 9H8"
                  stroke="currentColor"
                  strokeWidth="2"
                  variants={{
                    normal: {
                      pathLength: 1,
                      x1: 8,
                      x2: 10,
                    },
                    animate: {
                      pathLength: [1, 0, 1],
                      x1: [8, 10, 8],
                      x2: [10, 10, 10],
                      transition: {
                        duration: 0.7,
                        delay: 0.3,
                      },
                    },
                  }}
                />
                <motion.path
                  d="M16 13H8"
                  stroke="currentColor"
                  strokeWidth="2"
                  variants={{
                    normal: {
                      pathLength: 1,
                      x1: 8,
                      x2: 16,
                    },
                    animate: {
                      pathLength: [1, 0, 1],
                      x1: [8, 16, 8],
                      x2: [16, 16, 16],
                      transition: {
                        duration: 0.7,
                        delay: 0.5,
                      },
                    },
                  }}
                />
                <motion.path
                  d="M16 17H8"
                  stroke="currentColor"
                  strokeWidth="2"
                  variants={{
                    normal: {
                      pathLength: 1,
                      x1: 8,
                      x2: 16,
                    },
                    animate: {
                      pathLength: [1, 0, 1],
                      x1: [8, 16, 8],
                      x2: [16, 16, 16],
                      transition: {
                        duration: 0.7,
                        delay: 0.7,
                      },
                    },
                  }}
                />
    </LucideAnimated>
  );
}

const FOLDERINPUT_ARROW_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, 2, 0] },
};

const FOLDERINPUT_ARROW_TRANSITION: Transition = {
  times: [0, 0.4, 1],
  duration: 0.5,
};

export function LucideFolderInputIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="folder-input" {...props}>
      {(controls) => (
        <>
          <path d="M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1" />
                    <motion.g
                      animate={controls}
                      initial="normal"
                      transition={FOLDERINPUT_ARROW_TRANSITION}
                      variants={FOLDERINPUT_ARROW_VARIANTS}
                    >
                      <path d="M2 13h10" />
                      <path d="m9 16 3-3-3-3" />
                    </motion.g>
        </>
      )}
    </LucideAnimated>
  );
}

const FOLDEROPEN_VARIANTS: Variants = {
  normal: { rotate: 0 },
  animate: {
    rotate: [0, -8, 6, -4, 0],
    transition: {
      ease: "easeInOut",
      rotate: {
        duration: 0.6,
      },
    },
  },
};

export function LucideFolderOpenIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="folder-open" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"
                      initial="normal"
                      style={{ transformOrigin: "12px 12px" }}
                      variants={FOLDEROPEN_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const FOLDERPLUS_PATH_VARIANTS: Variants = {
  normal: { pathLength: 1, opacity: 1 },
  animate: (custom: number) => ({
    pathLength: [0, 1],
    opacity: [0, 1],
    transition: {
      duration: 0.4,
      ease: "easeInOut",
      delay: custom * 0.1,
      opacity: { delay: custom * 0.1 },
    },
  }),
};

export function LucideFolderPlusIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="folder-plus" {...props}>
      {(controls) => (
        <>
          <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
                    <motion.path
                      animate={controls}
                      custom={1}
                      d="M12 10v6"
                      initial="normal"
                      variants={FOLDERPLUS_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      custom={0}
                      d="M9 13h6"
                      initial="normal"
                      variants={FOLDERPLUS_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const FRAME_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 160,
  damping: 17,
  mass: 1,
};

export function LucideFrameIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="frame" {...props}>
      {(controls) => (
        <>
          <motion.line
                      animate={controls}
                      transition={FRAME_DEFAULT_TRANSITION}
                      variants={{
                        animate: { translateY: -4 },
                        normal: {
                          translateX: 0,
                          rotate: 0,
                          translateY: 0,
                        },
                      }}
                      x1={22}
                      x2={2}
                      y1={6}
                      y2={6}
                    />
                    <motion.line
                      animate={controls}
                      transition={FRAME_DEFAULT_TRANSITION}
                      variants={{
                        animate: { translateY: 4 },
                        normal: {
                          translateX: 0,
                          rotate: 0,
                          translateY: 0,
                        },
                      }}
                      x1={22}
                      x2={2}
                      y1={18}
                      y2={18}
                    />
                    <motion.line
                      animate={controls}
                      transition={FRAME_DEFAULT_TRANSITION}
                      variants={{
                        animate: { translateX: -4 },
                        normal: {
                          translateX: 0,
                          rotate: 0,
                          translateY: 0,
                        },
                      }}
                      x1={6}
                      x2={6}
                      y1={2}
                      y2={22}
                    />
                    <motion.line
                      animate={controls}
                      transition={FRAME_DEFAULT_TRANSITION}
                      variants={{
                        animate: { translateX: 4 },
                        normal: {
                          translateX: 0,
                          rotate: 0,
                          translateY: 0,
                        },
                      }}
                      x1={18}
                      x2={18}
                      y1={2}
                      y2={22}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const GITCOMPAREARROWS_DURATION = 0.3;

const GITCOMPAREARROWS_CALCULATE_DELAY = (i: number) => {
  if (i === 0) return 0.1;

  return i * GITCOMPAREARROWS_DURATION + 0.1;
};

export function LucideGitCompareArrowsIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="git-compare-arrows" {...props}>
      {(controls) => (
        <>
          <motion.circle
                    animate={controls}
                    cx="5"
                    cy="6"
                    r="3"
                    transition={{
                      duration: GITCOMPAREARROWS_DURATION,
                      delay: GITCOMPAREARROWS_CALCULATE_DELAY(0),
                      opacity: { delay: GITCOMPAREARROWS_CALCULATE_DELAY(0) },
                    }}
                    variants={{
                      normal: { pathLength: 1, opacity: 1, transition: { delay: 0 } },
                      animate: {
                        pathLength: [0, 1],
                        opacity: [0, 1],
                      },
                    }}
                  />
          
                  <motion.path
                    animate={controls}
                    d="M12 6h5a2 2 0 0 1 2 2v7"
                    transition={{
                      duration: GITCOMPAREARROWS_DURATION,
                      delay: GITCOMPAREARROWS_CALCULATE_DELAY(1),
                      opacity: { delay: GITCOMPAREARROWS_CALCULATE_DELAY(1) },
                    }}
                    variants={{
                      normal: {
                        pathLength: 1,
                        pathOffset: 0,
                        opacity: 1,
                        transition: { delay: 0 },
                      },
                      animate: {
                        pathLength: [0, 1],
                        opacity: [0, 1],
                        pathOffset: [1, 0],
                      },
                    }}
                  />
          
                  <motion.path
                    animate={controls}
                    d="m15 9-3-3 3-3"
                    transition={{
                      duration: GITCOMPAREARROWS_DURATION,
                      delay: GITCOMPAREARROWS_CALCULATE_DELAY(1),
                      opacity: { delay: GITCOMPAREARROWS_CALCULATE_DELAY(1) },
                    }}
                    variants={{
                      normal: { opacity: 1 },
                      animate: { opacity: [0, 1] },
                    }}
                  />
          
                  <motion.circle
                    animate={controls}
                    cx="19"
                    cy="18"
                    r="3"
                    transition={{
                      duration: GITCOMPAREARROWS_DURATION,
                      delay: GITCOMPAREARROWS_CALCULATE_DELAY(2),
                      opacity: { delay: GITCOMPAREARROWS_CALCULATE_DELAY(2) },
                    }}
                    variants={{
                      normal: { pathLength: 1, opacity: 1, transition: { delay: 0 } },
                      animate: {
                        pathLength: [0, 1],
                        opacity: [0, 1],
                      },
                    }}
                  />
          
                  <motion.path
                    animate={controls}
                    d="M12 18H7a2 2 0 0 1-2-2V9"
                    transition={{
                      duration: GITCOMPAREARROWS_DURATION,
                      delay: GITCOMPAREARROWS_CALCULATE_DELAY(1),
                      opacity: { delay: GITCOMPAREARROWS_CALCULATE_DELAY(1) },
                    }}
                    variants={{
                      normal: {
                        pathLength: 1,
                        pathOffset: 0,
                        opacity: 1,
                        transition: { delay: 0 },
                      },
                      animate: {
                        pathLength: [0, 1],
                        opacity: [0, 1],
                        pathOffset: [1, 0],
                      },
                    }}
                  />
          
                  <motion.path
                    animate={controls}
                    d="m9 15 3 3-3 3"
                    transition={{
                      duration: GITCOMPAREARROWS_DURATION,
                      delay: GITCOMPAREARROWS_CALCULATE_DELAY(1),
                      opacity: { delay: GITCOMPAREARROWS_CALCULATE_DELAY(1) },
                    }}
                    variants={{
                      normal: { opacity: 1 },
                      animate: { opacity: [0, 1] },
                    }}
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const GITGRAPH_DURATION = 0.3;

const GITGRAPH_CALCULATE_DELAY = (i: number) => {
  if (i === 0) return 0.1;

  return i * GITGRAPH_DURATION + 0.1;
};

export function LucideGitGraphIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="git-graph" {...props}>
      {(controls) => (
        <>
          <motion.circle
                      animate={controls}
                      cx="5"
                      cy="6"
                      r="3"
                      transition={{
                        duration: GITGRAPH_DURATION,
                        delay: GITGRAPH_CALCULATE_DELAY(0),
                        opacity: { delay: GITGRAPH_CALCULATE_DELAY(0) },
                      }}
                      variants={{
                        normal: { pathLength: 1, opacity: 1, transition: { delay: 0 } },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                        },
                      }}
                    />
          
                    <motion.path
                      animate={controls}
                      d="M5 9v6"
                      transition={{
                        duration: GITGRAPH_DURATION,
                        delay: GITGRAPH_CALCULATE_DELAY(1),
                        opacity: { delay: GITGRAPH_CALCULATE_DELAY(1) },
                      }}
                      variants={{
                        normal: {
                          pathLength: 1,
                          pathOffset: 0,
                          opacity: 1,
                          transition: { delay: 0 },
                        },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                          pathOffset: [1, 0],
                        },
                      }}
                    />
          
                    <motion.circle
                      animate={controls}
                      cx="5"
                      cy="18"
                      r="3"
                      transition={{
                        duration: GITGRAPH_DURATION,
                        delay: GITGRAPH_CALCULATE_DELAY(2),
                        opacity: { delay: GITGRAPH_CALCULATE_DELAY(2) },
                      }}
                      variants={{
                        normal: { pathLength: 1, opacity: 1, transition: { delay: 0 } },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                        },
                      }}
                    />
          
                    <motion.path
                      animate={controls}
                      d="M12 3v18"
                      transition={{
                        duration: GITGRAPH_DURATION,
                        delay: GITGRAPH_CALCULATE_DELAY(1),
                        opacity: { delay: GITGRAPH_CALCULATE_DELAY(1) },
                      }}
                      variants={{
                        normal: {
                          pathLength: 1,
                          pathOffset: 0,
                          opacity: 1,
                          transition: { delay: 0 },
                        },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                          pathOffset: [1, 0],
                        },
                      }}
                    />
          
                    <motion.circle
                      animate={controls}
                      cx="19"
                      cy="6"
                      r="3"
                      transition={{
                        duration: GITGRAPH_DURATION,
                        delay: GITGRAPH_CALCULATE_DELAY(2),
                        opacity: { delay: GITGRAPH_CALCULATE_DELAY(2) },
                      }}
                      variants={{
                        normal: { pathLength: 1, opacity: 1, transition: { delay: 0 } },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                        },
                      }}
                    />
          
                    <motion.path
                      animate={controls}
                      d="M16 15.7A9 9 0 0 0 19 9"
                      transition={{
                        duration: GITGRAPH_DURATION,
                        delay: GITGRAPH_CALCULATE_DELAY(1),
                        opacity: { delay: GITGRAPH_CALCULATE_DELAY(1) },
                      }}
                      variants={{
                        normal: {
                          pathLength: 1,
                          pathOffset: 0,
                          opacity: 1,
                          transition: { delay: 0 },
                        },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                          pathOffset: [1, 0],
                        },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const GRIPVERTICAL_CIRCLES = [
  { cx: 9, cy: 5 },
  { cx: 9, cy: 12 },
  { cx: 9, cy: 19 },
  { cx: 15, cy: 5 },
  { cx: 15, cy: 12 },
  { cx: 15, cy: 19 },
];

const GRIPVERTICAL_ROWS = 3;

const GRIPVERTICAL_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.25, ease: "easeOut" },
  },
  animate: (data: { index: number }) => {
    const row = data.index % GRIPVERTICAL_ROWS;
    const col = Math.floor(data.index / GRIPVERTICAL_ROWS);
    const delay = row * 0.15 + col * (GRIPVERTICAL_ROWS * 0.15 - 0.2);

    return {
      opacity: [1, 0.4, 1],
      scale: [1, 0.85, 1],
      transition: { delay, duration: 1, ease: "easeInOut" },
    };
  },
};

export function LucideGripVerticalIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="grip-vertical" {...props}>
      {(controls) => (
        <>
          {GRIPVERTICAL_CIRCLES.map((circle, index) => (
                    <motion.circle
                      animate={controls}
                      custom={{ index }}
                      cx={circle.cx}
                      cy={circle.cy}
                      initial="normal"
                      key={`${circle.cx}-${circle.cy}`}
                      r="1"
                      variants={GRIPVERTICAL_VARIANTS}
                    />
                  ))}
        </>
      )}
    </LucideAnimated>
  );
}

const HAMMER_HAMMER_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    transition: {
      duration: 0.3,
      ease: "easeOut",
    },
  },
  animate: {
    rotate: [0, -20, 25, 0],
    transition: {
      duration: 0.8,
      times: [0, 0.6, 0.8, 1],
      ease: ["easeInOut", "easeOut", "easeOut"],
    },
  },
};

export function LucideHammerIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="hammer" svgVariants={HAMMER_HAMMER_VARIANTS} svgStyle={{ transformOrigin: "0% 100%", transformBox: "fill-box" }} {...props}>
      <path d="m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9" />
                <path d="m18 15 4-4" />
                <path d="m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5" />
    </LucideAnimated>
  );
}

const HISTORY_ARROW_TRANSITION: Transition = {
  type: "spring",
  stiffness: 250,
  damping: 25,
};

const HISTORY_ARROW_VARIANTS: Variants = {
  normal: {
    rotate: "0deg",
  },
  animate: {
    rotate: "-50deg",
  },
};

const HISTORY_HAND_TRANSITION: Transition = {
  duration: 0.6,
  ease: [0.4, 0, 0.2, 1],
};

const HISTORY_HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "100%",
  },
  animate: {
    rotate: -360,
    originX: "0%",
    originY: "100%",
  },
};

const HISTORY_MINUTE_HAND_TRANSITION: Transition = {
  duration: 0.5,
  ease: "easeInOut",
};

const HISTORY_MINUTE_HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "0%",
  },
  animate: {
    rotate: -45,
    originX: "0%",
    originY: "0%",
  },
};

export function LucideHistoryIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="history" {...props}>
      {(controls) => (
        <>
          <motion.g
                      animate={controls}
                      transition={HISTORY_ARROW_TRANSITION}
                      variants={HISTORY_ARROW_VARIANTS}
                    >
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                    </motion.g>
                    <motion.line
                      animate={controls}
                      initial="normal"
                      transition={HISTORY_HAND_TRANSITION}
                      variants={HISTORY_HAND_VARIANTS}
                      x1="12"
                      x2="12"
                      y1="12"
                      y2="7"
                    />
                    <motion.line
                      animate={controls}
                      initial="normal"
                      transition={HISTORY_MINUTE_HAND_TRANSITION}
                      variants={HISTORY_MINUTE_HAND_VARIANTS}
                      x1="12"
                      x2="16"
                      y1="12"
                      y2="14"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideKeyIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="key" svgVariants={{
            normal: {
              rotate: 0,
              transition: {
                type: "spring",
                stiffness: 120,
                damping: 14,
                duration: 0.8,
              },
            },
            animate: {
              rotate: [-3, -33, -25, -28],
              transition: {
                duration: 0.6,
                times: [0, 0.6, 0.8, 1],
                ease: "easeInOut",
              },
            },
          }} svgStyle={{ originX: 0.3, originY: 0.7 }} {...props}>
      <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
                <path d="m21 2-9.6 9.6" />
                <circle cx="7.5" cy="15.5" r="5.5" />
    </LucideAnimated>
  );
}

const LAYOUTGRID_RECT_1_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, 11, 11, 0],
    translateY: [0, 0, 0, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

const LAYOUTGRID_RECT_2_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, 0, 0, 0],
    translateY: [0, 11, 11, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

const LAYOUTGRID_RECT_3_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, -11, -11, 0],
    translateY: [0, 0, 0, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

const LAYOUTGRID_RECT_4_VARIANTS: Variants = {
  normal: { translateX: 0, translateY: 0 },
  animate: {
    translateX: [0, 0, 0, 0],
    translateY: [0, -11, -11, 0],
    transition: { duration: 0.8, ease: "easeInOut", times: [0, 0.4, 0.6, 1] },
  },
};

export function LucideLayoutGridIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="layout-grid" {...props}>
      {(controls) => (
        <>
          <motion.rect
                      animate={controls}
                      height="7"
                      initial="normal"
                      rx="1"
                      variants={LAYOUTGRID_RECT_1_VARIANTS}
                      width="7"
                      x="3"
                      y="3"
                    />
                    <motion.rect
                      animate={controls}
                      height="7"
                      initial="normal"
                      rx="1"
                      variants={LAYOUTGRID_RECT_2_VARIANTS}
                      width="7"
                      x="14"
                      y="3"
                    />
                    <motion.rect
                      animate={controls}
                      height="7"
                      initial="normal"
                      rx="1"
                      variants={LAYOUTGRID_RECT_3_VARIANTS}
                      width="7"
                      x="14"
                      y="14"
                    />
                    <motion.rect
                      animate={controls}
                      height="7"
                      initial="normal"
                      rx="1"
                      variants={LAYOUTGRID_RECT_4_VARIANTS}
                      width="7"
                      x="3"
                      y="14"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideLayoutPanelTopIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="layout-panel-top" {...props}>
      {(controls) => (
        <>
          <motion.rect
                    animate={controls}
                    height="7"
                    initial="normal"
                    rx="1"
                    variants={{
                      normal: { opacity: 1, translateY: 0 },
                      animate: {
                        opacity: [0, 1],
                        translateY: [-5, 0],
                        transition: {
                          opacity: { duration: 0.5, times: [0.2, 1] },
                          duration: 0.5,
                        },
                      },
                    }}
                    width="18"
                    x="3"
                    y="3"
                  />
                  <motion.rect
                    animate={controls}
                    height="7"
                    initial="normal"
                    rx="1"
                    variants={{
                      normal: { opacity: 1, translateX: 0 },
                      animate: {
                        opacity: [0, 1],
                        translateX: [-10, 0],
                        transition: {
                          opacity: { duration: 0.7, times: [0.5, 1] },
                          translateX: { delay: 0.3 },
                          duration: 0.5,
                        },
                      },
                    }}
                    width="7"
                    x="3"
                    y="14"
                  />
                  <motion.rect
                    animate={controls}
                    height="7"
                    initial="normal"
                    rx="1"
                    variants={{
                      normal: { opacity: 1, translateX: 0 },
                      animate: {
                        opacity: [0, 1],
                        translateX: [10, 0],
                        transition: {
                          opacity: { duration: 0.8, times: [0.5, 1] },
                          translateX: { delay: 0.4 },
                          duration: 0.5,
                        },
                      },
                    }}
                    width="7"
                    x="14"
                    y="14"
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const LINK_PATH_VARIANTS: Variants = {
  initial: { pathLength: 1, pathOffset: 0, rotate: 0 },
  animate: {
    pathLength: [1, 0.97, 1, 0.97, 1],
    pathOffset: [0, 0.05, 0, 0.05, 0],
    rotate: [0, -5, 0],
    transition: {
      rotate: {
        duration: 0.5,
      },
      duration: 1,
      times: [0, 0.2, 0.4, 0.6, 1],
      ease: "easeInOut",
    },
  },
};

export function LucideLinkIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="link" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
                      variants={LINK_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
                      variants={LINK_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideLockIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="lock" svgVariants={{
            normal: {
              rotate: 0,
              scale: 1,
            },
            animate: {
              rotate: [-3, 1, -2, 0],
              scale: [0.95, 1.05, 0.98, 1],
            },
          }} svgTransition={{
            duration: 1,
            ease: [0.4, 0, 0.2, 1],
          }} {...props}>
      {(controls) => (
        <>
          <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
                    <motion.path
                      animate={controls}
                      d="M7 11V7a5 5 0 0 1 10 0v4"
                      initial="normal"
                      transition={{
                        duration: 0.3,
                        ease: [0.4, 0, 0.2, 1],
                      }}
                      variants={{
                        normal: {
                          pathLength: 1,
                        },
                        animate: {
                          pathLength: 0.7,
                        },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideLockOpenIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="lock-open" svgVariants={{
            normal: {
              rotate: 0,
              scale: 1,
            },
            animate: {
              rotate: [2, 4, -2, 0],
              scale: [1.05, 0.95, 1.02, 1],
            },
          }} svgTransition={{
            duration: 1,
            ease: [0.4, 0, 0.2, 1],
          }} {...props}>
      {(controls) => (
        <>
          <rect height="11" rx="2" ry="2" width="18" x="3" y="11" />
                    <motion.path
                      animate={controls}
                      d="M7 11V7a5 5 0 0 1 10 0v4"
                      initial="normal"
                      transition={{
                        duration: 0.3,
                        ease: [0.4, 0, 0.2, 1],
                      }}
                      variants={{
                        normal: {
                          pathLength: 0.8,
                        },
                        animate: {
                          pathLength: 1,
                        },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const PALETTE_DASH_LENGTH = 70;
const PALETTE_DRAW_DURATION = 0.45;
const PALETTE_DOT_STAGGER = 0.08;

const PALETTE_DOTS = [
  { cx: 6.5, cy: 12.5 },
  { cx: 8.5, cy: 7.5 },
  { cx: 13.5, cy: 6.5 },
  { cx: 17.5, cy: 10.5 },
];

const PALETTE_OUTLINE_VARIANTS: Variants = {
  normal: {
    strokeDashoffset: 0,
  },
  animate: {
    strokeDashoffset: [PALETTE_DASH_LENGTH, 0],
    transition: {
      duration: PALETTE_DRAW_DURATION,
      ease: [0.65, 0, 0.35, 1],
    },
  },
};

const PALETTE_DOTS_GROUP_VARIANTS: Variants = {
  normal: {},
  animate: {
    transition: {
      delayChildren: PALETTE_DRAW_DURATION,
      staggerChildren: PALETTE_DOT_STAGGER,
    },
  },
};

const PALETTE_DOT_VARIANTS: Variants = {
  normal: {
    scale: 1,
    transition: { duration: 0.2 },
  },
  animate: {
    // Two keyframes only: motion rejects 3+ keyframes on a spring.
    // Lower damping (10) = weaker restoring force = bigger, slower overshoot
    // before it settles — closer to the ~1.25 peak / softer landing we wanted,
    // versus damping 14 which snapped back to 1 too quickly.
    scale: [0, 1],
    transition: {
      damping: 10,
      stiffness: 300,
      type: "spring",
    },
  },
};

export function LucidePaletteIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="palette" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M12 2a1 1 0 0 0 0 20l.25 0a1.75 1.75 0 0 0 1.4-2.8l-.3-.4a1.75 1.75 0 0 1 1.4-2.8h2.25a5 5 0 0 0 5-5 10 9 0 0 0-10-9z"
                      initial="normal"
                      strokeDasharray={PALETTE_DASH_LENGTH}
                      variants={PALETTE_OUTLINE_VARIANTS}
                    />
                    <motion.g
                      animate={controls}
                      initial="normal"
                      variants={PALETTE_DOTS_GROUP_VARIANTS}
                    >
                      {PALETTE_DOTS.map((dot) => (
                        <motion.circle
                          cx={dot.cx}
                          cy={dot.cy}
                          fill="currentColor"
                          key={`${dot.cx}-${dot.cy}`}
                          r=".5"
                          style={{ transformBox: "fill-box", transformOrigin: "center" }}
                          variants={PALETTE_DOT_VARIANTS}
                        />
                      ))}
                    </motion.g>
        </>
      )}
    </LucideAnimated>
  );
}

const PANELLEFTOPEN_DEFAULT_TRANSITION: Transition = {
  times: [0, 0.4, 1],
  duration: 0.5,
};

const PANELLEFTOPEN_PATH_VARIANTS: Variants = {
  normal: { x: 0 },
  animate: { x: [0, 1.5, 0] },
};

export function LucidePanelLeftOpenIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="panel-left-open" {...props}>
      {(controls) => (
        <>
          <rect height="18" rx="2" width="18" x="3" y="3" />
                  <path d="M9 3v18" />
                  <motion.path
                    animate={controls}
                    d="m14 9 3 3-3 3"
                    transition={PANELLEFTOPEN_DEFAULT_TRANSITION}
                    variants={PANELLEFTOPEN_PATH_VARIANTS}
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const PLAY_PATH_VARIANTS: Variants = {
  normal: {
    x: 0,
    rotate: 0,
  },
  animate: {
    x: [0, -1, 2, 0],
    rotate: [0, -10, 0, 0],
    transition: {
      duration: 0.5,
      times: [0, 0.2, 0.5, 1],
      stiffness: 260,
      damping: 20,
    },
  },
};

export function LucidePlayIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="play" {...props}>
      {(controls) => (
        <>
          <motion.polygon
                      animate={controls}
                      points="6 3 20 12 6 21 6 3"
                      variants={PLAY_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const PLUGZAP_ZAP_VARIANT: Variants = {
  normal: { opacity: 1 },
  animate: {
    opacity: [1, 0.4, 1],
    transition: {
      duration: 1,
      repeat: Number.POSITIVE_INFINITY,
      ease: "easeInOut",
    },
  },
};

export function LucidePlugZapIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="plug-zap" {...props}>
      {(controls) => (
        <>
          <path d="M6.3 20.3a2.4 2.4 0 0 0 3.4 0L12 18l-6-6-2.3 2.3a2.4 2.4 0 0 0 0 3.4Z" />
                    <path d="m2 22 3-3" />
                    <path d="M7.5 13.5 10 11" />
                    <path d="M10.5 16.5 13 14" />
                    <motion.path
                      animate={controls}
                      d="m18 3-4 4h6l-4 4"
                      initial="normal"
                      variants={PLUGZAP_ZAP_VARIANT}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucidePlusIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="plus" svgVariants={{
            normal: {
              rotate: 0,
            },
            animate: {
              rotate: 180,
            },
          }} svgTransition={{ type: "spring", stiffness: 100, damping: 15 }} {...props}>
      <path d="M5 12h14" />
                <path d="M12 5v14" />
    </LucideAnimated>
  );
}

const REDO_CUSTOM_EASING = cubicBezier(0.25, 0.1, 0.25, 1);

export function LucideRedoIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="redo" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M21 7v6h-6"
                      transition={{ duration: 0.6, ease: REDO_CUSTOM_EASING }}
                      variants={{
                        normal: { translateX: 0, translateY: 0, rotate: 0 },
                        animate: {
                          translateX: [0, -2.1, 0],
                          translateY: [0, -1.4, 0],
                          rotate: [0, -12, 0],
                        },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"
                      transition={{ duration: 0.6, ease: REDO_CUSTOM_EASING }}
                      variants={{
                        normal: { pathLength: 1 },
                        animate: { pathLength: [1, 0.8, 1] },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideRefreshCwIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="refresh-cw" svgVariants={{
            normal: { rotate: "0deg" },
            animate: { rotate: "50deg" },
          }} svgTransition={{ type: "spring", stiffness: 250, damping: 25 }} {...props}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
                <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
                <path d="M8 16H3v5" />
    </LucideAnimated>
  );
}

const ROUTE_CIRCLE_TRANSITION: Transition = {
  duration: 0.3,
  delay: 0.1,
  opacity: { delay: 0.15 },
};

const ROUTE_CIRCLE_VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
  },
  animate: {
    pathLength: [0, 1],
    opacity: [0, 1],
  },
};

export function LucideRouteIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="route" {...props}>
      {(controls) => (
        <>
          <motion.circle
                      animate={controls}
                      cx="6"
                      cy="19"
                      r="3"
                      transition={ROUTE_CIRCLE_TRANSITION}
                      variants={ROUTE_CIRCLE_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"
                      transition={{ duration: 0.7, delay: 0.5, opacity: { delay: 0.5 } }}
                      variants={{
                        normal: {
                          pathLength: 1,
                          opacity: 1,
                          pathOffset: 0,
                        },
                        animate: {
                          pathLength: [0, 1],
                          opacity: [0, 1],
                          pathOffset: [1, 0],
                        },
                      }}
                    />
                    <motion.circle
                      animate={controls}
                      cx="18"
                      cy="5"
                      r="3"
                      transition={ROUTE_CIRCLE_TRANSITION}
                      variants={ROUTE_CIRCLE_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

export function LucideSearchIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="search" svgVariants={{
            normal: { x: 0, y: 0 },
            animate: {
              x: [0, 0, -3, 0],
              y: [0, -4, 0, 0],
            },
          }} svgTransition={{
            duration: 1,
            bounce: 0.3,
          }} {...props}>
      <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
    </LucideAnimated>
  );
}

const SHIELDCHECK_PATH_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    scale: 1,
    transition: {
      duration: 0.3,
      opacity: { duration: 0.1 },
    },
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    scale: [0.5, 1],
    transition: {
      duration: 0.4,
      opacity: { duration: 0.1 },
    },
  },
};

export function LucideShieldCheckIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="shield-check" {...props}>
      {(controls) => (
        <>
          <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
                    <motion.path
                      animate={controls}
                      d="m9 12 2 2 4-4"
                      initial="normal"
                      variants={SHIELDCHECK_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const SHRINK_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 250,
  damping: 25,
};

export function LucideShrinkIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="shrink" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M9 4.2V9m0 0H4.2M9 9 3 3"
                      transition={SHRINK_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "1px", translateY: "1px" },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M15 4.2V9m0 0h4.8M15 9l6-6"
                      transition={SHRINK_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "-1px", translateY: "1px" },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M9 19.8V15m0 0H4.2M9 15l-6 6"
                      transition={SHRINK_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "1px", translateY: "-1px" },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="m15 15 6 6m-6-6v4.8m0-4.8h4.8"
                      transition={SHRINK_DEFAULT_TRANSITION}
                      variants={{
                        normal: { translateX: "0%", translateY: "0%" },
                        animate: { translateX: "-1px", translateY: "-1px" },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const SLIDERSHORIZONTAL_DEFAULT_TRANSITION: Transition = {
  type: "spring",
  stiffness: 100,
  damping: 12,
  mass: 0.4,
};

export function LucideSlidersHorizontalIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="sliders-horizontal" {...props}>
      {(controls) => (
        <>
          <motion.line
                    animate={controls}
                    initial={false}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x2: 14,
                      },
                      animate: {
                        x2: 10,
                      },
                    }}
                    x1="21"
                    x2="14"
                    y1="4"
                    y2="4"
                  />
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x1: 10,
                      },
                      animate: {
                        x1: 5,
                      },
                    }}
                    x1="10"
                    x2="3"
                    y1="4"
                    y2="4"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x2: 12,
                      },
                      animate: {
                        x2: 18,
                      },
                    }}
                    x1="21"
                    x2="12"
                    y1="12"
                    y2="12"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x1: 8,
                      },
                      animate: {
                        x1: 13,
                      },
                    }}
                    x1="8"
                    x2="3"
                    y1="12"
                    y2="12"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x2: 12,
                      },
                      animate: {
                        x2: 4,
                      },
                    }}
                    x1="3"
                    x2="12"
                    y1="20"
                    y2="20"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x1: 16,
                      },
                      animate: {
                        x1: 8,
                      },
                    }}
                    x1="16"
                    x2="21"
                    y1="20"
                    y2="20"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x1: 14,
                        x2: 14,
                      },
                      animate: {
                        x1: 9,
                        x2: 9,
                      },
                    }}
                    x1="14"
                    x2="14"
                    y1="2"
                    y2="6"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x1: 8,
                        x2: 8,
                      },
                      animate: {
                        x1: 14,
                        x2: 14,
                      },
                    }}
                    x1="8"
                    x2="8"
                    y1="10"
                    y2="14"
                  />
          
                  <motion.line
                    animate={controls}
                    transition={SLIDERSHORIZONTAL_DEFAULT_TRANSITION}
                    variants={{
                      normal: {
                        x1: 16,
                        x2: 16,
                      },
                      animate: {
                        x1: 8,
                        x2: 8,
                      },
                    }}
                    x1="16"
                    x2="16"
                    y1="18"
                    y2="22"
                  />
        </>
      )}
    </LucideAnimated>
  );
}

const SQUAREPEN_PEN_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    x: 0,
    y: 0,
  },
  animate: {
    rotate: [-0.5, 0.5, -0.5],
    x: [0, -1, 1.5, 0],
    y: [0, 1.5, -1, 0],
  },
};

export function LucideSquarePenIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="square-pen" {...props}>
      {(controls) => (
        <>
          <path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <motion.path
                      animate={controls}
                      d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"
                      variants={SQUAREPEN_PEN_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const TERMINAL_LINE_VARIANTS: Variants = {
  normal: { opacity: 1 },
  animate: {
    opacity: [1, 0, 1],
    transition: {
      duration: 0.8,
      repeat: Number.POSITIVE_INFINITY,
      ease: "linear",
    },
  },
};

export function LucideTerminalIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="terminal" {...props}>
      {(controls) => (
        <>
          <polyline points="4 17 10 11 4 5" />
                    <motion.line
                      animate={controls}
                      initial="normal"
                      variants={TERMINAL_LINE_VARIANTS}
                      x1="12"
                      x2="20"
                      y1="19"
                      y2="19"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const TIMER_HAND_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    originX: "0%",
    originY: "100%",
    transition: {
      duration: 0.6,
      ease: [0.4, 0, 0.2, 1],
    },
  },
  animate: {
    rotate: 300,
    originX: "0%",
    originY: "100%",
    transition: {
      delay: 0.1,
      duration: 0.6,
      ease: [0.4, 0, 0.2, 1],
    },
  },
};

const TIMER_BUTTON_VARIANTS: Variants = {
  normal: {
    scale: 1,
    y: 0,
  },
  animate: {
    scale: [0.9, 1],
    y: [0, 1, 0],
    transition: {
      duration: 0.3,
      ease: [0.4, 0, 0.2, 1],
    },
  },
};

export function LucideTimerIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="timer" {...props}>
      {(controls) => (
        <>
          <motion.line
                      animate={controls}
                      variants={TIMER_BUTTON_VARIANTS}
                      x1="10"
                      x2="14"
                      y1="2"
                      y2="2"
                    />
                    <motion.line
                      animate={controls}
                      initial="normal"
                      variants={TIMER_HAND_VARIANTS}
                      x1="12"
                      x2="15"
                      y1="14"
                      y2="11"
                    />
                    <circle cx="12" cy="14" r="8" />
        </>
      )}
    </LucideAnimated>
  );
}

const UNDO_CUSTOM_EASING = cubicBezier(0.25, 0.1, 0.25, 1);

export function LucideUndoIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="undo" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M3 7v6h6"
                      transition={{
                        duration: 0.6,
                        ease: UNDO_CUSTOM_EASING,
                      }}
                      variants={{
                        normal: { translateX: 0, translateY: 0, rotate: 0 },
                        animate: {
                          translateX: [0, 2.1, 0],
                          translateY: [0, -1.4, 0],
                          rotate: [0, 12, 0],
                        },
                      }}
                    />
                    <motion.path
                      animate={controls}
                      d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"
                      transition={{
                        duration: 0.6,
                        ease: UNDO_CUSTOM_EASING,
                      }}
                      variants={{
                        normal: { pathLength: 1 },
                        animate: { pathLength: [1, 0.8, 1] },
                      }}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const UPLOAD_ARROW_VARIANTS: Variants = {
  normal: { y: 0 },
  animate: {
    y: -2,
    transition: {
      type: "spring",
      stiffness: 200,
      damping: 10,
      mass: 1,
    },
  },
};

export function LucideUploadIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="upload" {...props}>
      {(controls) => (
        <>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <motion.g animate={controls} variants={UPLOAD_ARROW_VARIANTS}>
                      <polyline points="17 8 12 3 7 8" />
                      <line x1="12" x2="12" y1="3" y2="15" />
                    </motion.g>
        </>
      )}
    </LucideAnimated>
  );
}

const USER_PATH_VARIANT: Variants = {
  normal: { pathLength: 1, opacity: 1, pathOffset: 0 },
  animate: {
    pathLength: [0, 1],
    opacity: [0, 1],
    pathOffset: [1, 0],
  },
};

const USER_CIRCLE_VARIANT: Variants = {
  normal: {
    pathLength: 1,
    pathOffset: 0,
    scale: 1,
  },
  animate: {
    pathLength: [0, 1],
    pathOffset: [1, 0],
    scale: [0.5, 1],
  },
};

export function LucideUserIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="user" {...props}>
      {(controls) => (
        <>
          <motion.circle
                      animate={controls}
                      cx="12"
                      cy="8"
                      r="5"
                      variants={USER_CIRCLE_VARIANT}
                    />
          
                    <motion.path
                      animate={controls}
                      d="M20 21a8 8 0 0 0-16 0"
                      transition={{
                        delay: 0.2,
                        duration: 0.4,
                      }}
                      variants={USER_PATH_VARIANT}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const WORKFLOW_TRANSITION: Transition = {
  duration: 0.3,
  opacity: { delay: 0.15 },
};

const WORKFLOW_VARIANTS: Variants = {
  normal: {
    pathLength: 1,
    opacity: 1,
  },
  animate: (custom: number) => ({
    pathLength: [0, 1],
    opacity: [0, 1],
    transition: {
      ...WORKFLOW_TRANSITION,
      delay: 0.1 * custom,
    },
  }),
};

export function LucideWorkflowIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="workflow" {...props}>
      {(controls) => (
        <>
          <motion.rect
                      animate={controls}
                      custom={0}
                      height="8"
                      rx="2"
                      variants={WORKFLOW_VARIANTS}
                      width="8"
                      x="3"
                      y="3"
                    />
                    <motion.path
                      animate={controls}
                      custom={3}
                      d="M7 11v4a2 2 0 0 0 2 2h4"
                      variants={WORKFLOW_VARIANTS}
                    />
                    <motion.rect
                      animate={controls}
                      custom={0}
                      height="8"
                      rx="2"
                      variants={WORKFLOW_VARIANTS}
                      width="8"
                      x="13"
                      y="13"
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const WRENCH_ICON_VARIANTS: Variants = {
  normal: {
    rotate: 0,
    transition: { duration: 0.25, ease: "easeOut" },
  },
  animate: {
    rotate: [0, 12, -14, 4, 0],
    transition: {
      duration: 1.05,
      times: [0, 0.42, 0.68, 0.88, 1],
      ease: ["easeInOut", "easeInOut", "easeOut", "easeOut"],
    },
  },
};

export function LucideWrenchIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="wrench" svgVariants={WRENCH_ICON_VARIANTS} svgStyle={{ transformOrigin: "90% 10%", transformBox: "fill-box" }} {...props}>
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z" />
    </LucideAnimated>
  );
}

const X_PATH_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
  },
};

export function LucideXIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="x" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M18 6 6 18"
                      variants={X_PATH_VARIANTS}
                    />
                    <motion.path
                      animate={controls}
                      d="m6 6 12 12"
                      transition={{ delay: 0.2 }}
                      variants={X_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}

const ZAP_PATH_VARIANTS: Variants = {
  normal: {
    opacity: 1,
    pathLength: 1,
    transition: {
      duration: 0.6,
      opacity: { duration: 0.1 },
    },
  },
  animate: {
    opacity: [0, 1],
    pathLength: [0, 1],
    transition: {
      duration: 0.6,
      opacity: { duration: 0.1 },
    },
  },
};

export function LucideZapIcon(props: AnimatedIconProps) {
  return (
    <LucideAnimated iconName="zap" {...props}>
      {(controls) => (
        <>
          <motion.path
                      animate={controls}
                      d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"
                      variants={ZAP_PATH_VARIANTS}
                    />
        </>
      )}
    </LucideAnimated>
  );
}
