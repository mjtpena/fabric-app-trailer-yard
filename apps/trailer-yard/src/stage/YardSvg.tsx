import { useThemeColors } from '@x10/shared/ui';

import { getYardPalette, useDecoratedYard, type YardSceneProps } from './yardVisuals';

export function YardSvg({
  spots,
  trailers,
  legs,
  lens,
  role,
  activeSub,
  selectedId,
  onSelect,
  now,
}: YardSceneProps) {
  const theme = useThemeColors();
  const palette = getYardPalette(theme.dark);
  const { items } = useDecoratedYard(spots, trailers, lens, palette, now);

  const nextCrewMove =
    role === 'crew'
      ? legs.find((l) => l.move.assignedTo === activeSub) ?? legs[0]
      : null;

  return (
    <div className="h-full w-full flex items-center justify-center p-4" data-testid="yard-svg-wrap">
      <svg
        viewBox="0 0 186 128"
        className="w-full h-full max-h-full select-none"
        role="img"
        aria-label={`Trailer yard SVG plan showing ${items.length} parked trailers and ${legs.length} queued moves`}
        data-testid="yard-svg"
        onClick={() => onSelect(null)}
      >
        <defs>
          <radialGradient id="yard-flood" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity={palette.dark ? '0.16' : '0.12'} />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Yard pavement */}
        <rect x="0" y="0" width="186" height="128" rx="3" fill={palette.asphalt} />
        <rect x="4" y="22" width="178" height="98" rx="2" fill={palette.asphaltPanel} />

        {/* Floodlight pools */}
        <circle cx="26" cy="26" r="42" fill="url(#yard-flood)" />
        <circle cx="158" cy="26" r="42" fill="url(#yard-flood)" />
        <circle cx="26" cy="108" r="42" fill="url(#yard-flood)" />
        <circle cx="158" cy="108" r="42" fill="url(#yard-flood)" />

        {/* Loading wall */}
        <rect x="8" y="1" width="170" height="10" rx="1.2" fill={palette.buildingFill} stroke={palette.buildingStroke} strokeWidth="0.4" />
        <text x="12" y="7.2" fill={palette.inkMuted} fontSize="2.6" fontFamily="ui-monospace, monospace" fontWeight="600">
          LOADING WALL · DOORS D01–D12
        </text>
        <text x="12" y="29.5" fill={palette.inkMuted} fontSize="2.3" fontFamily="ui-monospace, monospace" fontWeight="600">
          REEFER PLUGS P01–P08
        </text>
        <text x="12" y="49.5" fill={palette.inkMuted} fontSize="2.3" fontFamily="ui-monospace, monospace" fontWeight="600">
          STAGING LANES (2-DEEP)
        </text>
        <text x="12" y="105" fill={palette.inkMuted} fontSize="2.3" fontFamily="ui-monospace, monospace" fontWeight="600">
          OVERFLOW APRON
        </text>
        <text x="126" y="27.2" fill={palette.inkMuted} fontSize="2.3" fontFamily="ui-monospace, monospace" fontWeight="600">
          LONG-TERM
        </text>

        {/* Painted bays */}
        {spots.map((spot) => (
          <g key={spot.id}>
            <rect
              x={spot.x - 3.7}
              y={spot.y - 4.2}
              width="7.4"
              height="8.4"
              rx="0.8"
              fill={spot.active ? palette.bayFill : palette.bayInactive}
              stroke={spot.hasPlug ? palette.plugCyan : palette.bayStroke}
              strokeWidth={spot.hasPlug ? 0.45 : 0.3}
            />
            {spot.hasPlug && (
              <circle cx={spot.x} cy={spot.y - 5.2} r="0.9" fill={palette.plugCyan} />
            )}
          </g>
        ))}

        {/* Trailers with snow depth bar proportional to hoursSinceLastMove */}
        {items.map((item) => {
          const isSelected = selectedId === item.trailer.id;
          const isCrewNext = nextCrewMove?.move.trailerId === item.trailer.id;
          const dimmed = role === 'crew' && !isCrewNext && !isSelected && !item.unpluggedAlert;
          const snowH = Math.max(0, 6.0 * item.snowFraction);
          return (
            <g
              key={item.trailer.id}
              data-plate={item.trailer.plate}
              data-snow-hours={item.snowHours}
              style={{ cursor: 'pointer', opacity: dimmed ? 0.58 : 1 }}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(item.trailer.id);
              }}
            >
              {item.unpluggedAlert && (
                <circle
                  cx={item.spot.x}
                  cy={item.spot.y - 4.5}
                  r="3.2"
                  fill={palette.alertAmber}
                  fillOpacity="0.38"
                />
              )}
              <rect
                x={item.spot.x - 2.9}
                y={item.spot.y - 3.6}
                width="5.8"
                height="7.2"
                rx="0.7"
                fill={item.fillColor}
                stroke={isSelected ? palette.snow : isCrewNext ? palette.plugCyan : 'none'}
                strokeWidth={isSelected || isCrewNext ? 0.8 : 0}
              />
              {item.snowFraction > 0.04 && (
                <rect
                  x={item.spot.x - 2.2}
                  y={item.spot.y - 3.0}
                  width="4.4"
                  height={snowH}
                  rx="0.4"
                  fill={palette.snow}
                  fillOpacity={0.35 + 0.65 * item.snowFraction}
                />
              )}
              {item.trailer.kind === 'reefer' && item.trailer.plugged && (
                <path
                  d={`M ${item.spot.x} ${item.spot.y - 5.2} Q ${item.spot.x + 2.4} ${item.spot.y - 4.2} ${item.spot.x + 1.2} ${item.spot.y - 2.6}`}
                  fill="none"
                  stroke={palette.plugCyan}
                  strokeWidth="0.5"
                />
              )}
              <title>
                {`${item.trailer.plate} (${item.spot.code}) · ${item.snowHours}h since last move`}
              </title>
            </g>
          );
        })}

        {/* Queued moves dotted route */}
        {legs.map((leg, idx) => {
          const isFocusLeg = role === 'crew' && nextCrewMove?.move.id === leg.move.id;
          const mx = (leg.fromPos.x + leg.toPos.x) / 2;
          const my = (leg.fromPos.y + leg.toPos.y) / 2;
          return (
            <g key={leg.move.id} opacity={isFocusLeg ? 1 : role === 'crew' ? 0.45 : 0.85}>
              <line
                x1={leg.fromPos.x}
                y1={leg.fromPos.y}
                x2={leg.toPos.x}
                y2={leg.toPos.y}
                stroke={isFocusLeg ? palette.plugCyan : palette.moveArrow}
                strokeWidth={isFocusLeg ? 0.9 : 0.55}
                strokeDasharray="1.8 1.2"
              />
              <circle cx={mx} cy={my} r="2.2" fill={isFocusLeg ? palette.plugCyan : palette.accent} />
              <text
                x={mx}
                y={my + 0.8}
                fill="#ffffff"
                fontSize="2.2"
                fontFamily="ui-monospace, monospace"
                fontWeight="700"
                textAnchor="middle"
              >
                {idx + 1}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
