import * as model from './model.js';
import { ACCOUNT_STORAGE, LEGACY_ACCOUNT_STORAGE, checkPassword, createAccount, emptyAccess,
  readAccess, validLogin } from './auth.js?v=3';

const STORAGE = 'bohmalhar.v1';
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#toast');
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const formatDay = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const formatShort = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const iconPaths = {
  dumbbell: 'M6 5v14m12-14v14M3 8v8m18-8v8M6 12h12', list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  chart: 'M3 3v17h18M7 15l4-4 4 2 5-6', chevron: 'm9 18 6-6-6-6', down: 'm6 9 6 6 6-6',
  play: 'm8 5 12 7-12 7z', layers: 'm12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', duo: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2',
  calendar: 'M7 3v4m10-4v4M4 9h16M4 5h16v15H4z', check: 'm5 12 4 4L19 6', x: 'm6 6 12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', edit: 'm14 6 4 4M4 20l4-.8L20 7l-4-4L4 15z',
  undo: 'M4 11h11a5 5 0 0 1 0 10M4 11l5-5m-5 5 5 5', info: 'M12 11v5m0-8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6', back: 'm14 6-6 6 6 6', up: 'm6 15 6-6 6 6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'
};
const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + iconPaths[name] + '"/></svg>';
const esc = (value = '') => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const action = (label, name, { style = 'secondary', iconName, data = '', type = 'button' } = {}) =>
  '<button type="' + type + '" class="btn ' + style + '" data-action="' + name + '" ' + data + '>'
  + (iconName ? icon(iconName) : '') + esc(label) + '</button>';
const glyph = (name, label, actionName, data = '') =>
  '<button type="button" class="icon-button" aria-label="' + esc(label) + '" title="' + esc(label)
  + '" data-action="' + actionName + '" ' + data + '>' + icon(name) + '</button>';

let state;
let hasLocalData = false;
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE));
  if (saved && !model.validBackup(saved)) throw new Error('Invalid storage');
  state = saved || model.initialState();
  hasLocalData = Boolean(saved);
} catch {
  state = model.initialState();
  notice.textContent = 'Os dados anteriores não puderam ser carregados.';
}

let tab = 'train';
let planIndex = null;
let previewIndex = null;
let historyKey = '';
let viewedProfile = null;
let calendarDate = new Date();
let toastTimeout;
let audio;
let installPrompt;
let draft;
let registration;
let announced = new Map();
let access = readAccess();
const portraits = new Map([
  ['guilherme', './avatar-guilherme.png'],
  ['suelen', './avatar-suelen.png']
]);
const portraitByLogin = new Map([
  ['f2047cce8b94296694f72b170efe4eee1b8e7304b64ffc94519cb92a6ad2c5d5', 'guilherme'],
  ['7ad1c75970b7ce3c44a2d3e6e7dce4e7202411de0ef6fa03e3ac283c630dd950', 'suelen']
]);
let accountPortraits = await loadAccountPortraits(access);

const profile = () => state.profiles[state.active];
const canUseProfile = index => access ? access.remembered.includes(index) : hasLocalData;
const sharedProfile = () => access?.remembered.includes(state.active) && access.shared[1 - state.active]
  ? 1 - state.active : null;
const selectedPlan = () => profile().plans[previewIndex ?? profile().next];
const initials = name => name.trim().split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toUpperCase();

async function loadAccountPortraits(data) {
  if (!data || !globalThis.crypto?.subtle) return [];
  return Promise.all(data.accounts.map(async account => {
    if (!account) return '';
    try {
      const input = new TextEncoder().encode('bohmalhar:avatar:' + account.login);
      const digest = await crypto.subtle.digest('SHA-256', input);
      const identifier = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      return portraits.get(portraitByLogin.get(identifier)) || '';
    } catch { return ''; }
  }));
}

function defaultPortrait(person, index) {
  const firstName = person.name.trim().split(/\s+/, 1)[0].toLocaleLowerCase('pt-BR');
  return accountPortraits[index] || portraits.get(firstName) || '';
}

function avatar(person, index) {
  const photo = person.photo || defaultPortrait(person, index);
  const content = photo ? '<img alt="" src="' + esc(photo) + '">' : esc(initials(person.name));
  return '<span class="avatar avatar-' + index + '" aria-hidden="true">' + content + '</span>';
}

function toast(message) {
  const target = dialog.open ? dialog.querySelector('.dialog-message') || notice : notice;
  notice.textContent = '';
  target.textContent = message;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { target.textContent = ''; }, 3900);
}

function save(change) {
  try {
    const raw = localStorage.getItem(STORAGE);
    const currentState = raw ? JSON.parse(raw) : state;
    if (!model.validBackup(currentState)) throw new Error('Invalid storage');
    const next = structuredClone(currentState);
    change(next, next.profiles[next.active]);
    if (!model.validBackup(next)) throw new Error('Invalid change');
    localStorage.setItem(STORAGE, JSON.stringify(next));
    state = next;
    hasLocalData = true;
    return true;
  } catch {
    toast('Não foi possível salvar. Verifique o espaço ou as permissões do navegador.');
    return false;
  }
}

function switchTab(next) {
  tab = next;
  viewedProfile = null;
  historyKey = '';
  if (next === 'plans') planIndex = null;
  render();
  window.scrollTo(0, 0);
}

function setProfile(index) {
  if (![0, 1].includes(index)) return;
  if (!canUseProfile(index)) {
    accessForm(index);
    return;
  }
  if (!save(data => { data.active = index; })) return;
  planIndex = previewIndex = null;
  historyKey = '';
  viewedProfile = null;
  draft = null;
  render();
}

