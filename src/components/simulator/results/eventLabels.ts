export interface ChartEvent {
  age: number;
  label: string;
  color: string;
}

export interface PlacedEvent extends ChartEvent {
  /** 0 is the row next to the plot, higher rows are further up */
  row: number;
}

export const EVENT_LABEL_FONT_SIZE = 10;
const GAP = 4;

/** Rough text width: full-width characters are as wide as the font size, digits and Latin letters about 60% */
function textWidth(text: string): number {
  return [...text].reduce((sum, c) => sum + (c.charCodeAt(0) > 0xff ? 1 : 0.6), 0) * EVENT_LABEL_FONT_SIZE;
}

/**
 * Puts the event labels above the chart in as few rows as possible, so that no two labels in a row overlap.
 * Each label is centered on its age.
 */
export function placeEventLabels(events: ChartEvent[], pxPerYear: number): PlacedEvent[] {
  /** Right edge (px) of the last label in each row */
  const rowEnds: number[] = [];
  return [...events].sort((a, b) => a.age - b.age).map((event) => {
    const center = event.age * pxPerYear;
    const half = textWidth(event.label) / 2;
    const free = rowEnds.findIndex((end) => end + GAP <= center - half);
    const row = free === -1 ? rowEnds.length : free;
    rowEnds[row] = center + half;
    return { ...event, row };
  });
}
