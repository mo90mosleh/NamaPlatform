export const chartPalettes = {
  ocean: { name: 'آبی اقیانوسی', line: '#2669a7', bar: '#1a8391', goal: '#b65c39' },
  forest: { name: 'سبز جنگلی', line: '#267452', bar: '#63994c', goal: '#b65c39' },
  sunset: { name: 'غروب گرم', line: '#af492e', bar: '#b87b29', goal: '#86538e' },
  graphite: { name: 'زرد کهربایی', line: '#253c68', bar: '#a45b0a', goal: '#08765d' },
} as const;
export type ChartPalette = keyof typeof chartPalettes;

// Older saved previews can still contain the retired palette ID.
export function normalizedChartPalette(value?: string): ChartPalette {
  return value && Object.hasOwn(chartPalettes, value) ? value as ChartPalette : 'ocean';
}