function openDialog(title, body) {
  dialog.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + esc(title) + '</h2>'
    + glyph('x', 'Fechar', 'close') + '</div><p class="dialog-message" role="status"></p>' + body;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

function workoutEstimate(plan) {
  const sessions = profile().history.filter(entry => entry.key === plan.key).slice(0, 5);
  if (sessions.length) {
    const average = sessions.reduce((sum, entry) => sum + entry.finished - entry.started, 0) / sessions.length;
    return Math.max(1, Math.round(average / 60000));
  }
  const seconds = plan.items.reduce((sum, item) => sum + item.sets * (35 + item.rest) + 90, 0);
  return Math.max(5, Math.round(seconds / 300) * 5);
}

function row(item, index, details, data) {
  const thumbnail = equipmentImage(item);
  return '<button class="exercise-row" type="button" data-action="' + details + '" ' + data + '>'
    + (thumbnail ? '<span class="row-gear">' + thumbnail + '</span>' : '<span class="item-number">' + String(index + 1).padStart(2, '0') + '</span>')
    + '<span class="row-name"><strong>'
    + esc(item.name) + '</strong><small>' + esc(item.equipment || model.UNITS[item.unit]) + '</small></span>'
    + '<span class="row-meta">' + item.sets + ' × ' + esc(item.target) + '</span>' + icon('chevron') + '</button>';
}

function weekCard() {
  const days = model.weekDays();
  const sessions = profile().history;
  const dates = new Set(days.map(date => model.dayKey(date)));
  const total = sessions.filter(entry => dates.has(model.dayKey(entry.finished))).length;
  const today = model.dayKey(Date.now());
  return '<section class="side-card week-card"><div class="side-title"><span class="tile-icon neutral">'
    + icon('calendar') + '</span><h2>Nesta semana</h2></div><p>' + total + (total === 1 ? ' treino registrado' : ' treinos registrados')
    + '</p><div class="week" aria-label="Treinos nos dias da semana">' + days.map((day, i) => {
      const key = model.dayKey(day);
      const done = sessions.some(entry => model.dayKey(entry.finished) === key);
      return '<div><span>' + ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'][i] + '</span><span class="day'
        + (done ? ' done' : '') + (key === today ? ' today' : '') + '" aria-label="'
        + formatShort.format(day) + (done ? ', treino registrado' : ', sem treino') + '">'
        + (done ? icon('check') : day.getDate()) + '</span></div>';
    }).join('') + '</div></section>';
}

function home() {
  const plan = selectedPlan();
  const date = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  return `<div class="intro"><div><p class="eyebrow date">${esc(date)}</p><h1>Bora treinar<span>.</span></h1></div></div>
    <section class="hero">
      <div class="hero-content"><div class="hero-label">PRÓXIMO TREINO</div>
        <h2><span>Treino ${esc(plan.key)}</span><br>${esc(plan.name)}</h2>
        <div class="hero-meta"><span>${icon('layers')} ${plan.items.length} exercícios</span><span>${icon('clock')} ~${workoutEstimate(plan)} min</span></div>
        <div class="button-row">
          ${plan.items.length ? action('Começar treino', 'start', { style: 'primary', iconName: 'play' }) : action('Adicionar exercícios', 'open-plan', { style: 'primary', data: 'data-index="' + (previewIndex ?? profile().next) + '"' })}
          ${action('Trocar ficha', 'choose-plan', { style: 'on-dark', iconName: 'down' })}
        </div>
      </div>
    </section>
    <div class="home-grid">
      <section class="home-list">
        <div class="section-head"><h2>Exercícios da ficha</h2>
          <button type="button" class="text-btn" data-action="open-plan" data-index="${previewIndex ?? profile().next}">Ver ficha ${icon('chevron')}</button>
        </div>
        <div class="exercise-list">${plan.items.map((item, index) => row(item, index, 'preview-item', 'data-index="' + index + '"')).join('') || '<p class="blank">Adicione exercícios à ficha para começar.</p>'}</div>
      </section>
      <aside class="home-aside">
        <section class="side-card duo-card"><span class="tile-icon dark">${icon('duo')}</span>
          <h2>Treino em dupla</h2><p>Revezem no mesmo aparelho, cada um com sua ficha e seu descanso.</p>
          ${action(state.duo ? 'Ver a dupla' : 'Treinar em dupla', 'duo', { style: 'dark' })}
        </section>
        ${weekCard()}
      </aside>
    </div>`;
}

function settingText(item) {
  const url = safeURL(item.demo);
  return equipmentFigure(item)
    + '<dl class="details"><div><dt>Equipamento</dt><dd>' + esc(item.equipment || 'A definir')
    + '</dd></div><div><dt>Carga</dt><dd>' + esc(model.UNITS[item.unit])
    + '</dd></div><div><dt>Descanso</dt><dd>' + item.rest
    + ' s</dd></div><div><dt>Ajustes pessoais</dt><dd>' + esc(item.setup || 'Sem ajustes cadastrados')
    + '</dd></div>' + (item.notes ? '<div><dt>Orientações</dt><dd>' + esc(item.notes) + '</dd></div>' : '')
    + (item.alternative ? '<div><dt>Alternativa</dt><dd>' + esc(item.alternative) + '</dd></div>' : '') + '</dl>'
    + (url ? '<a class="btn secondary" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Abrir demonstração</a>' : '');
}

function equipmentImage(item, descriptive = false) {
  const gear = model.referenceGear(item);
  const source = item.photo || (gear && './gear-' + gear + '.jpg');
  if (!source) return '';
  const label = item.photo ? 'Foto cadastrada para ' + item.name : model.GEAR[gear];
  return '<img loading="lazy" src="' + esc(source) + '" alt="' + (descriptive ? esc(label) : '') + '">';
}

function equipmentFigure(item) {
  const picture = equipmentImage(item, true);
  if (!picture) return '';
  return '<figure class="gear-figure">' + picture + '<figcaption>'
    + (item.photo ? 'Foto deste perfil' : 'Imagem de referência · o equipamento da academia pode variar')
    + '</figcaption></figure>';
}

function safeURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

function sessionView(session) {
  const item = model.current(session);
  const info = model.counts(session);
  const index = item?.logs.length;
  const prior = item && model.previous(profile(), item, index);
  const recent = item?.logs.at(-1);
  if (item && draft?.id !== item.runId) {
    draft = { id: item.runId, weight: recent?.weight ?? prior?.weight ?? (item.unit === 'body' ? 0 : ''),
      reps: recent?.reps ?? prior?.reps ?? (Number(item.target.match(/\d+/)?.[0]) || '') };
  }
  return `<div class="section-head session-head"><div><p class="eyebrow">Treino ${esc(session.key)} · ${esc(profile().name)}</p><h1>${esc(session.name)}</h1></div>
    ${action('Ver lista', 'queue', { iconName: 'list' })}</div>
    ${state.duo ? duoStrip() : ''}
    <div class="session-progress"><div><strong>${info.logged} de ${info.total} séries</strong><span>${info.skipped ? info.skipped + ' puladas' : 'Progresso'}</span></div>
    <progress max="${info.total}" value="${info.logged + info.skipped}"></progress></div>
    <div class="session-grid"><section class="panel session-card">
      ${item ? `<div class="session-exercise"><button class="exercise-thumb" type="button" data-action="current-details" aria-label="Detalhes do exercício">${equipmentImage(item) || icon('dumbbell')}</button>
      <div><p class="eyebrow">Série ${index + 1} de ${item.sets}</p><h2>${esc(item.name)}</h2><p>Meta de ${esc(item.target)} repetições · ${esc(item.equipment || model.UNITS[item.unit])}</p></div>
      ${glyph('info', 'Detalhes do exercício', 'current-details')}</div>
      ${item.setup ? '<p class="setup-line">' + icon('settings') + ' ' + esc(item.setup) + '</p>' : ''}
      <div class="prior"><span>Último treino · série ${index + 1}</span><strong>${prior ? number.format(prior.weight) + ' kg × ' + prior.reps : 'Sem registro'}</strong></div>
      ${item.logs.length ? '<div class="recorded" aria-label="Séries registradas">' + item.logs.map((entry, i) => '<span>' + icon('check') + ' Série ' + (i + 1) + ' · ' + number.format(entry.weight) + ' kg × ' + entry.reps + '</span>').join('') + '</div>' : ''}
      <form id="log-form" class="log-form">
        <div class="log-fields">${numField('weight', 'Carga', model.UNITS[item.unit], draft.weight, 2, 9999)}
        ${numField('reps', 'Repetições', 'repetições', draft.reps, 0, 999)}</div>
        ${action('Concluir série', 'log', { style: 'primary full', iconName: 'check', type: 'submit' })}
      </form>
      <div class="button-row session-options">
        ${action('Fazer depois', 'later')} ${item.alternative && !index ? action('Trocar hoje', 'swap') : ''} ${action('Pular hoje', 'skip')}
      </div>` : `<div class="blank finish-state"><span class="tile-icon dark">${icon('check')}</span><h2>Ficha percorrida</h2><p>${info.logged} séries registradas${info.skipped ? ' e ' + info.skipped + ' puladas' : ''}.</p></div>`}
      <div class="session-bottom">
        ${session.undo ? action('Desfazer', 'undo', { style: 'ghost', iconName: 'undo' }) : ''}
        ${action(info.logged ? 'Finalizar treino' : 'Cancelar sessão', 'finish', { style: item ? 'ghost' : 'dark' })}
      </div></section>
      <aside><section class="panel rest-card">
        <span class="tile-icon neutral">${icon('clock')}</span><h2>Descanso</h2>
        <div class="timer" data-timer="${state.active}" aria-live="off">${clockText(session.until)}</div>
        <p class="rest-caption" id="rest-caption">${restCaption(session)}</p>
        <div id="timer-actions" class="button-row" ${session.until > Date.now() ? '' : 'hidden'}>
          ${action('+15 s', 'extend')} ${action('Encerrar', 'stop-rest')}
        </div>
      </section></aside>
    </div>`;
}

function numField(id, label, suffix, value, decimals, max) {
  return '<div class="number-field"><label for="' + id + '">' + label + '</label><div class="stepper">'
    + glyph('minus', 'Diminuir ' + label.toLowerCase(), 'step', 'data-field="' + id + '" data-direction="-1"')
    + '<input id="' + id + '" name="' + id + '" inputmode="' + (decimals ? 'decimal' : 'numeric') + '" value="'
    + esc(value === '' ? '' : String(value).replace('.', ',')) + '" required maxlength="8" data-max="' + max + '">'
    + glyph('plus', 'Aumentar ' + label.toLowerCase(), 'step', 'data-field="' + id + '" data-direction="1"')
    + '</div><small>' + esc(suffix) + '</small></div>';
}

function clockText(end) {
  const seconds = Math.max(0, Math.ceil((end - Date.now()) / 1000));
  const parts = [Math.floor(seconds / 60), seconds % 60];
  return parts.map(value => String(value).padStart(2, '0')).join(':');
}

function restCaption(session) {
  return session.until > Date.now() ? 'Próxima série de ' + model.current(session)?.name
    : session.until ? 'Descanso terminado' : 'Inicia ao concluir uma série';
}

function duoStrip() {
  return '<div class="duo-strip" aria-label="Perfis da dupla">' + state.profiles.map((person, i) => {
    const session = canUseProfile(i) ? person.session : null;
    const next = model.current(session);
    const info = !canUseProfile(i) ? 'Entrar pela primeira vez'
      : session ? (next ? next.name + ' · Série ' + (next.logs.length + 1) : 'Pronto para finalizar') : 'Sem sessão em andamento';
    return '<button type="button" class="duo-person' + (state.active === i ? ' selected' : '')
      + '" data-action="profile-switch" data-index="' + i + '" aria-pressed="' + (state.active === i) + '">'
      + avatar(person, i) + '<span><strong>' + esc(person.name) + '</strong><small>' + esc(info)
      + '</small></span>' + (session?.until ? '<span class="mini-timer" data-timer="' + i + '">' + clockText(session.until) + '</span>' : '') + '</button>';
  }).join('') + '</div>';
}

function plansView() {
  const heading = '<div class="section-head intro"><div><h1>Fichas<span>.</span></h1><p>Treinos de ' + esc(profile().name) + '.</p></div></div>';
  if (planIndex === null) {
    return heading + '<div class="plan-grid">' + profile().plans.map((plan, i) =>
      '<article class="panel plan-card"><span class="plan-letter">' + esc(plan.key) + '</span><h2>' + esc(plan.name)
      + '</h2><p>' + plan.items.length + ' exercícios</p>'
      + action('Abrir ficha', 'open-plan', { style: 'secondary', data: 'data-index="' + i + '"' }) + '</article>').join('')
      + '</div><div class="plan-copy">' + action('Copiar fichas para o outro perfil', 'copy-plans', { iconName: 'duo' }) + '</div>';
  }
  const plan = profile().plans[planIndex];
  return heading + `<div class="button-row plan-top">${action('Todas as fichas', 'plans-back', { style: 'ghost', iconName: 'back' })}</div>
    <section class="panel plan-detail"><div class="section-head"><div class="side-title"><span class="plan-letter">${esc(plan.key)}</span><h2>${esc(plan.name)}</h2></div>
    ${action('Editar nome', 'rename-plan', { iconName: 'edit' })}</div>
    <div class="editable-list">${plan.items.map((item, index) => '<div class="edit-row">' + row(item, index, 'edit-item', 'data-index="' + index + '"')
      + '<div class="reorder">' + (index ? glyph('up', 'Subir ' + item.name, 'reorder', 'data-index="' + index + '" data-direction="-1"') : '')
      + (index + 1 < plan.items.length ? glyph('down', 'Descer ' + item.name, 'reorder', 'data-index="' + index + '" data-direction="1"') : '') + '</div></div>').join('') || '<p class="blank">Esta ficha ainda está vazia.</p>'}</div>
    <div class="button-row">${action('Adicionar exercício', 'add-item', { style: 'primary', iconName: 'plus' })}
    ${plan.items.length ? action('Usar esta ficha', 'use-plan') : ''}</div></section>`;
}

function monthView(history) {
  const first = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1);
  const blank = (first.getDay() + 6) % 7;
  const end = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const days = new Set(history.map(entry => model.dayKey(entry.finished)));
  const title = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(first);
  return '<section class="panel calendar"><div class="section-head"><h2>' + title + '</h2><div class="button-row">'
    + glyph('back', 'Mês anterior', 'calendar', 'data-direction="-1"') + glyph('chevron', 'Próximo mês', 'calendar', 'data-direction="1"')
    + '</div></div><div class="month-grid">' + ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(day => '<span class="weekday">' + day + '</span>').join('')
    + '<span></span>'.repeat(blank) + Array.from({ length: end }, (_, i) => {
      const key = model.dayKey(new Date(first.getFullYear(), first.getMonth(), i + 1));
      const trained = days.has(key);
      return '<span class="day' + (trained ? ' done' : '') + (key === model.dayKey(Date.now()) ? ' today' : '')
        + '" aria-label="' + (i + 1) + (trained ? ', treino registrado' : '') + '">' + (i + 1) + '</span>';
    }).join('') + '</div></section>';
}

