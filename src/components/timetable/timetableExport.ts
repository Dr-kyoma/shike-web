import type { TimetableCell } from "@/api/types";
import { PERIOD_TIMES, WEEKDAYS } from "@/utils/constants";
import { formatCredits } from "@/utils/course";
import { exportImageDataUrl } from "@/utils/export";

const COURSE_PALETTE_LIGHT = [
  { bg: "#eef2ff", border: "#6366f1", title: "#312e81", meta: "#4338ca" },
  { bg: "#ecfdf5", border: "#10b981", title: "#064e3b", meta: "#047857" },
  { bg: "#f0f9ff", border: "#0284c7", title: "#0c4a6e", meta: "#0369a1" },
  { bg: "#fffbeb", border: "#f59e0b", title: "#78350f", meta: "#b45309" },
  { bg: "#fdf2f8", border: "#db2777", title: "#831843", meta: "#be185d" },
  { bg: "#f5f3ff", border: "#8b5cf6", title: "#4c1d95", meta: "#6d28d9" },
  { bg: "#ecfeff", border: "#06b6d4", title: "#164e63", meta: "#0e7490" },
];

function hashKey(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function getCourseColorIndex(cell: Pick<TimetableCell, "course_code" | "course_name">): number {
  return hashKey(cell.course_code || cell.course_name || "course") % COURSE_PALETTE_LIGHT.length;
}

export function buildWeekTimetableText(
  cells: TimetableCell[],
  titleLabel: string,
): string {
  const sorted = [...cells].sort(
    (a, b) => a.weekday - b.weekday || a.start_period - b.start_period,
  );
  const lines = [
    `【拾课】${titleLabel}（共 ${sorted.length} 个排课节次）：`,
    ...sorted.map((c) => {
      const day = WEEKDAYS.find(([d]) => d === c.weekday)?.[1] || `周${c.weekday}`;
      const pEnd = c.raw_end_period && c.raw_end_period > c.end_period ? c.raw_end_period : c.end_period;
      return `· ${day} 第${c.start_period}-${pEnd}节 | ${c.course_name} (${formatCredits(c.credits)}分) | ${c.teacher || "教师未填"} @ ${c.location || "地点未安排"} [${c.week_label}]`;
    }),
  ];
  return lines.join("\n");
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  if (!text || maxWidth <= 8) return;
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}…`, x, y);
}

export async function exportTimetablePng(options: {
  cells: TimetableCell[];
  title: string;
  subtitle: string;
  filename: string;
}): Promise<boolean> {
  const { cells, title, subtitle, filename } = options;

  const scale = 2;
  const width = 1280;
  const headerH = 74;
  const colHeadH = 38;
  const rowH = 62;
  const timeColW = 96;
  const padX = 24;
  const padY = 20;
  const gridW = width - padX * 2;
  const dayColW = (gridW - timeColW) / 7;
  const height = padY * 2 + headerH + colHeadH + rowH * 12 + 24;

  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;

  ctx.scale(scale, scale);

  // Clean crisp white background for sharing/printing
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Title header
  ctx.fillStyle = "#0f172a";
  ctx.font = '700 20px "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif';
  ctx.fillText(title, padX, padY + 26);

  ctx.fillStyle = "#64748b";
  ctx.font = '400 12px "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif';
  ctx.fillText(subtitle, padX, padY + 48);

  const gridTop = padY + headerH;
  const gridLeft = padX;

  // Header row background
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(gridLeft, gridTop, gridW, colHeadH);

  // Outer border
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.strokeRect(gridLeft, gridTop, gridW, colHeadH + rowH * 12);

  // Corner label
  ctx.fillStyle = "#475569";
  ctx.font = '600 12px "PingFang SC", "Microsoft YaHei UI", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("节次 / 时间", gridLeft + timeColW / 2, gridTop + 24);

  // Weekday headers + vertical grid lines
  for (let d = 0; d < 7; d += 1) {
    const x = gridLeft + timeColW + d * dayColW;
    ctx.beginPath();
    ctx.moveTo(x, gridTop);
    ctx.lineTo(x, gridTop + colHeadH + rowH * 12);
    ctx.strokeStyle = "#e2e8f0";
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = '600 13px "PingFang SC", "Microsoft YaHei UI", sans-serif';
    ctx.fillText(WEEKDAYS[d][1], x + dayColW / 2, gridTop + 24);
  }

  // Period headers + horizontal lines
  for (let i = 0; i < 12; i += 1) {
    const y = gridTop + colHeadH + i * rowH;
    ctx.beginPath();
    ctx.moveTo(gridLeft, y);
    ctx.lineTo(gridLeft + gridW, y);
    ctx.strokeStyle = i === 5 || i === 9 ? "#cbd5e1" : "#e2e8f0";
    ctx.stroke();

    ctx.fillStyle = "#0f172a";
    ctx.font = '600 12px "PingFang SC", "Microsoft YaHei UI", sans-serif';
    ctx.fillText(`第 ${PERIOD_TIMES[i][0]} 节`, gridLeft + timeColW / 2, y + 25);

    ctx.fillStyle = "#64748b";
    ctx.font = '400 10px ui-monospace, Consolas, monospace';
    ctx.fillText(PERIOD_TIMES[i][1], gridLeft + timeColW / 2, y + 43);
  }

  // Group overlapping cells per weekday so colliding items draw side-by-side
  ctx.textAlign = "left";
  const byDay = new Map<number, TimetableCell[]>();
  for (const cell of cells) {
    if (cell.weekday < 1 || cell.weekday > 7) continue;
    const list = byDay.get(cell.weekday) || [];
    list.push(cell);
    byDay.set(cell.weekday, list);
  }

  for (const [weekday, dayCells] of byDay.entries()) {
    const colX = gridLeft + timeColW + (weekday - 1) * dayColW;
    for (const cell of dayCells) {
      const overlapping = dayCells.filter(
        (other) => other.start_period <= cell.end_period && other.end_period >= cell.start_period,
      );
      const slotCount = Math.max(1, overlapping.length);
      const slotIndex = Math.max(0, overlapping.indexOf(cell));

      const span = Math.max(1, Math.min(12, cell.end_period) - Math.max(1, cell.start_period) + 1);
      const boxW = (dayColW - 8) / slotCount;
      const x = colX + 4 + slotIndex * boxW;
      const y = gridTop + colHeadH + (Math.max(1, cell.start_period) - 1) * rowH + 3;
      const h = span * rowH - 6;

      const palette = COURSE_PALETTE_LIGHT[getCourseColorIndex(cell)];
      const isConflict = cell.is_conflict;

      drawRoundedRect(ctx, x, y, boxW - 2, h, 8);
      ctx.fillStyle = isConflict ? "#fff1f2" : cell.is_preview ? "#f8fafc" : palette.bg;
      ctx.fill();
      ctx.strokeStyle = isConflict ? "#e11d48" : palette.border;
      ctx.lineWidth = isConflict ? 1.5 : 1;
      if (cell.is_preview) ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Left accent bar
      ctx.fillStyle = isConflict ? "#e11d48" : palette.border;
      ctx.fillRect(x + 1, y + 6, 3, Math.max(8, h - 12));

      const textX = x + 9;
      const maxTextW = boxW - 15;
      ctx.fillStyle = isConflict ? "#9f1239" : palette.title;
      ctx.font = '600 11.5px "PingFang SC", "Microsoft YaHei UI", sans-serif';
      drawTruncatedText(ctx, cell.course_name || "课程", textX, y + 18, maxTextW);

      ctx.fillStyle = isConflict ? "#be123c" : palette.meta;
      ctx.font = '400 10px "PingFang SC", "Microsoft YaHei UI", sans-serif';
      drawTruncatedText(
        ctx,
        [cell.location, cell.teacher].filter(Boolean).join(" · "),
        textX,
        y + 34,
        maxTextW,
      );

      if (h >= 54) {
        ctx.fillStyle = "#64748b";
        drawTruncatedText(
          ctx,
          `${cell.week_label}${cell.is_preview ? " · 备选预览" : ""}${isConflict ? " · 冲突" : ""}`,
          textX,
          y + 50,
          maxTextW,
        );
      }
    }
  }

  const dataUrl = canvas.toDataURL("image/png");
  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      exportImageDataUrl({
        filename,
        dataUrl,
        blob,
        title,
      });
      resolve(true);
    }, "image/png");
  });
}
