export type DiffKind = 'same' | 'add' | 'del';

export interface DiffLine {
  kind: DiffKind;
  text: string;
  oldNumber: number | null;
  newNumber: number | null;
}

const MAX_DIFF_LINES = 400;

/**
 * Small line diff for proposal review. It is intentionally bounded: very large
 * files fall back to a plain side-by-side view to keep the browser responsive.
 */
export function lineDiff(before: string, after: string): DiffLine[] {
  const oldLines = before.split('\n');
  const newLines = after.split('\n');

  if (oldLines.length > MAX_DIFF_LINES || newLines.length > MAX_DIFF_LINES) {
    return [
      ...oldLines.map((text, index) => ({
        kind: 'del' as const,
        text,
        oldNumber: index + 1,
        newNumber: null
      })),
      ...newLines.map((text, index) => ({
        kind: 'add' as const,
        text,
        oldNumber: null,
        newNumber: index + 1
      }))
    ];
  }

  const rows = oldLines.length + 1;
  const cols = newLines.length + 1;
  const table: number[][] = Array.from({ length: rows }, () =>
    new Array<number>(cols).fill(0)
  );

  for (let i = oldLines.length - 1; i >= 0; i -= 1) {
    for (let j = newLines.length - 1; j >= 0; j -= 1) {
      table[i]![j] =
        oldLines[i] === newLines[j]
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < oldLines.length && j < newLines.length) {
    if (oldLines[i] === newLines[j]) {
      result.push({
        kind: 'same',
        text: oldLines[i]!,
        oldNumber: i + 1,
        newNumber: j + 1
      });
      i += 1;
      j += 1;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) {
      result.push({
        kind: 'del',
        text: oldLines[i]!,
        oldNumber: i + 1,
        newNumber: null
      });
      i += 1;
    } else {
      result.push({
        kind: 'add',
        text: newLines[j]!,
        oldNumber: null,
        newNumber: j + 1
      });
      j += 1;
    }
  }

  while (i < oldLines.length) {
    result.push({
      kind: 'del',
      text: oldLines[i]!,
      oldNumber: i + 1,
      newNumber: null
    });
    i += 1;
  }

  while (j < newLines.length) {
    result.push({
      kind: 'add',
      text: newLines[j]!,
      oldNumber: null,
      newNumber: j + 1
    });
    j += 1;
  }

  return result;
}

export function diffStats(lines: DiffLine[]): { added: number; removed: number } {
  return lines.reduce(
    (stats, line) => {
      if (line.kind === 'add') stats.added += 1;
      if (line.kind === 'del') stats.removed += 1;
      return stats;
    },
    { added: 0, removed: 0 }
  );
}
