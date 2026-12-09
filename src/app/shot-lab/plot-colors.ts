// The charts use the tour's surface, foreground and divider colors. Distinct
// blue and orange paths also have different dashes in the elevation view.
export function plotColors(canvas: HTMLCanvasElement) {
  const style = getComputedStyle(canvas);
  const token = (name: string) => style.getPropertyValue('--'+name).trim();
  const dark = style.colorScheme === 'dark';
  return {
    surface: token('well'), ink: token('text'), label: token('muted'), grid: token('divider'),
    tile: token('card'), tileAlt: token('raised'), ball: token('volt'),
    speed: dark ? '#77cbe4' : '#17677d', angle: dark ? '#f6b575' : '#86531e',
    hive: dark ? '#765636' : '#f3dab0', edge: dark ? '#f6c78f' : '#805828',
    band: dark ? '#3f4a2d' : '#d9e7b3', lane: dark ? '#c8dd82' : '#677f3b',
  };
}
export type PlotColors = ReturnType<typeof plotColors>;
