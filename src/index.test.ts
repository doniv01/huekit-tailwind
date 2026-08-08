import { describe, it, expect, expectTypeOf } from "vitest";
import {
  theme,
  toTailwind,
  type ThemeOptions,
  type TokenSet,
} from "./index.js";

describe("theme output", () => {
  it("emits an @theme block", () => {
    const css = theme({ brand: "#3b82f6" });
    expect(css.startsWith("@theme {")).toBe(true);
    expect(css.trim().endsWith("}")).toBe(true);
  });

  it("uses Tailwind's --color-* namespace", () => {
    const css = theme({ brand: "#3b82f6" });
    expect(css).toContain("--color-brand-500:");
  });

  it("emits all 11 stops per color", () => {
    const css = theme({ brand: "#3b82f6" }, { foregrounds: false });
    const vars = css.split("\n").filter((l) => l.includes("--color-brand-"));
    expect(vars).toHaveLength(11);
  });

  it("handles multiple named colors", () => {
    const css = theme({ brand: "#3b82f6", danger: "#ef4444" });
    expect(css).toContain("--color-brand-500:");
    expect(css).toContain("--color-danger-500:");
  });

  it("names a single unnamed color 'color'", () => {
    const css = theme("#3b82f6");
    expect(css).toContain("--color-color-500:");
  });

  it("accepts an OKLCH object", () => {
    const css = theme({ brand: { l: 0.6, c: 0.19, h: 260 } });
    expect(css).toContain("--color-brand-500:");
  });
});

