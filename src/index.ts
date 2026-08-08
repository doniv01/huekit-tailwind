/**
 * @huekit/tailwind — turn brand colors into a Tailwind v4 @theme block
 *
 * A formatter over @huekit/tokens. Give it your brand colors, get back CSS
 * you can paste straight into your Tailwind entry file.
 *
 * Part of huekit, the OKLCH toolkit for designers.
 */

import {
  tokens,
  type ChromaFit,
  type ColorInput,
  type TokenSet,
  type TokensOptions,
} from "@huekit/tokens";

export type {
  ChromaFit,
  ColorInput,
  OklchColor,
  TokenScale,
  TokenSet,
  TokenStop,
} from "@huekit/tokens";

export interface ToTailwindOptions {
  /** Emit a --color-{name}-{stop}-fg variable per stop. Default: true. */
  foregrounds?: boolean;
  /** Prepend `@import "tailwindcss";` to the @theme block. Default: false. */
  includeImport?: boolean;
}

export interface ThemeOptions extends ToTailwindOptions {
  /** Return the underlying TokenSet instead of a CSS string. */
  raw?: boolean;
  /** Decimal places in oklch() values (default: 4). */
  precision?: TokensOptions["precision"];
  /** Custom stop -> lightness map. Defaults to an 11-stop ramp. */
  stops?: TokensOptions["stops"];
  /**
   * Fit chroma to the sRGB gamut per stop (default) or keep the base chroma.
   * Use 'keep' when targeting a wider gamut such as Display P3.
   */
  chromaFit?: ChromaFit;
}

/**
 * Generate a Tailwind v4 `@theme` block from one or more brand colors.
 *
 * Tailwind v4 reads `--color-*` custom properties from `@theme` and generates
 * the matching utilities, so `--color-brand-500` gives you `bg-brand-500`,
 * `text-brand-500`, `border-brand-500` and the rest.
 *
 * @example
 * theme({ brand: '#3b82f6' })
 * // @theme {
 * //   --color-brand-50: oklch(0.971 0.013 259.815);
 * //   --color-brand-50-fg: #000000;
 * //   ...
 * // }
 */
export function theme(
  input: ColorInput | Record<string, ColorInput>,
  options: ThemeOptions & { raw: true }
): TokenSet;
export function theme(
  input: ColorInput | Record<string, ColorInput>,
  options?: ThemeOptions & { raw?: false | undefined }
): string;
export function theme(
  input: ColorInput | Record<string, ColorInput>,
  options: ThemeOptions
): string | TokenSet;
export function theme(
  input: ColorInput | Record<string, ColorInput>,
  options: ThemeOptions = {}
): string | TokenSet {
  validateThemeOptions(options);
  const tokenOptions: TokensOptions = {
    raw: true,
    precision: options.precision,
    stops: options.stops,
    chromaFit: options.chromaFit,
  };
  const set = tokens(input, { ...tokenOptions, raw: true });
  if (options.raw) return set;
  return toTailwind(set, options);
}

/**
 * Format an existing TokenSet as a Tailwind v4 `@theme` block.
 * Useful when you have built or filtered a TokenSet by hand.
 */
