import { describe, expect, test } from "bun:test";

const REVIEW = new URL("./review-submit-section.tsx", import.meta.url);
const THEME = new URL("../../../../globals.css", import.meta.url);

type RGB = [number, number, number];

function variables(block: string): Map<string, string> {
  return new Map(Array.from(block.matchAll(/(--[\w-]+):\s*([^;]+);/g), (match) => [match[1]!, match[2]!.trim()]));
}

function resolve(tokens: Map<string, string>, key: string): string {
  const value = tokens.get(key);
  if (!value) throw new Error(`Missing theme token: ${key}`);
  const alias = /^var\((--[\w-]+)\)$/.exec(value);
  return alias ? resolve(tokens, alias[1]!) : value;
}

function rgb(color: string, backdrop?: RGB): RGB {
  const hex = /^#([\da-f]{6})$/i.exec(color);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1]!.slice(i, i + 2), 16)) as RGB;
  const alpha = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/.exec(color);
  if (!alpha || !backdrop) throw new Error(`Unsupported test color: ${color}`);
  const opacity = Number(alpha[4]);
  return [1, 2, 3].map((i) => Number(alpha[i]) * opacity + backdrop[i - 1]! * (1 - opacity)) as RGB;
}

function luminance(color: RGB): number {
  const channels = color.map((value) => {
    const v = value / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: RGB, b: RGB): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe("CourseSpec Review & Submit theme", () => {
  test("workflow styling uses theme tokens instead of direct palette utilities", async () => {
    const source = await Bun.file(REVIEW).text();
    expect(source).not.toMatch(/\b(?:bg|text|border)-(?:emerald|amber|blue)-\d+/);
    for (const tone of ["success", "warning", "info"]) {
      expect(source).toContain(`bg-${tone}-bg`);
      expect(source).toContain(`text-${tone}-foreground`);
    }
  });

  test("semantic status text meets 4.5:1 against card, tinted card and hover in both themes", async () => {
    const css = await Bun.file(THEME).text();
    const light = variables(/^:root\s*\{([\s\S]*?)^\}/m.exec(css)?.[1] ?? "");
    const dark = new Map([...light, ...variables(/^\.dark\s*\{([\s\S]*?)^\}/m.exec(css)?.[1] ?? "")]);
    for (const tokens of [light, dark]) {
      const card = rgb(resolve(tokens, "--card"));
      const hover = rgb(resolve(tokens, "--surface-hover"));
      for (const tone of ["success", "warning", "info"]) {
        const fg = rgb(resolve(tokens, `--${tone}-foreground`));
        const tinted = rgb(resolve(tokens, `--${tone}-bg`), card);
        expect(contrast(fg, card)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fg, tinted)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(fg, hover)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rgb(resolve(tokens, "--foreground")), tinted)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
