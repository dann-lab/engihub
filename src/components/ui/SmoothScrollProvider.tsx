import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';

const AUTH_ROUTES = ['/login', '/signup', '/forgot-password', '/auth', '/onboarding'];

export function SmoothScrollProvider({ children }: { children: React.ReactNode }) {
  const { lightenEffects } = useDeviceCapabilities();
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const skipHeavyScroll =
    lightenEffects || AUTH_ROUTES.some((prefix) => pathname.startsWith(prefix));

  useEffect(() => {
    if (skipHeavyScroll) return;

    let cancelled = false;
    let cleanup: (() => void) | undefined;

    // Dynamically load Lenis & GSAP ScrollTrigger only after first paint on non-auth routes
    void Promise.all([
      import('lenis'),
      import('gsap'),
      import('gsap/ScrollTrigger'),
    ]).then(([{ default: Lenis }, { default: gsap }, { ScrollTrigger }]) => {
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);

      const lenis = new Lenis({
        duration: 1.05,
        smoothWheel: true,
        touchMultiplier: 1.2,
      });

      lenis.on('scroll', ScrollTrigger.update);

      const tick = (time: number) => {
        lenis.raf(time * 1000);
      };
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      cleanup = () => {
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [skipHeavyScroll]);

  return <>{children}</>;
}