export function toTailwind(
  set: TokenSet,
  options: ToTailwindOptions = {}
): string {
  validateToTailwindOptions(options);
  const withFg = options.foregrounds ?? true;
  if (!isRecord(set) || !isRecord(set.colors)) {
    throw new Error("toTailwind(): expected a TokenSet with a colors object.");
  }

  const colors = set.colors as Record<string, unknown>;
  const names = Object.keys(colors);
  if (names.length === 0) {
    throw new Error("toTailwind(): the token set contains no colors.");
  }
  const single = names.length === 1 && names[0] === "color";

  const lines: string[] = [];
  if (options.includeImport) {
    lines.push('@import "tailwindcss";', "");
  }
  lines.push("@theme {");

  const emitted = new Set<string>();
  for (const [name, scale] of Object.entries(colors)) {
    const label = single ? "color" : assertIdent(name, "color name");
    if (!isRecord(scale) || !isRecord(scale.stops)) {
      throw new Error(`toTailwind(): color "${name}" must contain a stops object.`);
    }
    const stops = Object.values(scale.stops);
    if (stops.length === 0) {
      throw new Error(`toTailwind(): color "${name}" contains no stops.`);
    }

    for (const stop of stops) {
      if (!isRecord(stop) || typeof stop.stop !== "string") {
        throw new Error(`toTailwind(): color "${name}" contains a malformed stop.`);
      }
      const key = assertStopKey(stop.stop);
      const varName = `--color-${label}-${key}`;
      addDeclaration(lines, emitted, varName, assertOklchValue(stop.value));
      if (withFg) {
        addDeclaration(
          lines,
          emitted,
          `${varName}-fg`,
          assertForeground(stop.foreground)
        );
      }
    }
  }

  lines.push("}");
  return lines.join("\n");
}

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const CSS_NUMBER = "[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?";
const OKLCH_RE = new RegExp(
  `^oklch\\(\\s*(${CSS_NUMBER})\\s+(${CSS_NUMBER})\\s+(${CSS_NUMBER})\\s*\\)$`
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function validateThemeOptions(options: unknown): asserts options is ThemeOptions {
  if (!isRecord(options)) {
    throw new Error("theme(): options must be an object.");
  }
  assertOptionalBoolean(options.raw, "theme(): raw");
  assertOptionalBoolean(options.foregrounds, "theme(): foregrounds");
  assertOptionalBoolean(options.includeImport, "theme(): includeImport");
}

function validateToTailwindOptions(
  options: unknown
): asserts options is ToTailwindOptions {
  if (!isRecord(options)) {
    throw new Error("toTailwind(): options must be an object.");
  }
  assertOptionalBoolean(options.foregrounds, "toTailwind(): foregrounds");
  assertOptionalBoolean(options.includeImport, "toTailwind(): includeImport");
}

function assertOptionalBoolean(value: unknown, label: string): void {
  if (value !== undefined && typeof value !== "boolean") {
    throw new Error(`${label} must be a boolean.`);
  }
}

function assertOklchValue(value: unknown): string {
  if (typeof value !== "string") {
    throw new Error("toTailwind(): stop value must be an oklch() string.");
  }
  const match = OKLCH_RE.exec(value.trim());
  if (!match) {
    throw new Error(`toTailwind(): unsafe or invalid stop value "${value}".`);
  }
  const [l, c, h] = match.slice(1).map(Number);
  if (![l, c, h].every(Number.isFinite) || l < 0 || l > 1 || c < 0) {
    throw new Error(`toTailwind(): invalid oklch() components in "${value}".`);
  }
  return `oklch(${match[1]} ${match[2]} ${match[3]})`;
}

function assertForeground(value: unknown): "#000000" | "#ffffff" {
  if (typeof value === "string" && /^#(?:000000|ffffff)$/i.test(value)) {
    return value.toLowerCase() as "#000000" | "#ffffff";
  }
  throw new Error("toTailwind(): foreground must be #000000 or #ffffff.");
}

function addDeclaration(
  lines: string[],
  emitted: Set<string>,
  property: string,
  value: string
): void {
  if (emitted.has(property)) {
    throw new Error(
      `toTailwind(): duplicate variable "${property}". ` +
        "Color and stop names must produce unique variable names."
    );
  }
  emitted.add(property);
  lines.push(`  ${property}: ${value};`);
}

function assertIdent(value: string, label: string): string {
  if (!IDENT_RE.test(value)) {
    throw new Error(
      `@huekit/tailwind: invalid ${label} "${value}". ` +
        `Must start with a letter or underscore and contain only letters, digits, hyphens or underscores.`
    );
  }
  return value;
}

function assertStopKey(value: string): string {
  if (/^[A-Za-z0-9_-]+$/.test(value)) return value;
  throw new Error(
    `@huekit/tailwind: invalid stop name "${value}". ` +
      `Stop names may contain only letters, digits, hyphens or underscores.`
  );
}
