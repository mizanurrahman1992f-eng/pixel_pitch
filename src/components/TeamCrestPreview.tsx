import { useEffect, useRef } from 'react';
import { CREST_SIZE } from '../shared/teamPresets.ts';
import type { TeamConfig } from '../shared/teamPresets.ts';

interface TeamCrestPreviewProps {
  crest: string[];
  size?: number;
  className?: string;
}

export function TeamCrestPreview({ crest, size = 40, className = '' }: TeamCrestPreviewProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${CREST_SIZE} ${CREST_SIZE}`}
      shapeRendering="crispEdges"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {crest.map((color, idx) => {
        if (!color) return null;
        const x = idx % CREST_SIZE;
        const y = Math.floor(idx / CREST_SIZE);
        return <rect key={idx} x={x} y={y} width={1} height={1} fill={color} />;
      })}
    </svg>
  );
}

interface TeamKitSpriteProps {
  team: TeamConfig;
  animate?: boolean;
  scale?: number;
}

export function TeamKitSprite({ team, animate = true, scale = 4 }: TeamKitSpriteProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let tick = 0;

    const draw = () => {
      tick += 1;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const s = scale;
      const ox = 8;
      const oy = 6;
      const px = (x: number, y: number, w: number, h: number, c: string) => {
        ctx.fillStyle = c;
        ctx.fillRect((ox + x) * s, (oy + y) * s, w * s, h * s);
      };

      const stride = animate ? Math.round(Math.sin(tick * 0.14) * 1.2) : 0;

      // Shadow
      px(2, 22, 12, 2, 'rgba(0,0,0,0.35)');

      // Hair & Head
      px(4, 0, 8, 2, team.hairColor);
      px(4, 2, 8, 5, team.skinTone);
      px(9, 4, 1, 1, '#0F172A');
      px(6, 4, 1, 1, '#0F172A');

      // Jersey base
      px(3, 7, 10, 8, team.primaryColor);
      px(1, 7, 2, 5, team.primaryColor);
      px(13, 7, 2, 5, team.primaryColor);

      // Kit Pattern
      if (team.pattern === 'stripes') {
        px(4, 7, 2, 8, team.secondaryColor);
        px(8, 7, 2, 8, team.secondaryColor);
        px(12, 7, 1, 8, team.secondaryColor);
      } else if (team.pattern === 'hoops') {
        px(3, 9, 10, 2, team.secondaryColor);
        px(3, 12, 10, 2, team.secondaryColor);
      } else if (team.pattern === 'sash') {
        for (let i = 0; i < 6; i++) {
          px(3 + i, 7 + i, 2, 2, team.secondaryColor);
        }
      } else if (team.pattern === 'halves') {
        px(8, 7, 5, 8, team.secondaryColor);
        px(13, 7, 2, 5, team.secondaryColor);
      } else {
        px(6, 7, 4, 2, team.secondaryColor);
      }

      // Hands
      px(1, 12 - stride, 2, 2, team.skinTone);
      px(13, 12 + stride, 2, 2, team.skinTone);

      // Shorts
      px(4, 15, 8, 3, team.shortsColor);

      // Socks & Boots
      px(4, 18 + stride, 3, 3, team.socksColor);
      px(4, 21 + stride, 3, 1, '#0F172A');
      px(9, 18 - stride, 3, 3, team.socksColor);
      px(9, 21 - stride, 3, 1, '#0F172A');

      if (animate) {
        raf = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => cancelAnimationFrame(raf);
  }, [team, animate, scale]);

  return (
    <canvas
      ref={canvasRef}
      width={32 * scale}
      height={34 * scale}
      className="pixelated"
    />
  );
}
