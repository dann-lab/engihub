import React, { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring } from 'framer-motion';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';

export function CustomCursor() {
  const { lightenEffects, isFinePointer } = useDeviceCapabilities();
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);

  const mouseX = useMotionValue(-100);
  const mouseY = useMotionValue(-100);
  const ringX = useSpring(mouseX, { stiffness: 320, damping: 28, mass: 0.4 });
  const ringY = useSpring(mouseY, { stiffness: 320, damping: 28, mass: 0.4 });

  useEffect(() => {
    if (lightenEffects || !isFinePointer) return;

    const onMove = (e: MouseEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY);
      setVisible(true);
      const target = e.target as HTMLElement | null;
      const interactive = Boolean(
        target?.closest('a, button, input, textarea, select, [role="button"], [data-cursor="hover"]')
      );
      setHovered(interactive);
    };

    const onLeave = () => setVisible(false);

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, [lightenEffects, isFinePointer, mouseX, mouseY]);

  if (lightenEffects || !isFinePointer || !visible) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{
        translateX: ringX,
        translateY: ringY,
      }}
      animate={{
        scale: hovered ? 1.65 : 1,
        opacity: visible ? 1 : 0,
      }}
      transition={{ duration: 0.16 }}
      className="fixed top-0 left-0 z-[95] pointer-events-none -ml-3.5 -mt-3.5 w-7 h-7 rounded-full border border-[#E85D04]/75 bg-[#E85D04]/10 mix-blend-difference"
    />
  );
}
