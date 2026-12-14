import * as XLSX from 'xlsx';

export interface ExportProfileContext {
  profileName: string;
  focusArea: string;
  bio: string;
  theme: 'dark' | 'light';
  todayISO: string;
  dailyFreqTarget: number;
  buildHabits: Array<{
    id?: string;
    name: string;
    timeOfDay?: string;
    time?: string;
    duration?: string;
    completedDates?: string[];
    streak?: number;
  }>;
  quitHabits: Array<{
    id?: string;
    name: string;
    startDate: string;
    reason?: string;
    goalDays?: number;
    bestRecordDays?: number;
    affirmedDates?: string[];
    daysElapsed?: number;
  }>;
  vibrationalLog: Array<{
    date: string;
    time?: string;
    situation: string;
    freq: number;
    levelName: string;
    note?: string;
  }>;
}

const TIME_LABELS: Record<string, string> = {
  morning: 'Mañana',
  afternoon: 'Tarde',
  evening: 'Noche',
  anytime: 'Cualquier momento',
};

export function exportExcelWorkbook(ctx: ExportProfileContext): void {
  const wb = XLSX.utils.book_new();

  const totalBuild = ctx.buildHabits.length;
  const doneToday = ctx.buildHabits.filter((h) => (h.completedDates || []).includes(ctx.todayISO)).length;
  const totalQuitDays = ctx.quitHabits.reduce((sum, q) => sum + Number(q.daysElapsed || 0), 0);
  const avgFreq =
    ctx.vibrationalLog.length > 0
      ? Math.round(ctx.vibrationalLog.reduce((sum, l) => sum + Number(l.freq || 0), 0) / ctx.vibrationalLog.length)
      : 0;
  const coherentPct =
    ctx.vibrationalLog.length > 0
      ? Math.round((ctx.vibrationalLog.filter((l) => l.freq >= 200).length / ctx.vibrationalLog.length) * 100)
      : 0;

  const summaryRows = [
    { Campo: 'Aplicación', Valor: 'Quanto — Hábitos, Frecuencia y Calma' },
    { Campo: 'Perfil', Valor: ctx.profileName },
    { Campo: 'Enfoque', Valor: ctx.focusArea || 'Personal' },
    { Campo: 'Intención / Bio', Valor: ctx.bio || '—' },
    { Campo: 'Fecha de exportación', Valor: ctx.todayISO },
    { Campo: 'Hábitos sumando (total)', Valor: totalBuild },
    { Campo: 'Hábitos completados hoy', Valor: `${doneToday} de ${totalBuild}` },
    { Campo: 'Hábitos dejados (activos)', Valor: ctx.quitHabits.length },
    { Campo: 'Días libres acumulados', Valor: totalQuitDays },
    { Campo: 'Frecuencia Hawkins promedio (Hz)', Valor: avgFreq || 'Sin registros' },
    { Campo: 'Objetivo diario de frecuencia (Hz)', Valor: ctx.dailyFreqTarget },
    { Campo: 'Registros en coherencia (>=200 Hz)', Valor: `${coherentPct}%` },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 36 }, { wch: 48 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen');

  const buildRows =
    ctx.buildHabits.length > 0
      ? ctx.buildHabits.map((h) => ({
          Hábito: h.name,
          Franja: TIME_LABELS[h.timeOfDay || 'anytime'] || 'Cualquier momento',
          Hora: h.time || '—',
          Duración: h.duration || '—',
          'Racha actual (días)': h.streak ?? 0,
          'Completado hoy': (h.completedDates || []).includes(ctx.todayISO) ? 'Sí' : 'No',
          'Total días cumplidos': (h.completedDates || []).length,
          'Últimas fechas': (h.completedDates || []).slice(-10).join(', '),
        }))
      : [{ Hábito: 'Sin hábitos sumando registrados', Franja: '', Hora: '', Duración: '', 'Racha actual (días)': 0, 'Completado hoy': '', 'Total días cumplidos': 0, 'Últimas fechas': '' }];
  const wsBuild = XLSX.utils.json_to_sheet(buildRows);
  wsBuild['!cols'] = [{ wch: 32 }, { wch: 18 }, { wch: 10 }, { wch: 14 }, { wch: 18 }, { wch: 16 }, { wch: 20 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, wsBuild, 'Habitos Sumando');

  const quitRows =
    ctx.quitHabits.length > 0
      ? ctx.quitHabits.map((q) => ({
          Propósito: q.name,
          'Fecha inicio': q.startDate,
          'Días libres actuales': q.daysElapsed ?? 0,
          'Récord personal (días)': Math.max(q.bestRecordDays || 0, q.daysElapsed || 0),
          'Meta próxima (días)': q.goalDays ?? 30,
          'Afirmado hoy': (q.affirmedDates || []).includes(ctx.todayISO) ? 'Sí' : 'No',
          Motivo: q.reason || '—',
        }))
      : [{ Propósito: 'Sin hábitos dejados registrados', 'Fecha inicio': '', 'Días libres actuales': 0, 'Récord personal (días)': 0, 'Meta próxima (días)': 0, 'Afirmado hoy': '', Motivo: '' }];
  const wsQuit = XLSX.utils.json_to_sheet(quitRows);
  wsQuit['!cols'] = [{ wch: 32 }, { wch: 14 }, { wch: 20 }, { wch: 22 }, { wch: 20 }, { wch: 14 }, { wch: 46 }];
  XLSX.utils.book_append_sheet(wb, wsQuit, 'Habitos Dejados');

  const vibRows =
    ctx.vibrationalLog.length > 0
      ? ctx.vibrationalLog.map((v) => ({
          Fecha: v.date,
          Hora: v.time || '—',
          'Situación / Pensamiento': v.situation,
          'Frecuencia (Hz)': v.freq,
          'Nivel Hawkins': v.levelName,
          Fase: v.freq >= 200 ? 'Coherencia / Poder' : 'Entropía / Fricción',
          Nota: v.note || '—',
        }))
      : [{ Fecha: '', Hora: '', 'Situación / Pensamiento': 'Sin registros vibratorios todavía', 'Frecuencia (Hz)': '', 'Nivel Hawkins': '', Fase: '', Nota: '' }];
  const wsVib = XLSX.utils.json_to_sheet(vibRows);
  wsVib['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 44 }, { wch: 15 }, { wch: 18 }, { wch: 22 }, { wch: 42 }];
  XLSX.utils.book_append_sheet(wb, wsVib, 'Registro Vibratorio');

  XLSX.writeFile(wb, `quanto-datos-${ctx.todayISO}.xlsx`);
}

function drawRoundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function renderVisualReportToCanvas(canvas: HTMLCanvasElement, ctxData: ExportProfileContext): void {
  const W = 1600;
  const H = 1040;
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  if (!c) return;

  const isDark = ctxData.theme !== 'light';
  const bg = isDark ? '#06070B' : '#F2F2EE';
  const cardBg = isDark ? 'rgba(18, 22, 34, 0.88)' : 'rgba(255, 255, 255, 0.94)';
  const subtleBg = isDark ? 'rgba(30, 35, 52, 0.85)' : '#E9E9E3';
  const txtPrimary = isDark ? '#F4F6FA' : '#18181B';
  const txtSecondary = isDark ? '#9BA3B5' : '#5B5B63';
  const sage = isDark ? '#5CC4AB' : '#277967';
  const indigo = isDark ? '#84AAE2' : '#35588C';
  const violet = isDark ? '#B09FDC' : '#685696';
  const terracotta = isDark ? '#E28D76' : '#B35136';

  // Background & Aurora glows
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  const glow1 = c.createRadialGradient(1320, 140, 20, 1320, 140, 620);
  glow1.addColorStop(0, isDark ? 'rgba(92, 196, 171, 0.16)' : 'rgba(39, 121, 103, 0.12)');
  glow1.addColorStop(1, 'transparent');
  c.fillStyle = glow1;
  c.fillRect(0, 0, W, H);

  const glow2 = c.createRadialGradient(240, 880, 20, 240, 880, 620);
  glow2.addColorStop(0, isDark ? 'rgba(132, 170, 226, 0.16)' : 'rgba(53, 88, 140, 0.11)');
  glow2.addColorStop(1, 'transparent');
  c.fillStyle = glow2;
  c.fillRect(0, 0, W, H);

  // Header
  c.fillStyle = indigo;
  c.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText('QUANTO · REPORTE CUÁNTICO Y DE HÁBITOS', 72, 82);

  c.fillStyle = txtPrimary;
  c.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText(ctxData.profileName || 'Explorador Quanto', 72, 136);

  c.fillStyle = txtSecondary;
  c.font = '500 20px "Plus Jakarta Sans", system-ui, sans-serif';
  const subtitle = `${ctxData.focusArea || 'Claridad y hábitos diarios'}  ·  ${ctxData.todayISO}`;
  c.fillText(subtitle, 72, 172);

  // Metrics Calculation
  const totalBuild = ctxData.buildHabits.length;
  const doneToday = ctxData.buildHabits.filter((h) => (h.completedDates || []).includes(ctxData.todayISO)).length;
  const pctToday = totalBuild > 0 ? Math.round((doneToday / totalBuild) * 100) : 0;
  const totalFreeDays = ctxData.quitHabits.reduce((sum, q) => sum + Number(q.daysElapsed || 0), 0);
  const logs = ctxData.vibrationalLog || [];
  const avgFreq = logs.length > 0 ? Math.round(logs.reduce((s, l) => s + Number(l.freq || 0), 0) / logs.length) : 0;
  const coherentPct = logs.length > 0 ? Math.round((logs.filter((l) => l.freq >= 200).length / logs.length) * 100) : 0;

  // 4 Top KPI Cards
  const kpis = [
    { label: 'COLAPSO DE HOY', val: `${pctToday}%`, sub: `${doneToday} de ${totalBuild} hábitos sumados`, accent: sage },
    { label: 'FRECUENCIA MEDIA', val: avgFreq ? `${avgFreq} Hz` : '— Hz', sub: `Meta: ${ctxData.dailyFreqTarget} Hz`, accent: indigo },
    { label: 'ENERGÍA SOSTENIDA', val: `${totalFreeDays} d`, sub: `${ctxData.quitHabits.length} propósitos dejados`, accent: violet },
    { label: 'FASE COHERENTE', val: `${coherentPct}%`, sub: `${logs.length} registros observados`, accent: coherentPct >= 50 ? sage : terracotta },
  ];

  const cardW = 342;
  const cardGap = 24;
  kpis.forEach((k, idx) => {
    const x = 72 + idx * (cardW + cardGap);
    const y = 216;
    c.save();
    c.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(20,22,28,0.08)';
    c.shadowBlur = 32;
    c.shadowOffsetY = 12;
    c.fillStyle = cardBg;
    drawRoundedRect(c, x, y, cardW, 148, 24);
    c.fill();
    c.restore();

    c.fillStyle = txtSecondary;
    c.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText(k.label, x + 28, y + 40);

    c.fillStyle = k.accent;
    c.font = '700 42px "JetBrains Mono", monospace';
    c.fillText(k.val, x + 28, y + 96);

    c.fillStyle = txtSecondary;
    c.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText(k.sub, x + 28, y + 126);
  });

  // Main Left Panel: Hawkins Vibrational Wave
  const chartX = 72;
  const chartY = 394;
  const chartW = 876;
  const chartH = 540;

  c.save();
  c.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(20,22,28,0.08)';
  c.shadowBlur = 36;
  c.shadowOffsetY = 14;
  c.fillStyle = cardBg;
  drawRoundedRect(c, chartX, chartY, chartW, chartH, 28);
  c.fill();
  c.restore();

  c.fillStyle = txtPrimary;
  c.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText('Onda de Frecuencia Vibratoria (Hawkins)', chartX + 34, chartY + 48);

  c.fillStyle = txtSecondary;
  c.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText('Evolución de tus últimos momentos observados frente al umbral de coherencia (200 Hz)', chartX + 34, chartY + 76);

  const plotX = chartX + 68;
  const plotY = chartY + 122;
  const plotW = chartW - 110;
  const plotH = chartH - 188;

  // Threshold 200 Hz line
  const maxHz = 700;
  const y200 = plotY + plotH - (200 / maxHz) * plotH;
  c.save();
  c.setLineDash([7, 7]);
  c.strokeStyle = isDark ? 'rgba(155, 163, 181, 0.35)' : 'rgba(91, 91, 99, 0.30)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(plotX, y200);
  c.lineTo(plotX + plotW, y200);
  c.stroke();
  c.restore();

  c.fillStyle = txtSecondary;
  c.font = '600 13px "JetBrains Mono", monospace';
  c.fillText('200 Hz · Coraje', plotX, y200 - 10);

  const recentLogs = logs.slice(-10);
  if (recentLogs.length >= 2) {
    const pts = recentLogs.map((l, i) => {
      const px = plotX + (i / (recentLogs.length - 1)) * plotW;
      const clamped = Math.max(20, Math.min(maxHz, Number(l.freq || 200)));
      const py = plotY + plotH - (clamped / maxHz) * plotH;
      return { x: px, y: py, item: l };
    });

    // Area gradient under curve
    const areaGrad = c.createLinearGradient(0, plotY, 0, plotY + plotH);
    areaGrad.addColorStop(0, isDark ? 'rgba(92, 196, 171, 0.28)' : 'rgba(39, 121, 103, 0.20)');
    areaGrad.addColorStop(1, 'rgba(92, 196, 171, 0)');
    c.beginPath();
    c.moveTo(pts[0].x, plotY + plotH);
    pts.forEach((p, idx) => {
      if (idx === 0) c.lineTo(p.x, p.y);
      else {
        const prev = pts[idx - 1];
        const mx = (prev.x + p.x) / 2;
        c.bezierCurveTo(mx, prev.y, mx, p.y, p.x, p.y);
      }
    });
    c.lineTo(pts[pts.length - 1].x, plotY + plotH);
    c.closePath();
    c.fillStyle = areaGrad;
    c.fill();

    // Smooth curve stroke
    const lineGrad = c.createLinearGradient(plotX, 0, plotX + plotW, 0);
    lineGrad.addColorStop(0, indigo);
    lineGrad.addColorStop(1, sage);
    c.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) c.moveTo(p.x, p.y);
      else {
        const prev = pts[idx - 1];
        const mx = (prev.x + p.x) / 2;
        c.bezierCurveTo(mx, prev.y, mx, p.y, p.x, p.y);
      }
    });
    c.strokeStyle = lineGrad;
    c.lineWidth = 4;
    c.stroke();

    // Nodes & Labels
    pts.forEach((p) => {
      const nodeColor = p.item.freq >= 500 ? sage : p.item.freq >= 200 ? indigo : terracotta;
      c.fillStyle = nodeColor;
      c.beginPath();
      c.arc(p.x, p.y, 7.5, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = cardBg;
      c.beginPath();
      c.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = txtPrimary;
      c.font = '700 13px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      c.fillText(`${p.item.freq}`, p.x, p.y - 16);

      c.fillStyle = txtSecondary;
      c.font = '500 12px "Plus Jakarta Sans", system-ui, sans-serif';
      c.fillText(p.item.levelName.slice(0, 12), p.x, plotY + plotH + 26);
    });
    c.textAlign = 'left';
  } else {
    c.fillStyle = txtSecondary;
    c.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText('Añade al menos 2 registros vibratorios para visualizar tu curva de fase.', plotX + 40, plotY + plotH / 2);
  }

  // Right Panel: Top Habits & Quit Milestones
  const rightX = 976;
  const rightY = 394;
  const rightW = 552;
  const rightH = 540;

  c.save();
  c.shadowColor = isDark ? 'rgba(0,0,0,0.45)' : 'rgba(20,22,28,0.08)';
  c.shadowBlur = 36;
  c.shadowOffsetY = 14;
  c.fillStyle = cardBg;
  drawRoundedRect(c, rightX, rightY, rightW, rightH, 28);
  c.fill();
  c.restore();

  c.fillStyle = txtPrimary;
  c.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText('Pulso de Hábitos Activos', rightX + 32, rightY + 48);

  const topBuild = ctxData.buildHabits.slice(0, 4);
  let cursorY = rightY + 92;

  if (topBuild.length === 0) {
    c.fillStyle = txtSecondary;
    c.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText('Aún no hay hábitos sumando registrados.', rightX + 32, cursorY + 12);
    cursorY += 60;
  } else {
    topBuild.forEach((h) => {
      const doneCount = Math.min(21, (h.completedDates || []).length);
      const pct = Math.min(1, doneCount / 21);
      c.fillStyle = txtPrimary;
      c.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
      c.fillText(h.name.slice(0, 30), rightX + 32, cursorY);

      c.fillStyle = sage;
      c.font = '700 14px "JetBrains Mono", monospace';
      c.textAlign = 'right';
      c.fillText(`${h.streak ?? 0} d racha`, rightX + rightW - 32, cursorY);
      c.textAlign = 'left';

      c.fillStyle = subtleBg;
      drawRoundedRect(c, rightX + 32, cursorY + 12, rightW - 64, 10, 5);
      c.fill();

      c.fillStyle = sage;
      drawRoundedRect(c, rightX + 32, cursorY + 12, Math.max(12, (rightW - 64) * pct), 10, 5);
      c.fill();

      cursorY += 56;
    });
  }

  cursorY += 18;
  c.fillStyle = txtPrimary;
  c.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText('Propósitos Soltados', rightX + 32, cursorY);
  cursorY += 32;

  const topQuit = ctxData.quitHabits.slice(0, 3);
  if (topQuit.length === 0) {
    c.fillStyle = txtSecondary;
    c.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
    c.fillText('Sin hábitos dejados registrados.', rightX + 32, cursorY + 10);
  } else {
    topQuit.forEach((q) => {
      c.fillStyle = subtleBg;
      drawRoundedRect(c, rightX + 32, cursorY, rightW - 64, 52, 14);
      c.fill();

      c.fillStyle = txtPrimary;
      c.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
      c.fillText(q.name.slice(0, 28), rightX + 48, cursorY + 31);

      c.fillStyle = violet;
      c.font = '700 16px "JetBrains Mono", monospace';
      c.textAlign = 'right';
      c.fillText(`${q.daysElapsed ?? 0} días`, rightX + rightW - 48, cursorY + 32);
      c.textAlign = 'left';

      cursorY += 64;
    });
  }

  // Footer
  c.fillStyle = txtSecondary;
  c.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
  c.fillText('Quanto · La realidad toma forma donde pones tu atención', 72, H - 42);
  c.textAlign = 'right';
  c.fillText(`Generado el ${ctxData.todayISO}`, W - 72, H - 42);
  c.textAlign = 'left';
}

export function downloadVisualChartPng(ctxData: ExportProfileContext): void {
  const offscreen = document.createElement('canvas');
  renderVisualReportToCanvas(offscreen, ctxData);
  const url = offscreen.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  a.download = `quanto-grafico-${ctxData.todayISO}.png`;
  a.click();
}