describe("foregrounds", () => {
  it("emits -fg variables by default", () => {
    const css = theme({ brand: "#3b82f6" });
    expect(css).toContain("--color-brand-500-fg:");
  });

  it("omits -fg variables when disabled", () => {
    const css = theme({ brand: "#3b82f6" }, { foregrounds: false });
    expect(css).not.toContain("-fg:");
  });

  it("foreground is black or white", () => {
    const css = theme({ brand: "#3b82f6" });
    const fgLines = css.split("\n").filter((l) => l.includes("-fg:"));
    fgLines.forEach((l) => {
      expect(l).toMatch(/#(000000|ffffff);$/);
    });
  });
});

describe("options", () => {
  it("respects precision", () => {
    const css = theme({ brand: "#3b82f6" }, { precision: 2 });
    expect(css).toMatch(/--color-brand-500: oklch\(\d\.\d{1,2} \d\.\d{1,2} \d+(\.\d{1,2})?\);/);
  });

  it("accepts custom stops", () => {
    const css = theme({ brand: "#3b82f6" }, { stops: { soft: 0.9, deep: 0.2 }, foregrounds: false });
    expect(css).toContain("--color-brand-soft:");
    expect(css).toContain("--color-brand-deep:");
    expect(css).not.toContain("--color-brand-500:");
  });

  it("includeImport prepends the Tailwind import", () => {
    const css = theme({ brand: "#3b82f6" }, { includeImport: true });
    expect(css.startsWith('@import "tailwindcss";')).toBe(true);
    expect(css).toContain("@theme {");
  });

  it("omits the import by default", () => {
    const css = theme({ brand: "#3b82f6" });
    expect(css).not.toContain("@import");
  });
});

describe("gamut behaviour inherited from tokens", () => {
  it("fits chroma to sRGB by default", () => {
    const set = theme({ brand: "#3b82f6" }, { raw: true, precision: 3 });
    Object.values(set.colors.brand.stops).forEach((s) => expect(s.inGamut).toBe(true));
  });

  it("keep mode preserves base chroma", () => {
    const set = theme({ brand: "#3b82f6" }, { raw: true, precision: 3, chromaFit: "keep" });
    const st = set.colors.brand.stops;
    expect(st["50"].oklch.c).toBe(st["500"].oklch.c);
  });

  it("every stop meets WCAG AA against its foreground", () => {
    const set = theme({ brand: "#3b82f6", danger: "#ef4444" }, { raw: true });
    Object.values(set.colors).forEach((scale) =>
      Object.values(scale.stops).forEach((s) => expect(s.contrast).toBeGreaterThanOrEqual(4.5))
    );
  });
});

describe("raw model", () => {
  it("returns a TokenSet with { raw: true }", () => {
    const set = theme({ brand: "#3b82f6" }, { raw: true });
    expect(set).toHaveProperty("colors");
    expect(set.colors).toHaveProperty("brand");
  });

  it("types omitted, literal and variable options honestly", () => {
    const defaultCss = theme({ brand: "#3b82f6" });
    const precisionOptions = { precision: 3 };
    const precisionCss = theme({ brand: "#3b82f6" }, precisionOptions);
    const literalRaw = { raw: true as const, precision: 3 };
    const set: TokenSet = theme({ brand: "#3b82f6" }, literalRaw);
    const widenedRaw = { raw: true };
    const widenedResult = theme({ brand: "#3b82f6" }, widenedRaw);
    const dynamicOptions: ThemeOptions = { raw: Math.random() > 0.5 };
    const dynamicResult = theme({ brand: "#3b82f6" }, dynamicOptions);

    expectTypeOf(defaultCss).toEqualTypeOf<string>();
    expectTypeOf(precisionCss).toEqualTypeOf<string>();
    expectTypeOf(set).toEqualTypeOf<TokenSet>();
    expectTypeOf(widenedResult).toEqualTypeOf<string | TokenSet>();
    expectTypeOf(dynamicResult).toEqualTypeOf<string | TokenSet>();
    expect(Object.keys(set.colors)).toEqual(["brand"]);

    // @ts-expect-error theme() is intentionally not generic at the call site.
    theme<{ raw: true }>({ brand: "#3b82f6" });

    const callWithOptionalRaw = (options?: ThemeOptions & { raw: true }) => {
      // @ts-expect-error Optional raw:true must be narrowed before calling.
      return theme({ brand: "#3b82f6" }, options);
    };
    expect(callWithOptionalRaw()).toContain("@theme {");
  });
});

describe("toTailwind", () => {
  it("formats an existing TokenSet", () => {
    const set = theme({ brand: "#3b82f6" }, { raw: true });
    const css = toTailwind(set);
    expect(css).toContain("--color-brand-500:");
  });

  it("round-trips: theme() css equals toTailwind(raw)", () => {
    const css = theme({ brand: "#3b82f6" });
    const set = theme({ brand: "#3b82f6" }, { raw: true });
    expect(toTailwind(set)).toBe(css);
  });

  it("supports filtering a TokenSet by hand", () => {
    const set = theme({ brand: "#3b82f6" }, { raw: true });
    delete set.colors.brand.stops["950"];
    const css = toTailwind(set);
    expect(css).not.toContain("--color-brand-950:");
    expect(css).toContain("--color-brand-900:");
  });

  it("throws on an empty token set", () => {
    expect(() => toTailwind({ colors: {} })).toThrow(/no colors/);
    expect(() =>
      toTailwind({ colors: { brand: { name: "brand", base: { l: 0, c: 0, h: 0 }, stops: {} } } })
    ).toThrow(/no stops/);
    expect(() => toTailwind(null as unknown as TokenSet)).toThrow(/TokenSet/);
  });
});

describe("validation", () => {
  it("rejects invalid hex", () => {
    expect(() => theme({ brand: "nope" })).toThrow();
    expect(() =>
      theme({ brand: "#3b82f6" }, null as unknown as ThemeOptions)
    ).toThrow(/options must be an object/);
    expect(() =>
      theme(
        { brand: "#3b82f6" },
        { raw: "yes" } as unknown as ThemeOptions
      )
    ).toThrow(/raw must be a boolean/);
  });

  it("rejects unsafe names and foreground collisions", () => {
    expect(() => theme({ "evil}": "#3b82f6" })).toThrow();
    expect(() =>
      theme(
        { brand: "#3b82f6" },
        { stops: { "500": 0.6, "500-fg": 0.5 } }
      )
    ).toThrow(/duplicate variable "--color-brand-500-fg"/);
  });

  it("rejects injected TokenSet values and never emits NaN", () => {
    const css = theme({ brand: "#3b82f6", danger: "#ef4444" });
    expect(css).not.toContain("NaN");

    const set = theme({ brand: "#3b82f6" }, { raw: true });
    const stop = set.colors.brand.stops["500"];
    const safeValue = stop.value;
    stop.value = "red; } body { color: red";
    expect(() => toTailwind(set)).toThrow(/unsafe or invalid stop value/);

    stop.value = safeValue;
    (stop as unknown as { foreground: string }).foreground =
      "#fff; } body { color: red";
    expect(() => toTailwind(set)).toThrow(/foreground must be/);
  });
});