function chartSample(entries, limit = 8) {
  if (entries.length <= limit) return entries;
  return Array.from({ length: limit }, (_, index) =>
    entries[Math.round(index * (entries.length - 1) / (limit - 1))]);
}

function weightPanel(person, readOnly) {
  const entries = person.weights || [];
  const goal = person.weightGoal;
  const latest = entries.at(-1);
  const difference = latest && latest.kg - entries[0].kg;
  const domain = entries.map(entry => entry.kg);
  if (goal) domain.push(goal);
  const min = domain.reduce((low, kg) => Math.min(low, kg), latest?.kg || 0) - 2;
  const max = domain.reduce((high, kg) => Math.max(high, kg), latest?.kg || 0) + 2;
  const relative = kg => (kg - min) * 100 / (max - min);
  const series = chartSample(entries);
  return `<section class="panel trend weights-card">
    <div class="section-head"><h2>Peso corporal</h2>${readOnly ? '' : `<div class="button-row">
      ${action('Registrar peso', 'add-weight', { style: 'primary', iconName: 'plus' })}
      ${action(goal ? 'Editar meta' : 'Definir meta', 'weight-goal')}</div>`}</div>
    <div class="metrics">
      <div><span>Último peso</span><strong>${latest ? number.format(latest.kg) + ' kg' : '—'}</strong></div>
      <div><span>Desde o primeiro registro</span><strong>${entries.length > 1 ? (difference > 0 ? '+' : '') + number.format(difference) + ' kg' : '—'}</strong></div>
      <div><span>Meta</span><strong>${goal ? number.format(goal) + ' kg' : '—'}</strong></div>
    </div>
    ${latest ? `<div class="bar-chart weight-chart" aria-label="Evolução do peso corporal">
      ${series.map(entry => '<div class="bar-col"><strong>' + number.format(entry.kg) + '</strong>'
        + '<span class="bar-space" aria-hidden="true"><span style="--bar:' + relative(entry.kg) + '%"></span>'
        + (goal ? '<i style="--goal-position:' + relative(goal) + '%"></i>' : '') + '</span><small>'
        + formatShort.format(new Date(entry.date + 'T12:00:00')) + '</small></div>').join('')}
      </div>
      <p class="muted chart-caption">Peso em kg${goal ? ' · linha pontilhada indica a meta' : ''}${entries.length > series.length ? ' · amostra de ' + series.length + ' registros' : ''}.</p>
      <details class="measurements"><summary>Todos os registros de peso (${entries.length})</summary>${entries.slice().reverse().map(entry =>
        '<div class="measure-row"><span>' + formatDay.format(new Date(entry.date + 'T12:00:00')) + '</span><strong>'
        + number.format(entry.kg) + ' kg</strong>'
        + (readOnly ? '' : glyph('edit', 'Editar registro', 'edit-weight', 'data-date="' + esc(entry.date) + '"'))
        + '</div>').join('')}</details>` : '<p class="muted chart-caption">O gráfico aparece após o primeiro registro.</p>'}
  </section>`;
}

