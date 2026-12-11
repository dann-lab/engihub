import { useEffect, useState } from 'react';

export function useDeviceCapabilities() {
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isLowEnd, setIsLowEnd] = useState(false);
  const [isFinePointer, setIsFinePointer] = useState(false);

  useEffect(() => {
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pointerMq = window.matchMedia('(hover: hover) and (pointer: fine)');

    const update = () => {
      setReducedMotion(motionMq.matches);
      setIsFinePointer(pointerMq.matches);
      const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
      const lowCores = typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4;
      const lowRam = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
      const saveData = Boolean(nav.connection?.saveData);
      setIsLowEnd(lowCores || lowRam || saveData);
    };

    update();
    motionMq.addEventListener('change', update);
    pointerMq.addEventListener('change', update);
    return () => {
      motionMq.removeEventListener('change', update);
      pointerMq.removeEventListener('change', update);
    };
  }, []);

  return {
    reducedMotion,
    isLowEnd,
    isFinePointer,
    lightenEffects: reducedMotion || isLowEnd,
  };
}
