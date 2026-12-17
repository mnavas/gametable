// Polyhedral die silhouettes (inline SVG, inherits currentColor).

const SHAPES: Record<number, { outline: string; facets?: string }> = {
  4: { outline: "12,2 22,20 2,20", facets: "M12 2 L12 14 M2 20 L12 14 L22 20" },
  6: { outline: "4,4 20,4 20,20 4,20", facets: "M4 4 L8 8 L20 8 M8 8 L8 20" },
  8: { outline: "12,1.5 22,12 12,22.5 2,12", facets: "M2 12 L22 12 M12 1.5 L8 12 L12 22.5 L16 12 Z" },
  10: { outline: "12,1.5 22,10 12,22.5 2,10", facets: "M2 10 L12 14 L22 10 M12 14 L12 22.5 M12 1.5 L12 14" },
  12: { outline: "12,1.5 22,8.8 18.2,21 5.8,21 2,8.8", facets: "M12 6 L17 9.7 L15 15.5 L9 15.5 L7 9.7 Z M12 1.5 L12 6 M22 8.8 L17 9.7 M18.2 21 L15 15.5 M5.8 21 L9 15.5 M2 8.8 L7 9.7" },
  20: { outline: "12,1.5 21.5,7 21.5,17 12,22.5 2.5,17 2.5,7", facets: "M12 6.5 L17.5 15.5 L6.5 15.5 Z M12 1.5 L12 6.5 M21.5 17 L17.5 15.5 M2.5 17 L6.5 15.5 M2.5 7 L12 6.5 L21.5 7 M12 22.5 L6.5 15.5 M12 22.5 L17.5 15.5" },
};

export default function DieIcon({ sides, size = 22, filled = false }: { sides: number; size?: number; filled?: boolean }) {
  const shape = SHAPES[sides === 100 ? 10 : sides] ?? SHAPES[6];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
      <polygon
        points={shape.outline}
        fill={filled ? "currentColor" : "none"}
        fillOpacity={filled ? 0.18 : 0}
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {shape.facets && <path d={shape.facets} fill="none" stroke="currentColor" strokeWidth="0.9" strokeLinejoin="round" opacity="0.6" />}
      {sides === 100 && (
        <text x="12" y="13.5" textAnchor="middle" fontSize="7" fontWeight="800" fill="currentColor" fontFamily="system-ui">%</text>
      )}
    </svg>
  );
}
