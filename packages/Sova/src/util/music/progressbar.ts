export default function progressbar(total: number, current: number, size: number, line: string, slider: string) {
  if (!Number.isInteger(size) || size < 1) return '';
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(current)) return line.repeat(size);
  const ratio = Math.max(0, Math.min(1, current / total));
  const position = Math.round((size - 1) * ratio);
  return line.repeat(position) + slider + line.repeat(size - position - 1);
}
