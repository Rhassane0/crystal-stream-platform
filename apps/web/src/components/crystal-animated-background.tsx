"use client";

import { useEffect, useRef } from "react";

export function CrystalAnimatedBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let frame = 0;
    let width = 0;
    let height = 0;
    const stars: Array<{ x: number; y: number; r: number; o: number; tw: number; vy: number }> = [];
    const gold: Array<{ x: number; y: number; r: number; o: number; tw: number; vy: number; vx: number }> = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars.length = 0;
      gold.length = 0;
      for (let index = 0; index < Math.floor((width * height) / 16000); index += 1) {
        stars.push({ x: Math.random() * width, y: Math.random() * height, r: Math.random() * 1.3 + 0.3, o: Math.random() * 0.5 + 0.1, tw: Math.random() * 0.025 + 0.006, vy: -(Math.random() * 0.04 + 0.008) });
      }
      for (let index = 0; index < Math.floor(width / 45); index += 1) {
        gold.push({ x: Math.random() * width, y: Math.random() * height, r: Math.random() * 2 + 0.6, o: Math.random() * 0.4 + 0.1, tw: Math.random() * 0.018 + 0.005, vy: -(Math.random() * 0.28 + 0.1), vx: (Math.random() - 0.5) * 0.12 });
      }
    };

    const draw = () => {
      context.clearRect(0, 0, width, height);
      stars.forEach((star) => {
        star.o += star.tw;
        if (star.o > 0.65 || star.o < 0.06) star.tw = -star.tw;
        star.y += star.vy;
        if (star.y < -3) star.y = height + 3;
        context.fillStyle = `rgba(226,232,240,${star.o.toFixed(2)})`;
        context.beginPath(); context.arc(star.x, star.y, star.r, 0, Math.PI * 2); context.fill();
      });
      gold.forEach((particle) => {
        particle.o += particle.tw;
        if (particle.o > 0.5 || particle.o < 0.06) particle.tw = -particle.tw;
        particle.y += particle.vy;
        particle.x += particle.vx;
        if (particle.y < -8) { particle.y = height + 8; particle.x = Math.random() * width; }
        const gradient = context.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, particle.r * 3);
        gradient.addColorStop(0, `rgba(232,201,122,${particle.o.toFixed(2)})`);
        gradient.addColorStop(1, "transparent");
        context.fillStyle = gradient;
        context.beginPath(); context.arc(particle.x, particle.y, particle.r * 3, 0, Math.PI * 2); context.fill();
      });
      frame = window.requestAnimationFrame(draw);
    };

    resize();
    draw();
    window.addEventListener("resize", resize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="crystal-page-canvas" aria-hidden="true" />;
}