function activityPanel(entries) {
  if (!entries.length) return '';
  const now = new Date();
  const months = Array.from({ length: 6 }, (_, index) =>
    new Date(now.getFullYear(), now.getMonth() + index - 5, 1));
  const monthKey = date => date.getFullYear() * 12 + date.getMonth();
  const byMonth = new Map();
  let logs = 0;
  for (const entry of entries) {
    const key = monthKey(new Date(entry.finished));
    byMonth.set(key, (byMonth.get(key) || 0) + 1);
    logs += model.counts(entry).logged;
  }
  const values = months.map(date => byMonth.get(monthKey(date)) || 0);
  const max = Math.max(1, ...values);
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
  return `<section class="panel trend"><h2>Frequência de treino</h2>
    <div class="metrics"><div><span>Treinos acumulados</span><strong>${entries.length}</strong></div>
    <div><span>Séries registradas</span><strong>${logs}</strong></div></div>
    <div class="bar-chart activity-chart" aria-label="Treinos por mês nos últimos seis meses">${months.map((date, index) =>
      '<div class="bar-col"><strong>' + values[index] + '</strong><span class="bar-space" aria-hidden="true"><span style="--bar:'
      + values[index] * 100 / max + '%"></span></span><small>' + label.format(date) + '</small></div>').join('')}</div>
    <p class="muted chart-caption">Treinos por mês · últimos seis meses</p></section>`;
}

function historyProfile() {
  const index = sharedProfile();
  return index !== null && viewedProfile === index ? state.profiles[index] : profile();
}

function historyView() {
  const person = historyProfile();
  const readOnly = person !== profile();
  const entries = person.history;
  const options = new Map();
  for (const session of entries) for (const item of session.items) {
    if (item.logs.length && !options.has(model.exerciseKey(item))) options.set(model.exerciseKey(item), item);
  }
  const selected = options.get(historyKey) || options.values().next().value;
  const trend = selected ? model.results(person, selected).reverse() : [];
  const chartTrend = chartSample(trend);
  const max = Math.max(1, ...trend.flatMap(entry => entry.sets.map(set => set.weight)));
  const other = sharedProfile();
  return `<div class="section-head history-head intro"><div><h1>Evolução<span>.</span></h1><p>Histórico de ${esc(person.name)}${readOnly ? ' · somente leitura' : ''}</p></div>
    <div class="button-row">${readOnly ? action('Minha evolução', 'own-evolution', { iconName: 'back' })
      : (other === null ? '' : action('Consultar ' + state.profiles[other].name, 'shared-evolution', { iconName: 'duo' }))
        + (access ? action('Compartilhamento', 'sharing', { iconName: 'settings' }) : '')}</div></div>
    ${weightPanel(person, readOnly)}
    ${activityPanel(entries)}
    <div class="chart-spacer"></div>
    <div class="history-grid"><section class="panel records"><h2>Sessões registradas</h2>
      ${entries.length ? entries.map((entry, i) => '<button type="button" class="exercise-row" data-action="history-detail" data-index="' + i + '"><span class="item-number">' + esc(entry.key) + '</span><span class="row-name"><strong>' + esc(entry.name) + '</strong><small>' + formatDay.format(entry.finished) + '</small></span><span class="row-meta">' + Math.max(1, Math.round((entry.finished - entry.started) / 60000)) + ' min</span>' + icon('chevron') + '</button>').join('')
      : '<div class="blank">As sessões aparecem aqui após o primeiro treino concluído.</div>'}
    </section><aside>${monthView(entries)}</aside></div>
    ${selected ? `<section class="panel trend"><div class="section-head"><h2>Carga por exercício</h2>
        <label><span class="visually-hidden">Exercício</span><select id="history-exercise">${[...options].map(([key, item]) => '<option value="' + esc(key) + '"' + (item === selected ? ' selected' : '') + '>' + esc(item.name + (item.equipment ? ' · ' + item.equipment : '') + ' · ' + model.UNITS[item.unit]) + '</option>').join('')}</select></label></div>
        <p class="muted">Maior carga por sessão · ${esc(model.UNITS[selected.unit])}${trend.length > chartTrend.length ? ' · amostra de ' + chartTrend.length + ' sessões' : ''}</p>
        <div class="bar-chart">${chartTrend.map(entry => {
          const load = Math.max(...entry.sets.map(set => set.weight));
          return '<div class="bar-col"><strong>' + number.format(load) + '</strong><span class="bar-space" aria-hidden="true"><span style="--bar:' + Math.max(2, load / max * 100) + '%"></span></span><small>' + formatShort.format(entry.time) + '</small></div>';
        }).join('')}</div>
        <details class="last-results"><summary>Todas as sessões deste exercício (${trend.length})</summary>${trend.slice().reverse().map(entry => '<div><strong>' + formatDay.format(entry.time) + '</strong><span>' + entry.sets.map(set => number.format(set.weight) + ' kg × ' + set.reps).join(' · ') + '</span></div>').join('')}</details>
      </section>` : ''}`;
}

function render() {
  document.documentElement.dataset.profile = state.active;
  document.querySelector('#navigation').innerHTML = [
    ['train', 'Treinar', 'dumbbell'], ['plans', 'Fichas', 'list'], ['history', 'Evolução', 'chart']
  ].map(([id, label, symbol]) => '<button type="button" data-action="navigate" data-tab="' + id + '"'
    + (tab === id ? ' aria-current="page"' : '') + '>' + icon(symbol) + '<span>' + label + '</span></button>').join('');
  document.querySelector('#profile-control').innerHTML = '<button type="button" class="profile-btn" data-action="profiles" aria-haspopup="dialog">'
    + avatar(profile(), state.active) + '<span>' + esc(profile().name) + '</span>' + icon('down') + '</button>';
  const unlocked = canUseProfile(state.active);
  document.querySelector('#navigation').hidden = !unlocked;
  document.querySelector('.footer button').hidden = !unlocked;
  if (!unlocked) {
    main.innerHTML = '<section class="panel lock-screen"><h1>Entrar na BohMalhar</h1>'
      + accessFields(access?.accounts[state.active] ? null : state.active) + '</section>';
    return;
  }
  main.innerHTML = tab === 'plans' ? plansView() : tab === 'history' ? historyView() :
    profile().session ? sessionView(profile().session) : (state.duo ? duoStrip() : '') + home();
  connectionStatus();
  refreshTimers();
}

function profilesDialog() {
  const other = sharedProfile();
  openDialog('Perfis', '<div class="profile-list">' + state.profiles.map((person, i) =>
    '<div class="profile-line">' + avatar(person, i) + '<button type="button" class="text-btn person-name" data-action="profile-switch" data-index="' + i + '">'
    + esc(person.name) + (!canUseProfile(i) ? (access?.accounts[i] ? ' · Entrar' : ' · Primeiro acesso')
      : state.active === i ? ' ' + icon('check') : '') + '</button>'
    + (canUseProfile(i) ? glyph('edit', 'Editar ' + person.name, 'edit-profile', 'data-index="' + i + '"') : '') + '</div>').join('')
    + '</div><div class="button-row">' + (canUseProfile(state.active) ? action('Dados e preferências', 'settings', { iconName: 'settings' }) : '')
    + (!access && hasLocalData ? action('Configurar meu login', 'configure-access', { style: 'primary' }) : '')
    + (other === null ? '' : action('Consultar ' + state.profiles[other].name, 'shared-evolution', { iconName: 'duo' }))
    + (access?.remembered.includes(state.active) ? action('Sair da minha conta', 'logout') : '') + '</div>');
}

function accessFields(index, loginHint = '') {
  const account = index === null ? null : access?.accounts[index];
  const creating = index !== null && !account;
  const person = state.profiles[index];
  const name = person && !/^Perfil [12]$/.test(person.name) ? person.name : '';
  const canAddProfile = index === null && access?.accounts.some(account => !account);
  return '<form class="edit-form" method="post" data-form="access" data-create="' + creating + '" data-account="' + (index ?? '') + '">'
    + (creating ? '<p class="muted">No primeiro acesso, escolha o login e a senha deste perfil.</p>'
      + input('Nome do perfil (opcional)', 'name', name, 'autocomplete="nickname" maxlength="32"') : '')
    + input('Login', 'login', account?.login || loginHint, 'autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="32" required' + (account ? ' readonly' : ''))
    + input('Senha', 'password', '', 'type="password" maxlength="256" required '
      + (creating ? 'autocomplete="new-password" minlength="6"' : 'autocomplete="current-password"'))
    + '<p class="muted">O acesso fica lembrado neste aparelho.</p>'
    + action(creating ? 'Configurar e entrar' : 'Entrar', 'submit', { type: 'submit', style: 'primary' })
    + (canAddProfile ? action('Configurar outro perfil', 'add-profile') : '') + '</form>';
}

