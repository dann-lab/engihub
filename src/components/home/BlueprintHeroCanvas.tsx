import React, { useEffect, useRef } from 'react';
import { useDeviceCapabilities } from '../../hooks/useDeviceCapabilities';
import { useTheme } from '../../context/ThemeContext';

export function BlueprintHeroCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { lightenEffects } = useDeviceCapabilities();
  const { theme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const mouse = { x: -999, y: -999 };

    const nodes = Array.from({ length: lightenEffects ? 14 : 28 }, (_, i) => ({
      x: (i * 137.5) % 100,
      y: (i * 73.1) % 100,
      vx: ((i % 2 === 0 ? 1 : -1) * (0.015 + (i % 5) * 0.005)),
      vy: ((i % 3 === 0 ? 1 : -1) * (0.012 + (i % 4) * 0.004)),
      r: i % 4 === 0 ? 3 : 2,
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawGear = (cx: number, cy: number, radius: number, teeth: number, angle: number, color: string) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const inner = radius * 0.84;
      for (let i = 0; i < teeth * 2; i++) {
        const r = i % 2 === 0 ? radius : inner;
        const a = (i * Math.PI) / teeth;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    resize();
    window.addEventListener('resize', resize);

    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    };
    window.addEventListener('mousemove', onMove, { passive: true });

    let frame = 0;
    const render = () => {
      frame += 1;
      ctx.clearRect(0, 0, width, height);

      const isDark = theme === 'dark';
      const lineColor = isDark ? 'rgba(247, 246, 242, 0.07)' : 'rgba(13, 17, 23, 0.07)';
      const nodeColor = isDark ? 'rgba(232, 93, 4, 0.55)' : 'rgba(232, 93, 4, 0.45)';
      const gearColor = isDark ? 'rgba(247, 246, 242, 0.08)' : 'rgba(13, 17, 23, 0.08)';

      // Precision rotating blueprint gears in top-right corner
      const gx = width * 0.86;
      const gy = height * 0.24;
      drawGear(gx, gy, 74, 14, frame * 0.0025, gearColor);
      drawGear(gx - 104, gy + 66, 46, 10, -frame * 0.004, gearColor);

      // Update & draw circuit trace nodes
      const pts = nodes.map((n) => {
        if (!lightenEffects) {
          n.x += n.vx;
          n.y += n.vy;
          if (n.x < 0 || n.x > 100) n.vx *= -1;
          if (n.y < 0 || n.y > 100) n.vy *= -1;
        }
        return {
          x: (n.x / 100) * width,
          y: (n.y / 100) * height,
          r: n.r,
        };
      });

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1;
      for (let i = 0; i < pts.length; i++) {
        for (let j = i + 1; j < pts.length; j++) {
          const dx = pts[i].x - pts[j].x;
          const dy = pts[i].y - pts[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist < 145) {
            ctx.beginPath();
            ctx.moveTo(pts[i].x, pts[i].y);
            // Orthogonal PCB trace elbow
            ctx.lineTo(pts[j].x, pts[i].y);
            ctx.lineTo(pts[j].x, pts[j].y);
            ctx.stroke();
          }
        }
      }

      // Cursor interaction lines
      if (!lightenEffects && mouse.x > 0 && mouse.y > 0) {
        ctx.strokeStyle = 'rgba(232, 93, 4, 0.24)';
        for (const p of pts) {
          const dist = Math.hypot(p.x - mouse.x, p.y - mouse.y);
          if (dist < 160) {
            ctx.beginPath();
            ctx.moveTo(mouse.x, mouse.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }
        }
      }

      for (const p of pts) {
        ctx.fillStyle = nodeColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!lightenEffects) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
    };
  }, [lightenEffects, theme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
    />
  );
}
