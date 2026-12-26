/** The usual conditions, with a glyph each. Anything else typed in gets a generic marker. */
export const CONDITIONS: { name: string; glyph: string }[] = [
  { name: "Blinded", glyph: "🙈" },
  { name: "Charmed", glyph: "💘" },
  { name: "Concentrating", glyph: "🧠" },
  { name: "Deafened", glyph: "🔇" },
  { name: "Frightened", glyph: "😱" },
  { name: "Grappled", glyph: "🤼" },
  { name: "Incapacitated", glyph: "💫" },
  { name: "Invisible", glyph: "👻" },
  { name: "Paralyzed", glyph: "⚡" },
  { name: "Poisoned", glyph: "🤢" },
  { name: "Prone", glyph: "🛌" },
  { name: "Restrained", glyph: "⛓" },
  { name: "Stunned", glyph: "😵" },
  { name: "Unconscious", glyph: "💤" },
  { name: "Blessed", glyph: "✨" },
  { name: "Burning", glyph: "🔥" },
  { name: "Hasted", glyph: "🏃" },
  { name: "Marked", glyph: "🎯" },
];

const byName = new Map(CONDITIONS.map((c) => [c.name.toLowerCase(), c.glyph]));

export function conditionGlyph(name: string): string {
  return byName.get(name.trim().toLowerCase()) ?? "◆";
}

/** Health as a colour: green when fine, amber when bloodied, red near zero. */
export function hpColor(hp: number, max: number): string {
  const f = max > 0 ? hp / max : 0;
  return f > 0.5 ? "#4ade80" : f > 0.25 ? "#fbbf24" : "#f87171";
}