function accessForm(index, loginHint = '') {
  openDialog(access?.accounts[index] ? 'Entrar no perfil' : 'Primeiro acesso', accessFields(index, loginHint));
}

function sharingDialog() {
  if (!access?.accounts[state.active]) return;
  const shared = access.shared[state.active];
  openDialog('Compartilhar minha evolução', '<p>Permita que o outro perfil consulte seu peso, meta, sessões e gráficos neste aparelho.</p>'
    + '<p class="muted">' + (shared ? 'Compartilhamento ativado.' : 'Compartilhamento desativado.') + '</p>'
    + action(shared ? 'Desativar compartilhamento' : 'Permitir consulta', 'sharing-toggle', { style: 'primary' }));
}

async function signIn(form, data) {
  const current = readAccess() || emptyAccess();
  const setupForm = form.dataset.create === 'true';
  const login = String(data.get('login') || '').trim().toLowerCase();
  const password = String(data.get('password') || '');
  const name = String(data.get('name') || '').trim();
  const slot = form.dataset.account === '' ? null : Number(form.dataset.account);
  const existing = current.accounts.findIndex(account => account?.login === login);
  const creating = existing < 0 && setupForm;
  const index = creating ? slot : existing;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const previous = localStorage.getItem(ACCOUNT_STORAGE);
    if (!validLogin(login)) {
      toast('Use um login de 3 a 32 caracteres com letras, números, ponto, hífen ou sublinhado.');
      return;
    }
    if (existing < 0 && !setupForm) {
      const available = current.accounts.indexOf(null);
      if (available >= 0) accessForm(available, login);
      toast('Este login ainda não foi cadastrado neste aparelho.');
      return;
    }
    if (creating) {
      if (![0, 1].includes(index) || current.accounts[index]) {
        toast('Este perfil já foi configurado. Abra o menu de perfis para entrar.');
        return;
      }
      if (password.length < 6 || password.length > 256 || name.length > 32) {
        toast('Use uma senha de pelo menos 6 caracteres.');
        return;
      }
      current.accounts[index] = await createAccount(login, password);
    } else if (!await checkPassword(current.accounts[index], password)) {
      toast('A senha não confere para este login neste aparelho.');
      return;
    }
    if (!form.isConnected || (dialog.contains(form) && !dialog.open)) return;
    if (previous !== localStorage.getItem(ACCOUNT_STORAGE)) {
      toast('Os acessos foram atualizados em outra aba. Tente novamente.');
      return;
    }
    if (!current.remembered.includes(index)) current.remembered.push(index);
    localStorage.setItem(ACCOUNT_STORAGE, JSON.stringify(current));
    if (!save(next => {
      if (creating) {
        const priorName = next.profiles[index].name;
        next.profiles[index].name = name || (/^Perfil [12]$/.test(priorName) ? login : priorName);
      }
      next.active = index;
    })) {
      if (previous) localStorage.setItem(ACCOUNT_STORAGE, previous);
      else localStorage.removeItem(ACCOUNT_STORAGE);
      return;
    }
    access = readAccess();
    accountPortraits = await loadAccountPortraits(access);
    closeDialog();
    previewIndex = planIndex = null;
    historyKey = '';
    viewedProfile = null;
    draft = null;
    render();
    toast('Perfil aberto neste aparelho.');
  } catch { toast('Não foi possível entrar neste navegador.'); }
  finally { submit.disabled = false; }
}

function duoDialog() {
  openDialog('Treino em dupla', '<p>Escolha quem registra agora. As duas sessões e os descansos continuam separados.</p>'
    + duoStrip() + '<div class="button-row">' + (state.duo
      ? action('Desativar modo dupla', 'duo-off')
      : action('Ativar modo dupla', 'duo-on', { style: 'primary' })) + '</div>');
}

const input = (label, name, value, extra = '') => '<label>' + label + '<input name="' + name
  + '" value="' + esc(value) + '" ' + extra + '></label>';
const select = (label, name, options, selected) => '<label>' + label + '<select name="' + name + '">'
  + Object.entries(options).map(([value, text]) => '<option value="' + esc(value) + '"'
    + (value === selected ? ' selected' : '') + '>' + esc(text) + '</option>').join('') + '</select></label>';
const area = (label, name, value) => '<label>' + label + '<textarea name="' + name + '" rows="2" maxlength="1000">'
  + esc(value) + '</textarea></label>';
const photoInput = (label, photo, removeLabel = 'Remover foto atual') =>
  '<label>' + label + '<input type="file" name="photo" accept="image/*"></label>'
  + (photo ? '<label class="check"><input type="checkbox" name="removePhoto"> ' + removeLabel + '</label>' : '');
const gearOptions = { auto: 'Sugerir pelo exercício', none: 'Sem imagem de referência', ...model.GEAR };

function exerciseForm(index) {
  const item = profile().plans[planIndex].items[index] || model.newExercise();
  openDialog(index < 0 ? 'Adicionar exercício' : 'Editar exercício', `<form data-form="exercise" data-index="${index}" class="edit-form">
    ${input('Nome', 'name', item.name, 'required maxlength="80"')}
    ${input('Equipamento ou máquina', 'equipment', item.equipment, 'maxlength="80"')}
    ${select('Unidade de carga', 'unit', model.UNITS, item.unit)}
    <div class="fields-grid">
      ${input('Séries', 'sets', item.sets, 'type="number" min="1" max="30" required')}
      ${input('Meta de repetições', 'target', item.target, 'required maxlength="24"')}
      ${input('Descanso em segundos', 'rest', item.rest, 'type="number" min="0" max="3600" required')}
      ${input('Incremento de carga em kg', 'step', item.step, 'type="number" min="0.01" max="100" step="0.01" required')}
    </div>
    ${area('Meus ajustes no aparelho', 'setup', item.setup)} ${area('Orientações', 'notes', item.notes)}
    ${input('Alternativa para usar durante o treino', 'alternative', item.alternative, 'maxlength="80"')}
    ${input('Link de demonstração', 'demo', item.demo, 'type="url" maxlength="500"')}
    ${select('Imagem de referência', 'gear', gearOptions, item.gear || 'auto')}
    ${equipmentFigure(item)}
    ${photoInput(item.photo ? 'Substituir pela sua foto' : 'Enviar sua própria foto', item.photo)}
    <div class="button-row">${action('Salvar exercício', 'submit', { style: 'primary', type: 'submit' })}
      ${index >= 0 ? action('Excluir exercício', 'remove-item', { style: 'danger', data: 'data-index="' + index + '"' }) : ''}</div>
  </form>`);
}

function profileForm(index) {
  const person = state.profiles[index];
  openDialog('Editar perfil', '<form class="edit-form" data-form="profile" data-index="' + index + '">'
    + '<div class="profile-photo-preview">' + avatar(person, index) + '</div>'
    + input('Nome', 'name', person.name, 'required maxlength="32"')
    + photoInput('Foto do perfil', person.photo, defaultPortrait(person, index) ? 'Voltar à figurinha padrão' : undefined)
    + action('Salvar perfil', 'submit', { style: 'primary', type: 'submit' }) + '</form>');
}

function weightForm(date = '') {
  const entry = (profile().weights || []).find(weight => weight.date === date);
  const today = model.dateInputValue();
  openDialog(entry ? 'Editar registro de peso' : 'Registrar peso corporal',
    '<form class="edit-form" data-form="weight" data-date="' + esc(entry?.date || '') + '">'
    + input('Data', 'date', entry?.date || today, 'type="date" required min="1900-01-01" max="' + today + '"')
    + input('Peso em kg', 'kg', entry ? String(entry.kg).replace('.', ',') : '',
      'inputmode="decimal" required maxlength="7" placeholder="Ex.: 72,5"')
    + '<div class="button-row">' + action('Salvar peso', 'submit', { style: 'primary', type: 'submit' })
    + (entry ? action('Excluir registro', 'weight-delete', { style: 'danger', data: 'data-date="' + esc(entry.date) + '"' }) : '')
    + '</div></form>');
}

