import { dateInputValue, exerciseKey, MEASURES, UNITS, WARMUPS, validWeightDate } from './model.js?v=10';

const ink = '19261f', muted = '51625c', line = 'cedbd4', pale = 'f3f7f5';
const green = '126952', purple = '663ab1', lime = 'd6fa76', white = 'ffffff';
const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const num = value => format.format(value);
const day = date => date.split('-').reverse().join('/');
const dayNumber = date => Date.parse(date) / 86400000;
const n = value => String(Math.round(value * 100) / 100);
const rgb = color => color.match(/../g).map(part => n(parseInt(part, 16) / 255)).join(' ');

// A4 with two standard PDF fonts. Use ASCII streams and hex strings so typed
// names can never become PDF operators, and offsets are measured in bytes.
function pdfText(value) {
  const text = String(value).normalize('NFC').replace(/[‐‑–—−]/g, '-').replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/[^\x20-\x7e\xa0-\xff]/gu, '?');
  return Array.from(text, c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
}

// Widths from Helvetica's standard font metrics in thousandths of an em.
const widths = [
  [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
   556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,
   667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
   278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500],
  [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
   556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,
   722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,
   333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500]
];
function width(text, size, bold) {
  let total = 0;
  for (const c of text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')) {
    total += widths[+bold][c.charCodeAt(0) - 32] || (c === '·' ? 278 : 1000);
  }
  return total * size / 1000;
}

