import React, { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';

gsap.registerPlugin(ScrollTrigger);

export function TechnicalDiagramSVG() {
  const svgRef = useRef<SVGSVGElement>(null);
  const { lightenEffects } = useDeviceCapabilities();

  useEffect(() => {
    if (lightenEffects || !svgRef.current) return;
    const ctx = gsap.context(() => {
      const paths = svgRef.current?.querySelectorAll<SVGGeometryElement>('.draw-path');
      if (!paths) return;
      paths.forEach((p) => {
        const len = p.getTotalLength();
        gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
      });
      gsap.to('.draw-path', {
        strokeDashoffset: 0,
        duration: 1.5,
        stagger: 0.14,
        ease: 'power2.out',
        scrollTrigger: {
          trigger: svgRef.current,
          start: 'top 78%',
          once: true,
        },
      });
    }, svgRef);

    return () => ctx.revert();
  }, [lightenEffects]);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 560 320"
      fill="none"
      role="img"
      aria-label="Schematic diagram of a campus solar microgrid and structural load curve"
      className="w-full h-auto"
    >
      {/* Frame */}
      <rect
        x="12"
        y="12"
        width="536"
        height="296"
        rx="8"
        className="draw-path stroke-slate-300 dark:stroke-slate-700"
        strokeWidth="1.5"
      />
      {/* PV Panel Block */}
      <rect
        x="42"
        y="52"
        width="118"
        height="76"
        rx="4"
        className="draw-path stroke-[#E85D04]"
        strokeWidth="2"
      />
      <path d="M42 78H160M42 104H160M81 52V128M120 52V128" className="draw-path stroke-[#E85D04]/60" strokeWidth="1.2" />
      <text x="101" y="148" textAnchor="middle" className="fill-slate-600 dark:fill-slate-400 text-[11px] font-mono">
        PV ARRAY 2.4kWp
      </text>

      {/* Bus line to MPPT & Inverter */}
      <path d="M160 90H224" className="draw-path stroke-slate-900 dark:stroke-slate-200" strokeWidth="2" />
      <rect
        x="224"
        y="58"
        width="110"
        height="64"
        rx="4"
        className="draw-path stroke-slate-900 dark:stroke-slate-100"
        strokeWidth="2"
      />
      <text x="279" y="86" textAnchor="middle" className="fill-slate-900 dark:fill-white text-[11px] font-mono font-semibold">
        MPPT + INV
      </text>
      <text x="279" y="104" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
        24V / 3.5kVA
      </text>

      {/* Battery Bank */}
      <path d="M279 122V178" className="draw-path stroke-emerald-500" strokeWidth="2" />
      <rect
        x="224"
        y="178"
        width="110"
        height="58"
        rx="4"
        className="draw-path stroke-emerald-500"
        strokeWidth="2"
      />
      <text x="279" y="204" textAnchor="middle" className="fill-emerald-600 dark:fill-emerald-400 text-[11px] font-mono font-semibold">
        LiFePO4 200Ah
      </text>
      <text x="279" y="221" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
        35mm² Cu BUS
      </text>

      {/* AC Output to Lab Load */}
      <path d="M334 90H400" className="draw-path stroke-[#E85D04]" strokeWidth="2" />
      <rect
        x="400"
        y="58"
        width="118"
        height="64"
        rx="4"
        className="draw-path stroke-slate-900 dark:stroke-slate-100"
        strokeWidth="2"
      />
      <text x="459" y="86" textAnchor="middle" className="fill-slate-900 dark:fill-white text-[11px] font-mono font-semibold">
        LAB BENCH
      </text>
      <text x="459" y="104" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
        230V AC · 50Hz
      </text>

      {/* Sine wave trace bottom */}
      <path
        d="M42 268 Q 92 228, 142 268 T 242 268 T 342 268 T 442 268 T 518 268"
        className="draw-path stroke-[#E85D04]"
        strokeWidth="2"
        fill="none"
      />
      <text x="42" y="294" className="fill-slate-500 text-[10px] font-mono">
        FIG 01 · CLEAN PURE-SINE OUTPUT · ZERO VOLTAGE SAG
      </text>
    </svg>
  );
}