function weightGoalForm() {
  const goal = profile().weightGoal;
  openDialog('Meta de peso corporal', '<form class="edit-form" data-form="goal">'
    + input('Peso desejado em kg', 'kg', goal ? String(goal).replace('.', ',') : '',
      'inputmode="decimal" required maxlength="7" placeholder="Ex.: 70,5"')
    + '<div class="button-row">' + action('Salvar meta', 'submit', { style: 'primary', type: 'submit' })
    + (goal ? action('Remover meta', 'goal-remove') : '') + '</div></form>');
}

function settingsDialog() {
  openDialog('Dados e preferências', `<form data-form="settings" class="edit-form">
    <fieldset><legend>Alertas de descanso</legend>
    ${[['sound', 'Som'], ['vibrate', 'Vibração, quando disponível'], ['notification', 'Notificação, quando disponível']].map(([key, label]) =>
      '<label class="check"><input type="checkbox" name="' + key + '"' + (state.alerts[key] ? ' checked' : '') + '> ' + label + '</label>').join('')}
    <p class="muted">Os alertas dependem do navegador enquanto o app está em uso.</p></fieldset>
    ${action('Salvar preferências', 'submit', { style: 'primary', type: 'submit' })}</form>
    <section class="backup"><h3>Cópia de segurança</h3><p>Exporte ${access ? 'os dados do perfil atual' : 'os dados dos dois perfis'}. Para transferir a outro aparelho, restaure o arquivo lá.</p>
      <div class="button-row">${action('Exportar dados', 'export')} ${action('Restaurar backup', 'import')}</div>
      <input id="backup-file" type="file" accept=".json,application/json" hidden>
    </section>
    <section class="backup">${access
      ? action('Compartilhamento', 'sharing') : action('Configurar meu login', 'configure-access')}</section>
    ${installPrompt ? '<section class="backup">' + action('Instalar no aparelho', 'install') + '</section>' : ''}`);
}

function considerFinish() {
  const session = profile().session;
  const info = model.counts(session);
  if (!info.logged) {
    openDialog('Cancelar sessão?', '<p>Esta sessão está sem séries registradas.</p>'
      + action('Cancelar sessão', 'cancel-session', { style: 'danger' }));
    return;
  }
  const pending = session.items.filter(item => item.logs.length < item.sets);
  const summary = pending.length ? '<p>Exercícios que ficaram incompletos</p><ul class="pending-list">'
    + pending.map(item => '<li>' + esc(item.name) + ' · ' + item.logs.length + '/' + item.sets
      + (item.skipped ? ' (pulado)' : '') + '</li>').join('') + '</ul>' : '';
  openDialog('Finalizar treino?', '<p>' + info.logged + ' de ' + info.total + ' séries registradas.</p>'
    + summary + action('Salvar no histórico', 'finish-confirm', { style: 'primary', iconName: 'check' }));
}

function historyDetail(index) {
  const entry = historyProfile().history[index];
  if (!entry) return;
  openDialog(entry.name, '<p>' + formatDay.format(entry.finished) + '</p><div class="history-details">'
    + entry.items.map(item => '<section><h3>' + esc(item.name) + '</h3><p class="muted">'
      + esc([item.equipment, model.UNITS[item.unit]].filter(Boolean).join(' · ')) + '</p><p>'
      + (item.logs.length ? item.logs.map(set => number.format(set.weight) + ' kg × ' + set.reps).join(' · ') : 'Sem séries')
      + (item.skipped ? ' · Pulado' : '') + '</p>'
      + (item.setup ? '<p>Ajuste · ' + esc(item.setup) + '</p>' : '')
      + (item.notes ? '<p>' + esc(item.notes) + '</p>' : '') + '</section>').join('') + '</div>');
}

function actionSession(change, { reset = true, message = '' } = {}) {
  const id = profile().session?.id;
  const item = model.current(profile().session);
  if (!id || !save((data, person) => {
    if (person.session?.id !== id || model.current(person.session)?.runId !== item?.runId
      || model.current(person.session)?.logs.length !== item?.logs.length) throw new Error('Session changed');
    change(person.session, person, data);
  })) return false;
  if (reset) draft = null;
  closeDialog();
  render();
  if (message) toast(message);
  return true;
}

function exportBackup() {
  if (!canUseProfile(state.active)) return;
  const payload = access ? { kind: 'bohmalhar-profile', version: 1,
    login: access.accounts[state.active].login, data: profile() } : state;
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'bohmalhar-backup-' + new Date().toISOString().slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Backup exportado.');
}

function step(button) {
  const field = document.getElementById(button.dataset.field);
  field.setCustomValidity('');
  const increment = field.id === 'weight' ? model.current(profile().session).step : 1;
  const current = parseField(field.value) || 0;
  const value = Math.max(field.id === 'weight' ? 0 : 1,
    Math.min(Number(field.dataset.max), Math.round((current + increment * Number(button.dataset.direction)) * 100) / 100));
  field.value = String(value).replace('.', ',');
  draft[field.id] = field.value;
}

