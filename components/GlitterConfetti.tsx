"use client";

import { useEffect, useRef } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  shape: "rect" | "square" | "circle" | "diamond";
  opacity: number;
  gravity: number;
  drag: number;
}

const DEFAULT_COLORS = [
  "#B40F69", // AFAS Magenta
  "#F59E0B", // Gold / Amber
  "#10B981", // Emerald Green
  "#3B82F6", // Royal Blue
  "#8B5CF6", // Purple
  "#EC4899", // Pink
  "#FFFFFF", // Bright White
];

export default function GlitterConfetti({
  colors = DEFAULT_COLORS,
  durationMs = 6000,
}: {
  colors?: string[];
  durationMs?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener("resize", handleResize);

    const particles: Particle[] = [];

    const createBurst = (originX: number, originY: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 20 + 8;
        const shapes: Particle["shape"][] = ["rect", "square", "circle", "diamond"];

        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 8,
          size: Math.random() * 11 + 6,
          color: colors[Math.floor(Math.random() * colors.length)],
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.22,
          shape: shapes[Math.floor(Math.random() * shapes.length)],
          opacity: 1,
          gravity: 0.28,
          drag: 0.96,
        });
      }
    };

    // Cannon wave 1: left, center, right
    createBurst(width * 0.15, height * 0.35, 90);
    createBurst(width * 0.5, height * 0.25, 130);
    createBurst(width * 0.85, height * 0.35, 90);

    // Cannon wave 2: staggered cross-fire
    const t1 = setTimeout(() => {
      createBurst(width * 0.3, height * 0.2, 70);
      createBurst(width * 0.7, height * 0.2, 70);
    }, 450);

    // Cannon wave 3: finale burst
    const t2 = setTimeout(() => {
      createBurst(width * 0.5, height * 0.3, 100);
    }, 1100);

    const startTime = Date.now();

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];

        p.vx *= p.drag;
        p.vy *= p.drag;
        p.vy += p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.vRot;
        p.opacity -= 0.0055;

        if (p.opacity <= 0 || p.y > height + 60) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = Math.max(0, p.opacity);
        ctx.fillStyle = p.color;

        if (p.shape === "rect") {
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        } else if (p.shape === "square") {
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        } else if (p.shape === "circle") {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === "diamond") {
          ctx.beginPath();
          ctx.moveTo(0, -p.size / 2);
          ctx.lineTo(p.size / 2, 0);
          ctx.lineTo(0, p.size / 2);
          ctx.lineTo(-p.size / 2, 0);
          ctx.closePath();
          ctx.fill();
        }

        ctx.restore();
      }

      if (particles.length > 0 && Date.now() - startTime < durationMs + 3000) {
        animationFrameId = requestAnimationFrame(render);
      } else {
        ctx.clearRect(0, 0, width, height);
      }
    };

    render();

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(animationFrameId);
    };
  }, [colors, durationMs]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-[9999] h-full w-full"
    />
  );
}
