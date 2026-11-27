import { useEffect, useRef, useState } from 'react';

import { useThemeColors } from '@x10/shared/ui';

import { getYardPalette, useDecoratedYard, type YardSceneProps } from './yardVisuals';

const WORLD_W = 186;
const WORLD_H = 128;

export default function YardCanvas({
  spots,
  trailers,
  legs,
  lens,
  role,
  activeSub,
  selectedId,
  onSelect,
  now,
  reducedMotion,
}: YardSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const theme = useThemeColors();
  const palette = getYardPalette(theme.dark);
  const { items } = useDecoratedYard(spots, trailers, lens, palette, now);
  const [size, setSize] = useState({ width: 960, height: 640 });

  // Measure container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute world-to-canvas transform
  const padX = 24;
  const padTop = size.width > 640 ? 94 : 44;
  const padBottom = size.width > 640 ? 64 : 40;
  const availW = Math.max(100, size.width - padX * 2);
  const availH = Math.max(100, size.height - padTop - padBottom);
  const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
  const offsetX = (size.width - WORLD_W * scale) / 2;
  const offsetY = padTop + (availH - WORLD_H * scale) / 2;

  // Render loop (paused when hidden or reducedMotion)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);

    let rafId = 0;
    const startTs = performance.now();

    const toX = (wx: number) => offsetX + wx * scale;
    const toY = (wy: number) => offsetY + wy * scale;

    const draw = (ts: number) => {
      const t = reducedMotion ? 0 : (ts - startTs) / 1000;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Wet asphalt yard ground
      ctx.fillStyle = palette.asphalt;
      ctx.fillRect(0, 0, size.width, size.height);

      // Subtle concrete apron slabs
      ctx.fillStyle = palette.asphaltPanel;
      ctx.fillRect(toX(4), toY(22), 178 * scale, 98 * scale);

      // 2. Floodlight warm pools from 4 perimeter light masts
      const masts = [
        { x: 26, y: 26 },
        { x: 158, y: 26 },
        { x: 26, y: 108 },
        { x: 158, y: 108 },
      ];
      for (const m of masts) {
        const cx = toX(m.x);
        const cy = toY(m.y);
        const r = 46 * scale;
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        grad.addColorStop(0, palette.floodlight);
        grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Warehouse north wall (door row)
      ctx.fillStyle = palette.buildingFill;
      ctx.strokeStyle = palette.buildingStroke;
      ctx.lineWidth = 1.2;
      ctx.fillRect(toX(8), toY(1), 170 * scale, 10 * scale);
      ctx.strokeRect(toX(8), toY(1), 170 * scale, 10 * scale);

      ctx.fillStyle = palette.inkMuted;
      ctx.font = `600 ${Math.max(9, Math.round(2.4 * scale))}px ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.fillText('LOADING WALL · DOORS D01–D12', toX(12), toY(7.2));
      ctx.fillText('REEFER PLUGS P01–P08', toX(12), toY(29.5));
      ctx.fillText('STAGING LANES (2-DEEP)', toX(12), toY(50));
      ctx.fillText('OVERFLOW APRON', toX(12), toY(105.5));
      ctx.fillText('LONG-TERM', toX(126), toY(27.5));

      // 4. Painted bays for all 96 spots
      const bayW = 7.4 * scale;
      const bayH = 8.4 * scale;
      for (const spot of spots) {
        const sx = toX(spot.x) - bayW / 2;
        const sy = toY(spot.y) - bayH / 2;
        ctx.fillStyle = spot.active ? palette.bayFill : palette.bayInactive;
        ctx.strokeStyle = spot.hasPlug ? palette.plugCyan : palette.bayStroke;
        ctx.lineWidth = spot.hasPlug ? 1.15 : 0.9;
        ctx.beginPath();
        ctx.roundRect(sx, sy, bayW, bayH, Math.max(1.5, 0.8 * scale));
        ctx.fill();
        ctx.stroke();

        // Plug pedestal beacon on powered spots
        if (spot.hasPlug) {
          ctx.fillStyle = palette.plugCyan;
          ctx.beginPath();
          ctx.arc(toX(spot.x), sy - 1.6 * scale, Math.max(1.6, 0.9 * scale), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 5. Blocked lane connectors (when lens === 'blocked' or always subtle)
      for (const item of items) {
        if (item.blocker) {
          const bSpot = spots.find((s) => s.id === item.blocker!.spotId);
          if (bSpot) {
            ctx.save();
            ctx.strokeStyle = palette.alertAmber;
            ctx.lineWidth = lens === 'blocked' ? 2 : 1;
            ctx.setLineDash([3, 2]);
            ctx.beginPath();
            ctx.moveTo(toX(bSpot.x), toY(bSpot.y));
            ctx.lineTo(toX(item.spot.x), toY(item.spot.y));
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 6. Trailers + roof snow proportional to hoursSinceLastMove
      const trW = 5.8 * scale;
      const trH = 7.2 * scale;
      const nextCrewMove =
        role === 'crew'
          ? legs.find((l) => l.move.assignedTo === activeSub) ?? legs[0]
          : null;

      for (const item of items) {
        const cx = toX(item.spot.x);
        const cy = toY(item.spot.y);
        const tx = cx - trW / 2;
        const ty = cy - trH / 2;
        const isSelected = selectedId === item.trailer.id;
        const isCrewNext = nextCrewMove?.move.trailerId === item.trailer.id;

        // Crew role dims non-assigned trailers slightly so next move pops
        const dimmed = role === 'crew' && !isCrewNext && !isSelected && !item.unpluggedAlert;

        // Unplugged reefer pulsing amber exhaust halo
        if (item.unpluggedAlert) {
          const pulse = reducedMotion ? 0.55 : 0.35 + 0.35 * Math.sin(t * 4.2);
          ctx.save();
          ctx.fillStyle = `rgba(245, 158, 11, ${pulse.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(cx, ty - 1.2 * scale, (3.2 + pulse * 1.4) * scale, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Trailer body
        ctx.save();
        ctx.globalAlpha = dimmed ? 0.58 : 1;
        ctx.fillStyle = item.fillColor;
        ctx.beginPath();
        ctx.roundRect(tx, ty, trW, trH, Math.max(1.5, 0.7 * scale));
        ctx.fill();

        // Roof snow layer proportional to hoursSinceLastMove (0 -> dark roof, 48h+ -> white cap)
        if (item.snowFraction > 0.04) {
          const snowInset = 0.65 * scale;
          const snowH = Math.max(1.2, (trH - snowInset * 2) * item.snowFraction);
          ctx.fillStyle = palette.snow;
          ctx.globalAlpha = (dimmed ? 0.52 : 0.9) * (0.35 + 0.65 * item.snowFraction);
          ctx.beginPath();
          ctx.roundRect(tx + snowInset, ty + snowInset, trW - snowInset * 2, snowH, Math.max(1, 0.4 * scale));
          ctx.fill();
        }

        // Plugged reefer cyan cable arc
        if (item.trailer.kind === 'reefer' && item.trailer.plugged) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = palette.plugCyan;
          ctx.lineWidth = Math.max(1.2, 0.5 * scale);
          ctx.beginPath();
          ctx.moveTo(cx, ty - 2 * scale);
          ctx.quadraticCurveTo(cx + 2.4 * scale, ty - 1 * scale, cx + 1.2 * scale, ty + 0.8 * scale);
          ctx.stroke();
        }

        // Selection or crew-next highlight ring
        if (isSelected || isCrewNext) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = isSelected ? palette.snow : palette.plugCyan;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.roundRect(tx - 2, ty - 2, trW + 4, trH + 4, Math.max(2, 1 * scale));
          ctx.stroke();
        }

        ctx.restore();
      }

      // 7. Queued moves as dotted arrows + animated jockey tractor dot
      if (legs.length > 0) {
        ctx.save();
        legs.forEach((leg, idx) => {
          const isFocusLeg = role === 'crew' && nextCrewMove?.move.id === leg.move.id;
          ctx.strokeStyle = isFocusLeg ? palette.plugCyan : palette.moveArrow;
          ctx.lineWidth = isFocusLeg ? 2.2 : 1.3;
          ctx.globalAlpha = isFocusLeg ? 1 : role === 'crew' ? 0.4 : 0.82;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(toX(leg.fromPos.x), toY(leg.fromPos.y));
          ctx.lineTo(toX(leg.toPos.x), toY(leg.toPos.y));
          ctx.stroke();

          // Small sequence pill at midpoint
          ctx.setLineDash([]);
          const mx = toX((leg.fromPos.x + leg.toPos.x) / 2);
          const my = toY((leg.fromPos.y + leg.toPos.y) / 2);
          ctx.fillStyle = isFocusLeg ? palette.plugCyan : palette.accent;
          ctx.beginPath();
          ctx.arc(mx, my, Math.max(6, 1.9 * scale), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.font = `700 ${Math.max(8, Math.round(1.9 * scale))}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), mx, my + 0.5);
        });

        // Jockey tractor dot driving the ordered route
        const totalLegs = legs.length;
        const speed = 0.28; // legs per second
        const progress = reducedMotion ? 0.35 : (t * speed) % totalLegs;
        const legIdx = Math.floor(progress);
        const frac = progress - legIdx;
        const activeLeg = legs[legIdx];
        if (activeLeg) {
          const jx = toX(activeLeg.fromPos.x + (activeLeg.toPos.x - activeLeg.fromPos.x) * frac);
          const jy = toY(activeLeg.fromPos.y + (activeLeg.toPos.y - activeLeg.fromPos.y) * frac);
          ctx.globalAlpha = 1;
          ctx.fillStyle = palette.tractor;
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(jx, jy, Math.max(4, 1.4 * scale), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();

      if (!reducedMotion && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw(performance.now());
    const onVisibility = () => {
      if (!document.hidden && !reducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [spots, items, legs, lens, role, activeSub, selectedId, palette, size, scale, offsetX, offsetY, reducedMotion]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const wx = (cx - offsetX) / scale;
    const wy = (cy - offsetY) / scale;

    let hit: string | null = null;
    let bestDist = 7.5;
    for (const item of items) {
      const d = Math.hypot(item.spot.x - wx, item.spot.y - wy);
      if (d < bestDist) {
        bestDist = d;
        hit = item.trailer.id;
      }
    }
    onSelect(hit);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none"
      data-testid="yard-canvas-wrap"
    >
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        data-testid="yard-canvas"
        role="img"
        aria-label={`Trailer yard canvas showing ${items.length} parked trailers and ${legs.length} queued jockey moves`}
        className="h-full w-full cursor-pointer block"
      />
      {/* Invisible accessible snow-depth summary for screen readers & deterministic parity checks */}
      <div className="sr-only" data-testid="yard-snow-index">
        {items.slice(0, 10).map((it) => (
          <span key={it.trailer.id} data-plate={it.trailer.plate} data-snow-hours={it.snowHours}>
            {it.trailer.plate}: {it.snowHours}h snow
          </span>
        ))}
      </div>
    </div>
  );
}