function sheet() {
  const ops = [];
  function label(x, y, value, size = 10, color = ink, bold = false, limit = 522, align = 'left') {
    let text = String(value).slice(0, 256);
    if (width(text, size, bold) > limit) {
      while (text.length && width(text + '...', size, bold) > limit) text = text.slice(0, -1);
      text = text.trimEnd() + '...';
    }
    const offset = align === 'left' ? 0 : width(text, size, bold) / (align === 'right' ? 1 : 2);
    ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${rgb(color)} rg ${n(x - offset)} ${n(842 - y)} Td <${pdfText(text)}> Tj ET`);
  }
  function box(x, y, w, h, color, r = 0) {
    const a = 842 - y, b = a - h, end = x + w;
    ops.push(rgb(color) + ' rg');
    if (!r) return ops.push(`${n(x)} ${n(b)} ${n(w)} ${n(h)} re f`);
    const s = r * .448;
    const path = (op, ...args) => ops.push(args.map(n).join(' ') + ' ' + op);
    path('m', x + r, a);
    path('l', end - r, a);
    path('c', end - s, a, end, a - s, end, a - r);
    path('l', end, b + r);
    path('c', end, b + s, end - s, b, end - r, b);
    path('l', x + r, b);
    path('c', x + s, b, x, b + s, x, b + r);
    path('l', x, a - r);
    path('c', x, a - s, x + s, a, x + r, a);
    ops.push('f');
  }
  function stroke(points, color, thickness = 1) {
    ops.push(`${rgb(color)} RG ${thickness} w 1 J 1 j`);
    points.forEach(([x,y], i) => ops.push(`${n(x)} ${n(842 - y)} ${i ? 'l' : 'm'}`));
    ops.push('S');
  }
  return { label, box, stroke, stream: () => ops.join('\n') + '\n' };
}

function toPdf(pages) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => (5 + 2 * i) + ' 0 R').join(' ')}] >>`,
    ...['Helvetica', 'Helvetica-Bold'].map(name => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`)
  ];
  pages.forEach((page, i) => {
    page.box(36, 796, 523, 1, line);
    page.label(36, 816, 'BohMalhar   /   Evolução pessoal', 9, muted, true);
    page.label(559, 816, 'Página ' + (i + 1) + ' de ' + pages.length, 9, muted, true, 180, 'right');
    const content = page.stream();
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >>'
      + ` /Contents ${objects.length + 2} 0 R >>`, `<< /Length ${content.length} >>\nstream\n${content}endstream`);
  });
  let file = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  objects.forEach((object, i) => {
    offsets.push(String(file.length).padStart(10, '0') + ' 00000 n \n');
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = file.length;
  file += `xref\n0 ${offsets.length}\n${offsets.join('')}trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([file], { type: 'application/pdf' });
}

function heading(person, from, to, section, title) {
  const p = sheet();
  p.box(36, 29, 22, 22, lime, 6);
  p.stroke([[41,40],[53,40]], ink, 1.8);
  [43,51].forEach(x => p.stroke([[x,35],[x,45]], ink, 1.8));
  p.label(65, 46, 'BohMalhar.', 16, ink, true);
  p.label(559, 44, person.name, 13, ink, true, 345, 'right');
  p.box(36, 66, 4, 41, section === 1 ? green : purple, 2);
  p.label(51, 75, section === 1 ? '01   /   SAÚDE' : '02   /   TREINO', 10, section === 1 ? green : purple, true);
  p.label(50, 103, title, 23, ink, true, 321);
  p.label(559, 100, day(from) + '  a  ' + day(to), 11, muted, true, 181, 'right');
  return p;
}

function stats(p, pairs) {
  const gap = 7, w = (523 + gap) / pairs.length - gap;
  pairs.forEach(([name, value], i) => {
    const x = 36 + (w + gap) * i;
    p.box(x, 125, w, 55, ink, 8);
    p.label(x + 11, 143, name, 9.5, 'd5e1db', false, w - 19);
    p.label(x + 11, 168, value, 16, white, true, w - 19);
  });
}

// Every point is an observation. Missing measurements are never zeros.
// Time advances by calendar days, independent of the local timezone.
function trend(p, x, y, w, h, rows, unit, color) {
  if (!rows.length) {
    p.label(x, y + h / 2, 'Sem registros no período', 11, muted);
    return;
  }
  const first = rows[0], last = rows.at(-1);
  p.label(x, y + 14, num(last.value) + ' ' + unit, 15, color, true, w / 2);
  if (rows.length === 1) {
    p.label(x, y + 36, day(last.date), 10, muted);
    p.label(x, y + h - 3, 'Um registro neste período', 10, muted);
    return;
  }
  const change = Math.round((last.value - first.value) * 100) / 100;
  const delta = change === 0 ? 'Sem variação' : (change > 0 ? '+' : '') + num(change) + ' ' + unit;
  p.label(x + w, y + 13, delta, 10.5, muted, true, w / 2, 'right');
  const values = rows.map(r => r.value);
  const low = Math.min(...values), high = Math.max(...values);
  const left = x + 42, right = x + w - 4, top = y + 30, bottom = y + h - 20;
  const ypos = value => high === low ? (top + bottom) / 2 : bottom - (value - low) / (high - low) * (bottom - top);
  for (const tick of new Set([low, high])) {
    const pos = ypos(tick);
    p.label(left - 7, pos + 3, num(tick), 9, muted, false, 38, 'right');
    p.stroke([[left, pos],[right, pos]], line, .75);
  }
  const start = dayNumber(first.date);
  const span = dayNumber(last.date) - start;
  const points = rows.map(row => [left + (dayNumber(row.date) - start) / span * (right - left), ypos(row.value)]);
  p.stroke(points, color, 1.8);
  const markers = points.length <= 20 ? points : [points[0], points.at(-1)];
  markers.forEach(([cx, cy]) => p.box(cx - 2.6, cy - 2.6, 5.2, 5.2, color, 2.6));
  p.label(left, y + h - 3, day(first.date), 9, muted);
  p.label(right, y + h - 3, day(last.date), 9, muted, false, 80, 'right');
}

function healthPages(person, from, to, records) {
  const p = heading(person, from, to, 1, 'Peso e medidas');
  const pages = [p];
  const weights = records.filter(row => row.kg != null);
  const last = weights.at(-1);
  stats(p, [
    ['Último peso no período', last ? num(last.kg) + ' kg' : '-'],
    ['Meta atual', person.weightGoal ? num(person.weightGoal) + ' kg' : '-'],
    ['Altura atual', person.heightCm ? num(person.heightCm) + ' cm' : '-']
  ]);
  p.label(36, 204, 'Último valor e variação desde o primeiro registro de cada medida no período.', 10, muted);
  const metrics = { kg: 'Peso corporal', ...MEASURES };
  Object.entries(metrics).forEach(([key, name], i) => {
    const x = i === 0 || i % 2 ? 36 : 303;
    const w = i ? 256 : 523;
    const y = i === 0 ? 216 : 353 + Math.floor((i - 1) / 2) * 137;
    const points = records.filter(r => r[key] != null).map(row => ({date: row.date, value: row[key]}));
    p.box(x, y, w, 127, pale, 9);
    p.label(x + 13, y + 20, name, 12, ink, true);
    trend(p, x + 13, y + 29, w - 26, 91, points, i ? 'cm' : 'kg', green);
  });
  if (!records.length) {
    p.label(36, 663, 'Para acompanhar a evolução, registre seu peso ou suas medidas na aba Meta.', 11, muted);
    return pages;
  }
  const rows = [...records].reverse();
  for (let offset = 0; offset < rows.length;) {
    const current = offset ? heading(person, from, to, 1, 'Histórico de medidas') : p;
    if (offset) pages.push(current);
    const y = offset ? 129 : 643;
    const shown = rows.slice(offset, offset + (offset ? 26 : 7));
    current.label(36, y, 'Registros por data', 13, ink, true);
    current.label(559, y, 'Peso em kg   /   Circunferências em cm', 9.5, muted, false, 306, 'right');
    table(current, y + 10, ['Data','Peso', ...Object.values(MEASURES)], [45,196,286,376,460,549],
      shown.map(row => [day(row.date), ...Object.keys(metrics).map(key => row[key] == null ? '-' : num(row[key]))]),
      green, offset ? 23 : Math.min(23, Math.floor(132 / (shown.length + 1))));
    offset += shown.length;
  }
  return pages;
}

function table(p, y, names, anchors, rows, color, height = 23) {
  const draw = (row, at, header) => row.forEach((value, i) => {
    p.label(anchors[i], at + height / 2 + 3.5, value, 10, header ? white : ink, header || !i, i ? anchors[i] - anchors[i-1] - 6 : 94, i ? 'right' : 'left');
  });
  p.box(36, y, 523, height, color, 4);
  draw(names, y, true);
  rows.forEach((row, i) => {
    const at = y + (i + 1) * height;
    if (!(i % 2)) p.box(36, at, 523, height, pale);
    draw(row, at, false);
  });
}

function trainingData(sessions) {
  const exercises = new Map();
  const warmups = new Map(), abdominals = new Map();
  let sets = 0, reps = 0, bike = 0, treadmill = 0;
  for (const session of sessions) {
    const date = dateInputValue(session.finished);
    const warm = session.warmup;
    if (warm?.minutes != null) {
      warmups.set(date, (warmups.get(date) || 0) + warm.minutes);
      if (warm.type === 'bike') bike += warm.minutes;
      if (warm.type === 'treadmill') treadmill += warm.minutes;
    }
    if (session.abs?.done != null) abdominals.set(date, (abdominals.get(date) || 0) + session.abs.done);
    for (const item of session.items) {
      if (!item.logs.length) continue;
      const key = exerciseKey(item);
      if (!exercises.has(key)) exercises.set(key, {item, days: new Map(), count: 0, reps: 0});
      const exercise = exercises.get(key);
      for (const log of item.logs) {
        sets++;
        reps += log.reps;
        exercise.count++;
        exercise.reps += log.reps;
        const value = item.unit === 'body' ? log.reps : log.weight;
        const best = exercise.days.get(date);
        if (!best || value > best.value || (value === best.value && log.reps > best.reps)) {
          exercise.days.set(date, {date, value, reps: log.reps});
        }
      }
    }
  }
  const points = map => Array.from(map, ([date, value]) => ({date, value}));
  return {sets, reps, bike, treadmill, warmups: points(warmups), abdominals: points(abdominals),
    exercises: [...exercises.values()].sort((a,b) => b.days.size - a.days.size || a.item.name.localeCompare(b.item.name, 'pt-BR'))};
}

function frequency(p, sessions, from, to) {
  const start = dayNumber(from);
  const days = dayNumber(to) - start + 1;
  const span = days <= 14 ? 1 : 7 * Math.ceil(days / 98);
  const bins = Array(Math.ceil(days / span)).fill(0);
  for (const session of sessions) bins[Math.floor((dayNumber(dateInputValue(session.finished)) - start) / span)]++;
  const max = Math.max(...bins, 1);
  const w = 493 / bins.length;
  p.box(36, 198, 523, 129, pale, 9);
  p.label(50, 219, span === 1 ? 'Treinos por dia' : 'Treinos a cada ' + span + ' dias', 13, ink, true);
  if (days % span) p.label(545, 218, 'Último intervalo parcial', 9, muted, false, 155, 'right');
  p.stroke([[51,292],[544,292]], line);
  bins.forEach((count, i) => {
    const x = 51 + w * (i + .5);
    const h = 51 * count / max;
    const bar = Math.min(39, w * .6);
    if (count) p.box(x - bar / 2, 292 - h, bar, h, purple, Math.min(4, h / 2));
    p.label(x, 286 - h, num(count), 10, count ? ink : muted, true, w, 'center');
    const date = new Date((start + i * span) * 86400000).toISOString().slice(0,10);
    p.label(x, 310, days > 365 ? day(date).slice(3) : day(date).slice(0,5), 9, muted, false, w, 'center');
  });
}

function trainingPages(person, from, to, sessions) {
  const p = heading(person, from, to, 2, 'Resumo dos treinos');
  const pages = [p];
  const data = trainingData(sessions);
  const duration = entry => Math.max(1, Math.round((entry.finished - entry.started) / 60000));
  stats(p, [
    ['Treinos', num(sessions.length)], ['Séries', num(data.sets)], ['Repetições', num(data.reps)],
    ['Tempo registrado', num(sessions.reduce((sum, entry) => sum + duration(entry), 0)) + ' min']
  ]);
  if (!sessions.length) {
    p.label(36, 224, 'Nenhum treino finalizado neste período.', 14, ink, true);
    p.label(36, 246, 'As cargas aparecem aqui depois de salvar o treino no histórico.', 11, muted);
    return pages;
  }
  frequency(p, sessions, from, to);
  const totalAbs = data.abdominals.reduce((sum, day) => sum + day.value, 0);
  const cards = [
    ['Aquecimento', data.warmups, 'min', `Bicicleta ${num(data.bike)} min  ·  Esteira ${num(data.treadmill)} min`],
    ['Abdominais', data.abdominals, 'rep.', num(totalAbs) + ' repetições no período']
  ];
  cards.forEach(([title, points, unit, caption], i) => {
    const x = 36 + i * 267;
    p.box(x, 341, 256, 164, pale, 9);
    p.label(x + 13, 363, title, 13, ink, true);
    trend(p, x + 13, 374, 230, 99, points, unit, purple);
    if (points.length) p.label(x + 13, 492, caption, 10, muted, false, 230);
  });
  p.label(36, 523, 'Gráficos diários com o último valor e a variação desde o primeiro dia registrado.', 9.5, muted);
  const rows = [...sessions].reverse();
  for (let offset = 0; offset < rows.length;) {
    const current = offset ? heading(person, from, to, 2, 'Diário de treinos') : p;
    if (offset) pages.push(current);
    const y = offset ? 130 : 553;
    const shown = rows.slice(offset, offset + (offset ? 25 : 7));
    current.label(36, y, 'Treinos por data', 13, ink, true);
    current.label(559, y, 'Tempo e abdominais em formato realizado / meta', 9.5, muted, false, 300, 'right');
    const values = shown.map(entry => {
      const warm = entry.warmup;
      return [day(dateInputValue(entry.finished)), entry.key, duration(entry) + ' / ' + (entry.durationMinutes ?? '-'),
        warm ? WARMUPS[warm.type] + (warm.type !== 'none' && warm.minutes != null ? ' ' + num(warm.minutes) + ' min' : '') : '-',
        entry.items.reduce((sum, item) => sum + item.logs.length, 0),
        (entry.abs?.done ?? '-') + ' / ' + (entry.abs?.target ?? '-')];
    });
    table(current, y + 11, ['Data', 'Ficha', 'Tempo (min)', 'Aquecimento', 'Séries', 'Abdominais'],
      [45, 156, 248, 388, 454, 549], values, purple);
    current.label(36, y + 11 + 23 * (shown.length + 1) + 18, 'O traço indica um dado não registrado. As repetições dos abdominais são contabilizadas à parte.', 9.5, muted);
    offset += shown.length;
  }
  for (let offset = 0; offset < data.exercises.length; offset += 6) {
    const current = heading(person, from, to, 2, 'Cargas por exercício');
    pages.push(current);
    current.label(36, 131, 'Maior carga de cada dia. Nos exercícios com peso corporal, usamos a maior série em repetições.', 10, muted);
    current.label(36, 147, 'O destaque mostra o último dia e a diferença em relação ao primeiro, para o mesmo aparelho e unidade.', 10, muted);
    data.exercises.slice(offset, offset + 6).forEach(({item, days, count, reps}, i) => {
      const x = 36 + i % 2 * 267, y = 164 + Math.floor(i / 2) * 209;
      const body = item.unit === 'body';
      const points = [...days.values()];
      current.box(x, y, 256, 197, pale, 9);
      current.label(x + 13, y + 22, item.name, 13.5, ink, true, 230);
      current.label(x + 13, y + 39, [UNITS[item.unit], item.equipment].filter(Boolean).join(' · '), 10, muted, false, 230);
      trend(current, x + 13, y + 52, 230, 95, points, body ? 'rep.' : 'kg', purple);
      current.stroke([[x + 13, y + 154],[x + 243, y + 154]], line, .8);
      const last = points.at(-1);
      current.label(x + 13, y + 171, body ? 'Melhor série no período · ' + num(Math.max(...points.map(row => row.value))) + ' rep.'
        : `Último dia · ${num(last.value)} kg × ${num(last.reps)} rep.`, 10, ink, true, 230);
      current.label(x + 13, y + 186, `${days.size} ${days.size === 1 ? 'dia' : 'dias'} · ${num(count)} ${count === 1 ? 'série' : 'séries'} · ${num(reps)} rep. no período`, 9.5, muted, false, 230);
    });
  }
  return pages;
}

export function createReport(person, from, to) {
  if (!validWeightDate(from) || !validWeightDate(to) || to < from) throw new RangeError('Invalid date range');
  const within = date => from <= date && date <= to;
  const days = new Map();
  for (const row of [...(person.weights || []), ...(person.measurements || [])]) {
    if (within(row.date)) days.set(row.date, {...days.get(row.date), ...row});
  }
  const records = [...days.values()].sort((a,b) => a.date.localeCompare(b.date));
  const sessions = person.history.filter(item => within(dateInputValue(item.finished))).sort((a,b) => a.finished - b.finished);
  return toPdf([...healthPages(person, from, to, records), ...trainingPages(person, from, to, sessions)]);
}