const handlers = {
  navigate: button => switchTab(button.dataset.tab),
  profiles: profilesDialog,
  'profile-switch': (_, index) => { closeDialog(); setProfile(index); },
  'edit-profile': (_, index) => { if (canUseProfile(index)) profileForm(index); },
  'configure-access': () => accessForm(state.active),
  'add-profile': () => {
    const available = access?.accounts.indexOf(null) ?? -1;
    if (available >= 0) accessForm(available);
  },
  logout: () => {
    const next = readAccess();
    if (!next?.remembered.includes(state.active)) return;
    next.remembered = next.remembered.filter(index => index !== state.active);
    try {
      localStorage.setItem(ACCOUNT_STORAGE, JSON.stringify(next));
      access = next;
      previewIndex = planIndex = null;
      draft = null;
      closeDialog();
      switchTab('train');
    } catch { toast('Não foi possível encerrar o acesso neste navegador.'); }
  },
  sharing: sharingDialog,
  'sharing-toggle': () => {
    const next = readAccess();
    if (!next?.remembered.includes(state.active)) return;
    const enable = !next.shared[state.active];
    next.shared[state.active] = enable;
    try {
      localStorage.setItem(ACCOUNT_STORAGE, JSON.stringify(next));
      access = next;
      closeDialog();
      render();
      toast(enable ? 'Sua evolução foi compartilhada neste aparelho.' : 'Compartilhamento desativado.');
    } catch { toast('O navegador não conseguiu salvar a preferência.'); }
  },
  'shared-evolution': () => {
    const other = sharedProfile();
    if (other === null) return;
    closeDialog();
    tab = 'history';
    viewedProfile = other;
    historyKey = '';
    calendarDate = new Date();
    render();
    window.scrollTo(0, 0);
  },
  'own-evolution': () => switchTab('history'),
  settings: settingsDialog,
  close: closeDialog,
  duo: duoDialog,
  'duo-on': () => { if (save(data => { data.duo = true; })) { closeDialog(); render(); } },
  'duo-off': () => { if (save(data => { data.duo = false; })) { closeDialog(); render(); } },
  'choose-plan': () => openDialog('Escolher ficha', '<div class="choice-list">' + profile().plans.map((plan, i) =>
    action('Treino ' + plan.key + ' · ' + plan.name, 'choose-plan-index', { data: 'data-index="' + i + '"' })).join('') + '</div>'),
  'choose-plan-index': (_, index) => { previewIndex = index; closeDialog(); render(); },
  start: () => {
    const id = selectedPlan().id;
    if (save((_, person) => {
      const plan = person.plans.find(entry => entry.id === id);
      if (plan) model.start(person, plan);
    })) {
      draft = null;
      unlockAudio();
      render();
      window.scrollTo(0, 0);
    }
  },
  'open-plan': (_, index) => { tab = 'plans'; planIndex = index; render(); window.scrollTo(0, 0); },
  'plans-back': () => switchTab('plans'),
  'use-plan': () => { previewIndex = planIndex; switchTab('train'); },
  'rename-plan': () => openDialog('Editar nome da ficha', '<form data-form="plan" class="edit-form">'
    + input('Nome', 'name', profile().plans[planIndex].name, 'required maxlength="80"')
    + action('Salvar nome', 'submit', { type: 'submit', style: 'primary' }) + '</form>'),
  'preview-item': (_, index) => {
    const item = selectedPlan().items[index];
    openDialog(item.name, settingText(item));
  },
  'edit-item': (_, index) => exerciseForm(index),
  'add-item': () => exerciseForm(-1),
  'remove-item': (_, index) => openDialog('Excluir exercício da ficha?', '<p>Os registros de treinos anteriores continuam disponíveis.</p>'
    + action('Excluir exercício', 'remove-item-confirm', { style: 'danger', data: 'data-index="' + index + '"' })),
  'remove-item-confirm': (_, index) => {
    if (save((_, person) => { person.plans[planIndex].items.splice(index, 1); })) { closeDialog(); render(); }
  },
  reorder: (button, index) => {
    const to = index + Number(button.dataset.direction);
    if (save((_, person) => {
      const items = person.plans[planIndex].items;
      if (items[to]) items.splice(to, 0, items.splice(index, 1)[0]);
    })) render();
  },
  'copy-plans': () => canUseProfile(1 - state.active)
    ? openDialog('Copiar fichas?', '<p>As fichas atuais de ' + esc(state.profiles[1 - state.active].name)
    + ' serão substituídas. Uma sessão em andamento, se houver, será mantida.</p>'
    + action('Copiar fichas', 'copy-confirm', { style: 'primary' }))
    : toast('Entre no outro perfil neste aparelho antes de copiar as fichas.'),
  'copy-confirm': () => {
    if (save((data, person) => {
      const other = data.profiles[1 - data.active];
      other.plans = model.duplicatePlans(person.plans);
      other.next = 0;
    })) { closeDialog(); toast('Fichas copiadas.'); }
  },
  queue: () => {
    const session = profile().session;
    openDialog('Exercícios desta sessão', '<div class="choice-list">' + session.items.map((item, i) =>
      model.isPending(item) ? action(item.name + ' · ' + item.logs.length + '/' + item.sets, 'jump',
        { data: 'data-index="' + i + '"' })
        : '<p>' + esc(item.name) + (item.skipped ? ' · Pulado' : ' · Concluído') + '</p>').join('') + '</div>');
  },
  jump: (_, index) => { actionSession(session => { session.current = session.items[index].runId; }); },
  'current-details': () => {
    const item = model.current(profile().session);
    openDialog(item.name, settingText(item));
  },
  later: () => { actionSession(session => model.later(session), { message: 'Exercício movido para o fim.' }); },
  skip: () => { actionSession(session => model.later(session, true), { message: 'Exercício pulado.' }); },
  swap: () => {
    const item = model.current(profile().session);
    const matching = profile().plans.flatMap(plan => plan.items).find(entry => entry.name === item.alternative);
    openDialog('Trocar só nesta sessão', '<form class="edit-form" data-form="swap"><p>Alternativa cadastrada · <strong>'
      + esc(item.alternative) + '</strong></p>'
      + input('Equipamento ou máquina', 'equipment', matching?.equipment || '', 'maxlength="80"')
      + select('Unidade de carga', 'unit', model.UNITS, matching?.unit || item.unit)
      + select('Imagem de referência', 'gear', { none: gearOptions.none, ...model.GEAR },
        (matching && model.referenceGear(matching)) || 'none')
      + action('Confirmar troca', 'submit', { type: 'submit', style: 'primary' }) + '</form>');
  },
  step,
  undo: () => { actionSession(session => model.undo(session), { message: 'Última ação desfeita.' }); },
  extend: () => { actionSession(session => { session.until = Math.max(Date.now(), session.until) + 15000; }, { reset: false }); },
  'stop-rest': () => { actionSession(session => { session.until = 0; }, { reset: false }); },
  finish: considerFinish,
  'cancel-session': () => {
    actionSession((session, person) => { if (!model.counts(session).logged) person.session = null; },
      { message: 'Sessão cancelada.' });
  },
  'finish-confirm': () => {
    if (actionSession((_, person) => model.finish(person), { message: 'Treino salvo no histórico.' })) {
      previewIndex = null;
      switchTab('train');
    }
  },
  calendar: button => {
    calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + Number(button.dataset.direction), 1);
    render();
  },
  'history-detail': (_, index) => historyDetail(index),
  'add-weight': () => weightForm(),
  'edit-weight': button => weightForm(button.dataset.date),
  'weight-goal': weightGoalForm,
  'weight-delete': button => openDialog('Excluir este registro de peso?', action('Excluir registro', 'weight-delete-confirm',
    { style: 'danger', data: 'data-date="' + esc(button.dataset.date) + '"' })),
  'weight-delete-confirm': button => {
    if (save((_, person) => { person.weights = (person.weights || []).filter(entry => entry.date !== button.dataset.date); })) {
      closeDialog();
      render();
    }
  },
  'goal-remove': () => {
    if (save((_, person) => { person.weightGoal = null; })) {
      closeDialog();
      render();
    }
  },
  export: exportBackup,
  import: () => document.getElementById('backup-file').click(),
  install: async () => {
    if (installPrompt) await installPrompt.prompt();
    installPrompt = null;
    if (dialog.open) settingsDialog();
  }
};

let pendingBackup;
async function readBackup(file) {
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Large file');
    const data = JSON.parse(await file.text());
    const index = state.active;
    let next = data;
    if (access) {
      const imported = model.validBackup(data) ? data.profiles[index]
        : data.kind === 'bohmalhar-profile' && data.version === 1 && data.login === access.accounts[index].login ? data.data : null;
      if (!imported) throw new Error('Invalid profile backup');
      next = structuredClone(state);
      next.profiles[index] = imported;
    }
    if (!model.validBackup(next)) throw new Error('Invalid backup');
    pendingBackup = next;
    openDialog('Restaurar a cópia de segurança?', '<p>Os dados ' + (access ? 'do perfil atual' : 'dos dois perfis')
      + ' neste navegador serão substituídos pelos dados do arquivo.</p>'
      + '<div class="button-row">' + action('Restaurar dados', 'restore-confirm', { style: 'danger' })
      + action('Exportar dados atuais', 'export') + '</div>');
  } catch { toast('Arquivo inválido ou incompatível com esta versão da BohMalhar.'); }
}
handlers['restore-confirm'] = () => {
  if (!pendingBackup) return;
  try {
    localStorage.setItem(STORAGE, JSON.stringify(pendingBackup));
    state = pendingBackup;
    hasLocalData = true;
    pendingBackup = null;
    planIndex = previewIndex = null;
    historyKey = '';
    draft = null;
    announced.clear();
    closeDialog();
    switchTab('train');
    toast('Backup restaurado.');
  } catch { toast('Não foi possível restaurar. Verifique o espaço disponível no navegador.'); }
};

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button || button.type === 'submit' || button.disabled) return;
  if (!canUseProfile(state.active) && !['profiles', 'profile-switch', 'add-profile', 'close'].includes(button.dataset.action)) return;
  handlers[button.dataset.action]?.(button, Number(button.dataset.index));
});
document.querySelector('#brand').addEventListener('click', () => switchTab('train'));
document.addEventListener('change', event => {
  if (event.target.id === 'history-exercise') {
    historyKey = event.target.value;
    render();
    document.querySelector('#history-exercise')?.focus();
  }
  if (event.target.id === 'backup-file' && event.target.files[0]) readBackup(event.target.files[0]);
});
document.addEventListener('input', event => {
  if (event.target.form?.id === 'log-form' && draft) {
    event.target.setCustomValidity('');
    draft[event.target.name] = event.target.value;
  }
});

function parseField(value) {
  const text = value.trim();
  return /^\d+(?:[.,]\d{1,2})?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
}

