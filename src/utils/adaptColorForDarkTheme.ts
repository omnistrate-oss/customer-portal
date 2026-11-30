/**
 * Many shared components pass literal light-theme colors (for example "#414651") to text.
 * In the console's dark theme those colors are unreadable on dark surfaces. This maps a
 * literal color to a readable one: dark neutrals become the console's primary or secondary
 * text color, and saturated colors are mixed with white. CSS variables and keywords pass
 * through unchanged, because the theme already remaps them.
 */
const parseColor = (color: string): [number, number, number] | null => {
  const value = color.trim().toLowerCase();
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/);
  if (hex) {
    const digits = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
  }
  const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
};

export const adaptColorForDarkTheme = (color: unknown): unknown => {
  if (typeof color !== "string") return color;
  const rgb = parseColor(color);
  if (!rgb) return color;
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2 / 255;
  const saturation = max === min ? 0 : (max - min) / 255 / (1 - Math.abs(2 * lightness - 1));
  if (saturation < 0.25) {
    if (lightness < 0.3) return "var(--console-text-primary)";
    if (lightness < 0.6) return "var(--console-text-secondary)";
    return color;
  }
  return lightness < 0.6 ? `color-mix(in srgb, ${color} 55%, white)` : color;
};