async function readPhoto(file, preserveAlpha = false) {
  if (file.size > 20 * 1024 * 1024 || !file.type.startsWith('image/')) throw new Error('Invalid image');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    for (const limit of preserveAlpha ? [384, 240, 180] : [520, 384]) {
      const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      if (!preserveAlpha) {
        context.fillStyle = '#f5f6f2';
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL(preserveAlpha ? 'image/webp' : 'image/jpeg', 0.78);
      if (photo.length <= 180000) return photo;
    }
    throw new Error('Large image');
  } finally { URL.revokeObjectURL(url); }
}

document.addEventListener('submit', async event => {
  const form = event.target;
  const kind = form.dataset.form;
  if (form.id !== 'log-form' && !kind) return;
  event.preventDefault();
  const data = new FormData(form);
  if (kind === 'access') {
    await signIn(form, data);
    return;
  }
  if (!canUseProfile(state.active)) return;
  const field = name => String(data.get(name) ?? '').trim();
  if (kind === 'weight' || kind === 'goal') {
    const kg = parseField(field('kg'));
    const date = field('date');
    if (!(kg >= 1 && kg <= 650)) {
      toast('Informe um peso de 1 a 650 kg.');
      return;
    }
    if (kind === 'weight' && (!model.validWeightDate(date) || date > model.dateInputValue())) {
      toast('Informe uma data válida até hoje.');
      return;
    }
    if (save((_, person) => {
      if (kind === 'goal') person.weightGoal = kg;
      else {
        if (form.dataset.date && form.dataset.date !== date) {
          person.weights = person.weights.filter(entry => entry.date !== form.dataset.date);
        }
        model.addWeighIn(person, date, kg);
      }
    })) {
      closeDialog();
      render();
      toast(kind === 'goal' ? 'Meta salva.' : 'Peso registrado.');
    }
    return;
  }
  if (form.id === 'log-form') {
    const weight = parseField(field('weight'));
    const reps = parseField(field('reps'));
    for (const [name, valid] of [['weight', weight >= 0 && weight <= 9999], ['reps', Number.isInteger(reps) && reps >= 1 && reps <= 999]]) {
      if (!valid) {
        form.elements[name].setCustomValidity(name === 'weight' ? 'Informe uma carga a partir de zero.' : 'Informe o total de repetições com um número inteiro positivo.');
        form.elements[name].reportValidity();
        return;
      }
    }
    unlockAudio();
    actionSession(session => model.logSet(session, weight, reps), { message: 'Série registrada.' });
    return;
  }
  if (kind === 'swap') {
    actionSession(session => model.swap(session, { name: model.current(session).alternative,
      equipment: field('equipment'), unit: field('unit'), gear: field('gear') }), { message: 'Exercício trocado nesta sessão.' });
    return;
  }
  if (['exercise', 'plan', 'profile'].includes(kind) && !field('name')) {
    toast('Preencha o nome.');
    return;
  }
  const index = Number(form.dataset.index);
  const selectedDetail = planIndex;
  let photo;
  let notification = data.has('notification');
  const file = data.get('photo');
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    if (file?.size) photo = await readPhoto(file, kind === 'profile');
    else if (data.has('removePhoto')) photo = '';
    if (kind === 'settings') {
      if (data.has('sound')) await unlockAudio();
      if (notification) {
        try {
          notification = Boolean(registration) && 'Notification' in window
            && await Notification.requestPermission() === 'granted';
        } catch { notification = false; }
      }
    }
  } catch {
    toast('Esta foto não pôde ser carregada. Escolha uma imagem de até 20 MB.');
    return;
  } finally { submit.disabled = false; }
  if (!dialog.open || !form.isConnected) return;
  if (kind === 'exercise' && (!field('target') || (field('demo') && !safeURL(field('demo'))))) {
    toast('Confira a meta e use um link de demonstração HTTP ou HTTPS.');
    return;
  }
  if (!save((next, person) => {
    if (kind === 'profile') {
      next.profiles[index].name = field('name');
      if (photo !== undefined) next.profiles[index].photo = photo;
    }
    if (kind === 'plan') person.plans[selectedDetail].name = field('name');
    if (kind === 'exercise') {
      const items = person.plans[selectedDetail].items;
      const item = items[index] || model.newExercise();
      for (const key of ['name', 'equipment', 'unit', 'target', 'setup', 'notes', 'alternative', 'demo', 'gear']) item[key] = field(key);
      for (const key of ['sets', 'rest', 'step']) item[key] = Number(field(key));
      if (photo !== undefined) item.photo = photo;
      if (index < 0) items.push(item);
    }
    if (kind === 'settings') {
      next.alerts = { sound: data.has('sound'), vibrate: data.has('vibrate'), notification };
    }
  })) return;
  closeDialog();
  render();
  toast(kind === 'settings' && data.has('notification') && !notification
    ? 'Preferências salvas. Notificações indisponíveis ou bloqueadas.' : 'Alterações salvas.');
});

async function unlockAudio() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    audio ||= new Audio();
    if (audio.state === 'suspended') await audio.resume();
  } catch { /* Audio may be unavailable. */ }
}

function alertRest(index) {
  const name = state.profiles[index].name;
  if (state.alerts.vibrate) navigator.vibrate?.([140, 65, 140]);
  if (state.alerts.sound && audio?.state === 'running') {
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    oscillator.frequency.value = 670;
    volume.gain.setValueAtTime(0.14, audio.currentTime);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.45);
    oscillator.connect(volume).connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.46);
  }
  if (state.alerts.notification && registration && window.Notification?.permission === 'granted') {
    registration.showNotification('Descanso terminado', {
      body: name + ' · próxima série', icon: './icon-192.png', tag: 'boh-rest-' + index
    }).catch(() => {});
  }
  toast('Descanso de ' + name + ' terminado.');
}

function refreshTimers() {
  const now = Date.now();
  state.profiles.forEach((person, index) => {
    if (!canUseProfile(index)) return;
    const end = person.session?.until || 0;
    if (!end || end > now || announced.get(index) === end) return;
    announced.set(index, end);
    if (now - end < 12000) alertRest(index);
  });
  document.querySelectorAll('[data-timer]').forEach(element => {
    const end = state.profiles[Number(element.dataset.timer)].session?.until || 0;
    const value = clockText(end);
    if (element.textContent !== value) element.textContent = value;
    element.classList.toggle('running', end > now);
  });
  const session = profile().session;
  const caption = document.querySelector('#rest-caption');
  if (caption && session) {
    const text = restCaption(session);
    if (caption.textContent !== text) caption.textContent = text;
    document.querySelector('#timer-actions').hidden = session.until <= now;
  }
}

function connectionStatus() {
  document.querySelector('#offline-status').textContent = !navigator.onLine
    ? 'Sem conexão · dados locais' : registration?.active ? 'Disponível offline · dados locais' : 'Dados salvos neste dispositivo';
}
window.addEventListener('online', connectionStatus);
window.addEventListener('offline', connectionStatus);
document.addEventListener('visibilitychange', refreshTimers);
window.addEventListener('storage', async event => {
  if ([ACCOUNT_STORAGE, LEGACY_ACCOUNT_STORAGE].includes(event.key)) {
    const next = readAccess();
    access = next;
    const nextPortraits = await loadAccountPortraits(next);
    if (access !== next) return;
    accountPortraits = nextPortraits;
    if (!canUseProfile(state.active)) {
      tab = 'train';
      viewedProfile = previewIndex = planIndex = null;
      historyKey = '';
      draft = null;
    }
    closeDialog();
    render();
    return;
  }
  if (event.key !== STORAGE || !event.newValue) return;
  try {
    const data = JSON.parse(event.newValue);
    if (!model.validBackup(data)) return;
    state = data;
    hasLocalData = true;
    previewIndex = planIndex = null;
    historyKey = '';
    if (viewedProfile !== sharedProfile()) viewedProfile = null;
    draft = null;
    closeDialog();
    render();
  } catch { /* Ignore invalid data from another tab. */ }
});
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(result => {
    registration = result;
    connectionStatus();
  }).catch(() => {});
}
render();
setInterval(refreshTimers, 400);


