import * as model from './model.js?v=10';
import { createReport } from './report.js?v=10';
import { PERSONS, codeFromLegacyLogin, inferProfileCodes, migrateProfileAccess } from './profiles.js?v=6';

const STORAGE = 'bohmalhar.v1';
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#toast');
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const formatDay = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const formatShort = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const iconPaths = {
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  dumbbell: 'M6 5v14m12-14v14M3 8v8m18-8v8M6 12h12', list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  chart: 'M3 3v17h18M7 15l4-4 4 2 5-6', chevron: 'm9 18 6-6-6-6', down: 'm6 9 6 6 6-6',
  play: 'm8 5 12 7-12 7z', layers: 'm12 3 9 5-9 5-9-5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z', duo: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2m1-15a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v2',
  calendar: 'M7 3v4m10-4v4M4 9h16M4 5h16v15H4z', check: 'm5 12 4 4L19 6', x: 'm6 6 12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', edit: 'm14 6 4 4M4 20l4-.8L20 7l-4-4L4 15z',
  undo: 'M4 11h11a5 5 0 0 1 0 10M4 11l5-5m-5 5 5 5', info: 'M12 11v5m0-8h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6', back: 'm14 6-6 6 6 6', up: 'm6 15 6-6 6 6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  target: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z'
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
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE));
  if (saved && !model.validBackup(saved)) throw new Error('Invalid storage');
  state = saved || model.initialState();
} catch {
  state = model.initialState();
  notice.textContent = 'Os dados anteriores não puderam ser carregados.';
}
state.profileAccess ||= await migrateProfileAccess(state.profiles);
setDefaultProfileNames(state);

let tab = 'train';
let planIndex = null;
let previewIndex = null;
let historyKey = '';
let viewedProfile = null;
let calendarDate = new Date();
let toastTimeout;
let audio;
let installPrompt;
const drafts = new Map();
let handedOverBy = null;
let registration;
let announced = new Map();

const profile = () => state.profiles[state.active];
const currentDraft = () => drafts.get(model.current(profile().session)?.runId);
const canUseProfile = index => state.profileAccess.remembered.includes(index);
const sharedProfile = () => canUseProfile(state.active) && state.profileAccess.shared[1 - state.active]
  ? 1 - state.active : null;
const selectedPlan = () => profile().plans[previewIndex ?? profile().next];

// A shared mode lasts for this workout only. Preserve both sessions on reload.
function returnToIndividual(data) {
  if (!data.profiles.some(person => person.session)) data.duo = data.together = false;
}
if (state.duo && !state.profiles.some(person => person.session)) save(returnToIndividual);

// Add the new cycle alongside saved plans. The exercise snapshots of open sessions are untouched.
if (state.profiles.some(person => !person.plans.some(plan => plan.program === 'abc-v1'))) {
  save(model.addTrainingPlans);
}

function setDefaultProfileNames(data) {
  data.profiles.forEach((person, index) => {
    const previousLogin = data.profileAccess.legacyLogins[index];
    if (/^Perfil [12]$/.test(person.name) || person.name === previousLogin) {
      person.name = PERSONS[data.profileAccess.codes[index]].name;
    }
  });
}

function avatar(person, index) {
  const photo = person.photo || PERSONS[state.profileAccess.codes[index]].portrait;
  return '<span class="avatar avatar-' + index + '" aria-hidden="true"><img alt="" src="' + esc(photo) + '"></span>';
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
    next.profileAccess ||= structuredClone(state.profileAccess);
    if (!currentState.profileAccess) setDefaultProfileNames(next);
    change(next, next.profiles[next.active]);
    if (!model.validBackup(next)) throw new Error('Invalid change');
    localStorage.setItem(STORAGE, JSON.stringify(next));
    state = next;
    if (!raw || !currentState.profileAccess) {
      try {
        localStorage.removeItem('bohmalhar.accounts.v2');
        localStorage.removeItem('bohmalhar.accounts.v1');
      } catch { /* The new profile selection has already been saved. */ }
    }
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

function rememberProfile(data, index) {
  data.active = index;
  const remembered = data.profileAccess.remembered;
  if (!remembered.includes(index)) remembered.push(index);
}

function setProfile(index) {
  if (index !== 0 && index !== 1) return false;
  if (state.active === index && canUseProfile(index)) {
    closeDialog();
    return true;
  }
  if (!save(data => rememberProfile(data, index))) return false;
  handedOverBy = null;
  planIndex = previewIndex = null;
  historyKey = '';
  viewedProfile = null;
  drafts.clear();
  closeDialog();
  render();
  if (tab === 'train') window.scrollTo(0, 0);
  return true;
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
  const total = plan.items.reduce((sum, item) => sum + item.sets, 0);
  return `<section class="hero">
      <div>${workoutTitle(plan)}
        ${total ? `<div class="hero-meta"><span>${icon('layers')} ${plan.items.length} ${plan.items.length === 1 ? 'exercício' : 'exercícios'} · ${total} ${total === 1 ? 'série' : 'séries'}</span><span>${icon('clock')} até ${model.trainingPlan(profile()).durationMinutes} min</span></div>` : ''}
      </div>
      <div class="button-row">
        ${plan.items.length ? action(state.duo ? 'Começar treino' : 'Treino individual', 'start', { style: 'primary', iconName: 'play' }) : action('Adicionar exercício', 'open-plan', { style: 'primary', data: 'data-index="' + (previewIndex ?? profile().next) + '"' })}
        ${action('Trocar ficha', 'choose-plan', { style: 'on-dark', iconName: 'down' })}
      </div>
    </section>
    <div class="plan-tools">
      <button type="button" class="btn ghost" data-action="guide">${icon('clock')}
        <span>Guia e duração<small>Aquecimento e abdominais</small></span></button>
      ${plan.program === 'abc-v1' ? action('Juntinhos', 'duo', { iconName: 'duo', style: 'secondary' }) : ''}
    </div>
    <div class="home-grid">
      <section class="home-list">
        <div class="section-head"><h2>Exercícios</h2>
          <button type="button" class="text-btn" data-action="open-plan" data-index="${previewIndex ?? profile().next}">${icon('edit')} Editar ficha</button>
        </div>
        <div class="exercise-list">${plan.items.map((item, index) => row(item, index, 'preview-item', 'data-index="' + index + '"')).join('') || '<p class="blank">Adicione exercícios à ficha para começar.</p>'}</div>
      </section>
      <aside class="home-aside">
        <section class="side-card duo-card"><span class="tile-icon dark">${icon('duo')}</span>
          <h2>Treinar juntos</h2><p>Escolham entre trocar de perfil manualmente e revezar a cada série no mesmo aparelho.</p>
          ${action(state.duo ? 'Gerenciar dupla' : 'Dupla e Juntinhos', 'duo', { style: 'dark' })}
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

function workoutTitle(plan) {
  return `<p class="eyebrow">Treino ${esc(plan.key)} · ${esc(profile().name)}</p><h1>${esc(plan.name)}</h1>`;
}

function trainingForm(finishing = false) {
  const person = profile();
  const session = person.session;
  const plan = model.trainingPlan(person);
  const duration = session?.durationMinutes ?? plan.durationMinutes;
  const target = session ? session.abs?.target : plan.absTarget;
  const wholeNumber = 'type="number" inputmode="numeric" min="0" max="9999"';
  const goal = input('Meta de abdominais', 'absTarget', target ?? '', wholeNumber + ' placeholder="Repetições"');
  const time = input('Duração em min', 'durationMinutes', duration, 'type="number" inputmode="numeric" min="1" max="999" required');
  const preferred = plan.warmupType;
  // Choosing a preferred machine is not evidence that a warm-up happened.
  const type = session?.warmup?.type ?? session?.warmupType ?? preferred;
  return `<form class="edit-form training-form" data-form="${finishing ? 'finish' : 'training'}">
    ${session ? `
      ${finishing ? '' : time}
      <div class="warmup-fields">
        ${select('Aquecimento', 'warmupType', { '': 'Sem registro', ...model.WARMUPS }, type)}
        ${input('Minutos feitos', 'warmupMinutes', type === 'none' ? 0 : session.warmup?.minutes ?? '',
          'type="number" inputmode="numeric" min="0" max="999"' + (type === 'none' ? ' disabled' : ''))}
      </div>
      <div class="training-fields">
        ${goal}
        ${input('Abdominais feitos', 'absDone', session.abs?.done ?? '', wholeNumber)}
      </div>
      <small class="muted">Deixe em branco o que não registrou. Use 0 se fez zero.</small>
      ${finishing ? '' : '<label class="check"><input type="checkbox" name="remember">Usar duração, aquecimento e meta nos próximos treinos</label>'}
    ` : `
      <div class="training-fields">${time}${goal}</div>
      ${select('Aquecimento preferido', 'warmupType', { '': 'Escolher a cada treino', ...model.WARMUPS }, preferred)}
      <small class="muted">O relógio começa ao iniciar a ficha. Toque nele ou em Finalizar treino para anotar os minutos de aquecimento e os abdominais feitos.</small>
    `}
    ${action(finishing ? 'Salvar no histórico' : session ? 'Salvar treino de hoje' : 'Salvar preferências', 'submit',
      { style: 'primary full', type: 'submit', iconName: 'check' })}
  </form>`;
}

function trainingGuide() {
  const person = profile();
  const plan = person.session || selectedPlan();
  openDialog('Guia e duração', `
    <p class="eyebrow">${esc(person.name)} · ${person.session ? 'Treino de hoje' : 'Preferências de treino'}</p>
    ${trainingForm()}
    <details class="training-tips"><summary>Como organizar o treino</summary>
      ${plan.program === 'abc-v1' ? '<p><strong>A, B e C em dias alternados.</strong> Por exemplo, segunda, quarta e sexta. Comece com carga leve e peça ao instrutor para conferir os ajustes e a execução.</p>' : ''}
      <p>Para aquecer, caminhe ou pedale em ritmo leve. Em Juntinhos, troquem a carga e os ajustes a cada vez. O descanso é individual.</p>
      <p>Termine cada série com margem para mais duas repetições. Ao atingir o topo da faixa em todas as séries com boa execução, experimente o menor aumento de carga disponível.</p>
      <p>Se sentir dor, pare e peça orientação. Reserve o final para os abdominais. Quando o tempo acabar, finalize mesmo que faltem séries, sem acelerar as repetições.</p>
    </details>`);
}

function saveTraining(form, field) {
  const session = profile().session;
  const finishing = form.dataset.form === 'finish';
  const optional = name => field(name) === '' ? null : Number(field(name));
  const durationMinutes = optional('durationMinutes') ?? session?.durationMinutes ?? model.trainingPlan(profile()).durationMinutes;
  const target = optional('absTarget');
  const type = field('warmupType');
  const preferences = { durationMinutes, warmupType: type, absTarget: target };
  if (!session) {
    if (!finishing && save((_, person) => { person.training = preferences; })) {
      closeDialog();
      render();
      toast('Preferências de treino salvas.');
    }
    return;
  }
  const minutes = type === 'none' ? 0 : optional('warmupMinutes');
  if (!type && minutes != null) return toast('Escolha bicicleta, esteira ou sem aquecimento.');
  const done = optional('absDone');
  const warmup = minutes == null ? null : { type, minutes };
  const abs = target == null && done == null ? null : { target, done };
  if (finishing && !model.counts(session).logged && !model.hasExtras({ warmup, abs })) {
    return toast('Registre os minutos de aquecimento ou os abdominais feitos para salvar sem séries.');
  }
  const saved = actionSession((current, person) => {
    Object.assign(current, { durationMinutes, warmupType: type, warmup, abs });
    if (field('remember')) person.training = preferences;
    if (finishing) model.finish(person);
  }, { reset: finishing, message: finishing ? 'Treino salvo no histórico.' : 'Treino de hoje atualizado.' });
  if (saved && finishing) {
    previewIndex = null;
    switchTab('train');
  }
}

function sessionList(session, current, shared) {
  const rows = session.items.map((item, index) => {
    const together = shared.has(item.runId);
    const active = item === current;
    const pending = model.isPending(item);
    const picture = equipmentImage(item);
    const status = active ? 'Agora' : item.skipped ? 'Pulado' : pending ? '' : 'Concluído';
    const marker = active ? icon('play') : item.skipped ? icon('minus') : pending ? index + 1 : icon('check');
    const count = item.logs.length + '/' + item.sets;
    return `<li><button type="button" class="sequence-row${pending ? '' : ' finished'}${together ? ' shared-station' : ''}"
        data-action="${active ? 'current-details' : pending ? 'jump' : 'session-details'}" data-index="${index}"
        ${active ? 'aria-current="step"' : ''}>
      <span class="sequence-marker" aria-hidden="true">${marker}</span>
      <span class="row-gear">${picture || icon('dumbbell')}</span>
      <span class="row-name"><strong>${esc(item.name)}</strong>${together ? '<span class="visually-hidden">Em conjunto</span>' : ''}
        <small>${esc(item.equipment || model.UNITS[item.unit])} · ${esc(item.target)} rep.</small></span>
      <span class="sequence-count">${status ? `<span class="${item.skipped ? '' : 'visually-hidden'}">${status} </span>` : ''}${count}</span>
      ${icon(together ? 'duo' : pending && !active ? 'chevron' : 'info')}
    </button></li>`;
  }).join('');
  return `<section class="panel sequence" aria-labelledby="sequence-title">
    <div class="section-head"><h2 id="sequence-title" tabindex="-1">Exercícios</h2>
      ${shared.size ? '<span class="joint-label">' + icon('duo') + ' Juntos</span>' : ''}<span>Séries</span></div>
    <ol>${rows}</ol></section>`;
}

function restBar(session) {
  if (!session.until) return '';
  return `<div class="rest-bar">
    <div><span id="rest-caption" role="status">${restCaption(session)}</span>
      <strong class="timer" data-timer="${state.active}">${clockText(session.until)}</strong></div>
    <div id="timer-actions" class="button-row" ${session.until > Date.now() ? '' : 'hidden'}>
      ${action('+15 s', 'extend')} ${action('Encerrar', 'stop-rest')}
    </div>
  </div>`;
}

function setHistory(item, prior) {
  return (prior ? `<div class="prior"><span>Último treino · série ${item.logs.length + 1}</span><strong>${number.format(prior.weight)} kg × ${prior.reps}</strong></div>` : '')
    + (item.logs.length ? '<div class="recorded" aria-label="Séries registradas">' + item.logs.map((entry, i) => '<span>' + icon('check') + ' Série ' + (i + 1) + ' · ' + number.format(entry.weight) + ' kg × ' + entry.reps + '</span>').join('') + '</div>' : '');
}

function exerciseOptions(item) {
  return `<div class="button-row session-options">
      ${action('Fazer depois', 'later', { style: 'ghost' })}
      ${item.alternative && !item.logs.length ? action('Trocar hoje', 'swap', { style: 'ghost' }) : ''}
      ${action('Pular hoje', 'skip', { style: 'ghost' })}
    </div>`;
}

function activeExercise(session, item, together) {
  const index = item.logs.length;
  const prior = model.previous(profile(), item, index);
  const recent = item.logs.at(-1);
  let draft = drafts.get(item.runId);
  if (!draft || draft.series !== index || draft.key !== model.exerciseKey(item)) {
    draft = { series: index, key: model.exerciseKey(item),
      weight: recent?.weight ?? prior?.weight ?? (item.unit === 'body' ? 0 : ''),
      reps: recent?.reps ?? prior?.reps ?? (Number(item.target.match(/\d+/)?.[0]) || '') };
    drafts.set(item.runId, draft);
  }
  const picture = equipmentImage(item, true);
  return `<div class="session-exercise">
      <button class="exercise-thumb" type="button" data-action="current-details" aria-label="Ver equipamento, detalhes e opções de ${esc(item.name)}">
        ${picture || icon('dumbbell')}<span>${icon(picture ? 'expand' : 'info')}</span>
      </button>
      <div>
        <span class="set-badge${together ? ' joint-label' : ''}">${together ? icon('duo') + ' Juntos · ' : ''}Série ${index + 1} de ${item.sets}</span>
        <h2 id="current-title" tabindex="-1">${esc(item.name)}</h2>
        <p>${esc(item.equipment || model.UNITS[item.unit])}</p>
        <button type="button" class="text-btn" data-action="current-details">${icon('info')} Detalhes<span class="extra-options"> e opções</span></button>
      </div>
    </div>
    ${item.setup ? '<p class="setup-line">' + icon('settings') + ' ' + esc(item.setup) + '</p>' : ''}
    ${restBar(session)}
    ${setHistory(item, prior)}
    <form id="log-form" class="log-form">
      <button type="button" class="btn secondary quick-set" data-action="edit-set" aria-controls="set-fields" aria-expanded="false">${icon('edit')}<span></span></button>
      <div class="log-fields" id="set-fields">${numField('weight', 'Carga', model.UNITS[item.unit], draft.weight, 2, 9999)}
        ${numField('reps', 'Repetições', 'Meta de ' + item.target, draft.reps, 0, 999)}</div>
      ${action('Concluir série', 'log', { style: 'primary full', iconName: 'check', type: 'submit' })}
    </form>
    ${exerciseOptions(item)}`;
}

function updateQuickSet(form) {
  const weight = parseField(form.elements.weight.value);
  const reps = parseField(form.elements.reps.value);
  const ready = weight >= 0 && weight <= 9999 && Number.isInteger(reps) && reps > 0 && reps <= 999;
  const expanded = form.classList.contains('editing');
  form.classList.toggle('needs-values', !ready);
  const button = form.querySelector('.quick-set');
  const item = model.current(profile().session);
  button.setAttribute('aria-expanded', String(expanded));
  button.querySelector('span').textContent = expanded ? 'Recolher ajustes' : ready
    ? number.format(weight) + ' kg × ' + reps : 'Ajustar série · ' + item.target + ' rep.';
  button.setAttribute('aria-label', expanded ? 'Recolher ajustes' : 'Ajustar série · ' + model.UNITS[item.unit] + ' · ' + item.target + ' rep.');
}

// Keep the largest controls that fit above the phone navigation, including its safe area.
function fitSession() {
  const form = document.querySelector('#log-form');
  if (!form || form.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const grid = form.closest('.session-grid');
  const modes = ['trim', 'compact', 'small', 'slim-duo', 'pairs', 'pocket'];
  grid.classList.remove(...modes);
  if (!matchMedia('(max-width: 760px)').matches) return;
  updateQuickSet(form);
  const limit = document.querySelector('#navigation').getBoundingClientRect().top - 2;
  for (const mode of modes) {
    if (grid.getBoundingClientRect().bottom + window.scrollY <= limit) break;
    grid.classList.add(mode);
  }
}

function sessionView(session) {
  const item = model.current(session);
  const info = model.counts(session);
  const auto = model.willHandOver(state);
  const shared = model.sharedItems(state);
  const previousPerson = handedOverBy === 1 - state.active && state.together ? state.profiles[handedOverBy] : null;
  return `<div class="section-head session-head">
      <div>${workoutTitle(session)}</div>
      <button type="button" class="session-progress" data-action="show-sequence" title="Ir para os exercícios">
        <strong>${info.logged} de ${info.total} ${info.total === 1 ? 'série' : 'séries'}</strong>
        <progress aria-label="Séries registradas" max="${info.total || 1}" value="${info.logged}"></progress>
        ${info.skipped ? '<span>' + info.skipped + (info.skipped === 1 ? ' pulada' : ' puladas') + '</span>' : ''}
      </button>
      <button class="session-clock" type="button" data-action="guide" title="Ajustar duração e registrar aquecimento e abdominais">
        <span>Restam</span><strong>${clockText(model.sessionEnd(profile()))}</strong></button>
    </div>
    ${state.duo ? `<button type="button" class="duo-mode" data-action="duo">${icon('duo')} ${state.together ? 'Juntinhos · ' + (auto ? 'vez de ' + esc(profile().name) : 'troca manual') : 'Dupla · troca manual'} ${icon('down')}</button>` + duoStrip() : ''}
    <div class="session-grid">
      <div class="session-focus">
        <section class="panel session-card">
          ${item ? activeExercise(session, item, shared.has(item.runId)) : `<div class="blank finish-state">
            <span class="tile-icon dark">${icon('check')}</span><h2 id="current-title" tabindex="-1">Ficha percorrida</h2>
            <p>${info.logged} séries registradas${info.skipped ? ' e ' + info.skipped + ' puladas' : ''}.</p>
            <p><strong>Abdominais${session.abs?.target != null ? ' · meta de ' + session.abs.target : ''}</strong><br>
              ${session.abs?.done != null ? session.abs.done + ' feitos.' : 'Anote quantos fez ao finalizar o treino.'}</p></div>`}
        </section>
        <div class="session-bottom">
          ${previousPerson?.session?.undo?.kind === 'set'
            ? action('Desfazer de ' + previousPerson.name, 'undo-handover', { style: 'ghost', iconName: 'undo' })
            : session.undo ? action('Desfazer', 'undo', { style: 'ghost', iconName: 'undo' }) : ''}
          ${action(info.logged || model.hasExtras(session) ? 'Finalizar treino' : 'Cancelar sessão', 'finish', { style: item ? 'ghost' : 'dark' })}
        </div>
      </div>
      ${sessionList(session, item, shared)}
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
  return session.until > Date.now() ? 'Descanso' : 'Descanso concluído';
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
      + '</h2><p>' + plan.items.length + ' exercícios · ' + (plan.program === 'abc-v1' ? 'ABC · ' + model.trainingPlan(profile()).durationMinutes + ' min' : 'Ficha anterior') + '</p>'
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

let goalDays = 0;
let goalMeasure = 'abdomen';
let goalTraining = 'duration';
const charts = new Map();

function refreshGraphs(button) {
  const { action, key } = button.dataset;
  if (action === 'goal-period') render();
  else button.closest('section').outerHTML = action === 'goal-training'
    ? trainingGoalPanel(profile()) : measurementsPanel(profile(), false, true);
  main.querySelector('[data-action="' + action + '"][data-key="' + key + '"]')?.focus({ preventScroll: true });
}

function graphStart() {
  if (!goalDays) return '';
  const date = new Date();
  date.setDate(date.getDate() - goalDays + 1);
  return model.dateInputValue(date);
}

function choices(name, options, selected, description) {
  return `<div class="chart-choices" role="group" aria-label="${description}">
    ${Object.entries(options).map(([key, label]) => `<button type="button" data-action="${name}"
      data-key="${key}" aria-pressed="${String(selected) === key}">${label}</button>`).join('')}</div>`;
}

// Dates on the horizontal axis keep their real spacing. A day's measurements
// use UTC midnight as a day number only, while workout times use local dates.
function lineChart(id, title, unit, entries, filter = false) {
  const start = filter ? graphStart() : '';
  const rows = entries.filter(entry => entry.date >= start && entry.value != null)
    .map(row => ({...row, at: row.at ?? Date.parse(row.date)})).sort((a, b) => a.at - b.at);
  if (!rows.length) return `<p class="muted chart-caption">${start ? 'Sem registros nesse período. Tente selecionar Tudo.' : 'Ainda não há registros para este gráfico.'}</p>`;
  const values = rows.flatMap(row => row.target == null ? [row.value] : [row.value, row.target]);
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min || 1;
  const span = rows.at(-1).at - rows[0].at;
  for (const [i, row] of rows.entries()) {
    row.x = span ? 100 * (row.at - rows[0].at) / span : rows.length === 1 ? 50 : 100 * i / (rows.length - 1);
    row.y = max === min ? 50 : 100 * (max - row.value) / range;
    if (row.target != null) row.goalY = max === min ? 50 : 100 * (max - row.target) / range;
  }
  charts.set(id, { rows, title, unit, min, max, index: rows.length - 1 });
  return `<div class="trend-graph" data-chart="${id}">${graphContent(id)}</div>`;
}

function graphContent(id) {
  const {rows, title, unit, min, max, index} = charts.get(id);
  const row = rows[index];
  const coords = r => r.x.toFixed(2) + ',' + r.y.toFixed(2);
  const hasTarget = rows.some(r => r.target != null);
  const goals = rows.map((r, i) => r.target == null ? ''
    : rows.length === 1 ? 'M0 ' + r.goalY + 'H100'
    : 'M' + (i ? (rows[i-1].x + r.x) / 2 : 0) + ' ' + r.goalY + 'H' + (i + 1 === rows.length ? 100 : (r.x + rows[i+1].x) / 2)).join(' ');
  const delta = Math.round((rows.at(-1).value - rows[0].value) * 100) / 100;
  const change = delta === 0 ? 'Sem variação' : (delta > 0 ? '+' : '') + number.format(delta) + ' ' + unit;
  const target = row.target != null ? ' · meta ' + number.format(row.target) + ' ' + unit : '';
  const selected = number.format(row.value) + ' ' + unit;
  const arrow = (direction, label, blocked) => glyph(direction < 0 ? 'back' : 'chevron', label + ' de ' + title,
    'chart-step', 'data-direction="' + direction + '"' + (blocked ? ' disabled' : ''));
  return `<div class="graph-top"><strong>${esc(title)} · ${unit}</strong>
      ${hasTarget ? '<span class="ref-label">Meta</span>' : ''}</div>
    <div class="plot-wrap">
      <div class="plot" role="img" aria-label="${esc(title)} em ${unit}, de ${number.format(rows[0].value)} a ${number.format(rows.at(-1).value)} entre ${shortDate(rows[0].date)} e ${shortDate(rows.at(-1).date)}">
        ${(max === min ? [50] : [0, 50, 100]).map(y => `<div class="plot-rule" style="top:${y}%"><span>${number.format(max - (max-min)*y/100)}</span></div>`).join('')}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          ${hasTarget ? `<path class="ref-line" d="${goals}"/>` : ''}
          <polyline points="${rows.map(coords).join(' ')}"/>
        </svg>
        ${rows.length <= 24 ? rows.map(r => `<i style="left:${r.x}%;top:${r.y}%"></i>`).join('') : ''}
        <b style="left:${row.x}%;top:${row.y}%"></b>
      </div>
      ${rows.length > 1 ? `<div class="plot-dates"><span>${shortDate(rows[0].date)}</span><span>${shortDate(rows.at(-1).date)}</span></div>` : ''}
    </div>
    <div class="graph-detail">
      ${rows.length > 1 ? arrow(-1, 'Registro anterior', index === 0) : ''}
      <div aria-live="polite"><small>${shortDate(row.date)}${row.note ? ' · ' + esc(row.note) : ''}</small>
        <span><strong>${selected}</strong>${target}</span></div>
      ${rows.length > 1 ? arrow(1, 'Próximo registro', index === rows.length - 1) : ''}
    </div>
    <p class="chart-caption muted">${rows.length === 1 ? 'Primeiro ponto no período. O próximo registro mostrará a tendência.'
      : change + ' do primeiro ao último registro.'}</p>`;
}

function trainingGoalPanel(person) {
  const options = { duration: 'Duração', warmup: 'Aquecimento', abs: 'Abdominais' };
  const rows = person.history.map(entry => {
    const time = { at: entry.finished, date: model.dateInputValue(entry.finished), note: 'Treino ' + entry.key };
    if (goalTraining === 'warmup') return { ...time, value: entry.warmup?.minutes, note: model.WARMUPS[entry.warmup?.type] };
    if (goalTraining === 'abs') return { ...time, value: entry.abs?.done, target: entry.abs?.target };
    return { ...time, value: Math.max(1, Math.round((entry.finished - entry.started) / 60000)), target: entry.durationMinutes };
  });
  return `<section class="panel trend training-goals">
    <div class="section-head"><h2>Rotina de treino</h2>${action('Ajustar', 'guide', { iconName:'settings' })}</div>
    ${choices('goal-training', options, goalTraining, 'Indicador do treino')}
    ${lineChart('training', options[goalTraining], goalTraining === 'abs' ? 'rep.' : 'min', rows, true)}
    ${!person.history.length ? '<p class="muted chart-caption">Ao finalizar o treino, anote os minutos de aquecimento e os abdominais feitos.</p>' : ''}
  </section>`;
}

const heightText = cm => cm ? (cm / 100).toFixed(2).replace('.', ',') + ' m' : '—';
const weightText = kg => kg ? number.format(kg) + ' kg' : '—';

function goalView() {
  const person = profile();
  const entries = person.weights || [];
  const latest = entries.at(-1);
  const goal = person.weightGoal;
  const distance = latest && goal ? Math.round(Math.abs(goal - latest.kg) * 100) / 100 : null;
  const difference = distance === null ? 'Registre o peso e defina a meta para acompanhar a diferença.'
    : distance === 0 ? 'Você chegou à sua meta!' : weightText(distance) + ' até a meta';
  return `<div class="goal-top"><div class="goal-heading side-title">
      <span class="tile-icon neutral">${icon('target')}</span>
      <div><p class="eyebrow">${esc(person.name)}</p><h1>Metas e progresso</h1></div>
    </div>${choices('goal-period', { 30: '30 dias', 90: '90 dias', all: 'Tudo' }, goalDays || 'all', 'Período dos gráficos')}</div>
    <div class="goal-grid">
      <section class="panel goal-card">
        <div class="goal-values">
          <div><span>Peso atual</span><strong>${weightText(latest?.kg)}</strong></div>
          ${icon('chevron')}
          <div><span>Meta</span><strong>${weightText(goal)}</strong></div>
        </div>
        <p>${difference}</p>
        <div class="goal-details"><span>Altura <strong>${heightText(person.heightCm)}</strong></span>
          ${latest ? '<span>Pesagem <strong>' + formatShort.format(new Date(latest.date + 'T12:00:00')) + '</strong></span>' : ''}</div>
        <div class="button-row">
          ${action('Registrar peso', 'add-weight', { style: 'primary', iconName: 'plus' })}
          ${action('Meta e altura', 'weight-goal', { iconName: 'edit' })}
        </div>
        <button type="button" class="text-btn setup-link" data-action="setup-paste">Importar peso, altura e meta por link ${icon('chevron')}</button>
      </section>
      ${weightPanel(person, false, true)}
    </div>
    <div class="goal-grid goal-trends">
      ${measurementsPanel(person, false, true)}
      ${trainingGoalPanel(person)}
    </div>
    <div class="goal-footer">${action('Gerar PDF', 'report', { style:'primary', iconName:'download' })}
      ${action('Ver evolução e cargas', 'navigate', { data:'data-tab="history"', iconName:'chart' })}</div>`;
}

function weightPanel(person, readOnly, goalTab = false) {
  const entries = person.weights || [];
  const goal = person.weightGoal;
  const latest = entries.at(-1);
  const difference = latest && latest.kg - entries[0].kg;
  const points = entries.map(entry => ({ date: entry.date, value: entry.kg, target: goal }));
  return `<section class="panel trend weights-card">
    <div class="section-head"><h2>${goalTab ? 'Histórico de peso' : 'Peso corporal'}</h2>${readOnly || goalTab ? '' : `<div class="button-row">
      ${action('Registrar peso', 'add-weight', { style: 'primary', iconName: 'plus' })}
      ${action('Meta de peso', 'navigate', { iconName: 'target', data: 'data-tab="goal"' })}</div>`}</div>
    ${goalTab ? '' : `<div class="metrics">
      <div><span>Último peso</span><strong>${latest ? number.format(latest.kg) + ' kg' : '—'}</strong></div>
      <div><span>Desde o primeiro registro</span><strong>${entries.length > 1 ? (difference > 0 ? '+' : '') + number.format(difference) + ' kg' : '—'}</strong></div>
      <div><span>Meta</span><strong>${goal ? number.format(goal) + ' kg' : '—'}</strong></div>
    </div>`}
    ${latest ? `${lineChart('weight', 'Peso', 'kg', points, goalTab)}
      <details class="measurements"><summary>Todos os registros de peso (${entries.length})</summary>${entries.slice().reverse().map(entry =>
        '<div class="measure-row"><span>' + formatDay.format(new Date(entry.date + 'T12:00:00')) + '</span><strong>'
        + number.format(entry.kg) + ' kg</strong>'
        + (readOnly ? '' : glyph('edit', 'Editar registro', 'edit-weight', 'data-date="' + esc(entry.date) + '"'))
        + '</div>').join('')}</details>` : '<p class="muted chart-caption">Registre o primeiro peso para iniciar o histórico.</p>'}
  </section>`;
}

const measureEntries = Object.entries(model.MEASURES);
const shortDate = date => date.split('-').reverse().join('/');

function measureMetric(entries, key, label) {
  const rows = entries.filter(entry => entry[key] != null);
  const latest = rows.at(-1);
  let trend = '';
  if (rows.length > 1) {
    const first = Date.parse(rows[0].date);
    const range = Date.parse(latest.date) - first;
    const values = rows.map(row => row[key]);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const points = rows.map(row => {
      const x = 2 + 116 * (Date.parse(row.date) - first) / range;
      const y = high === low ? 14 : 25 - 22 * (row[key] - low) / (high - low);
      return x.toFixed(2) + ',' + y.toFixed(2);
    });
    const delta = Math.round((latest[key] - values[0]) * 100) / 100;
    trend = `<svg viewBox="0 0 120 28" aria-hidden="true"><polyline points="${points.join(' ')}"/></svg>
      <span>${delta > 0 ? '+' : ''}${number.format(delta)} cm desde ${shortDate(rows[0].date)}</span>`;
  }
  return `<div><span>${label}</span><strong>${latest ? number.format(latest[key]) + ' cm' : '—'}</strong>
    <span>${latest ? shortDate(latest.date) : 'Sem registro'}</span>${trend}</div>`;
}

function measurementsPanel(person, readOnly, goalTab = false) {
  const entries = [...(person.measurements || [])].sort((a, b) => a.date.localeCompare(b.date));
  const available = measureEntries.filter(([key]) => entries.some(entry => entry[key] != null));
  const metric = available.find(([key]) => key === goalMeasure)?.[0] || available[0]?.[0];
  const graphs = goalTab && metric ? choices('goal-measure', Object.fromEntries(available), metric, 'Medida corporal')
    + lineChart('body', model.MEASURES[metric], 'cm', entries.map(row => ({ date:row.date, value:row[metric] })), true) : '';
  return `<section class="panel trend body-measures">
    <div class="section-head"><h2>Medidas corporais</h2>
      ${readOnly ? '' : action('Registrar medidas', 'add-measures', { style: 'primary', iconName: 'plus' })}</div>
    ${entries.length ? `${graphs || '<div class="metrics">' + measureEntries.map(([key, label]) => measureMetric(entries, key, label)).join('') + '</div>'}
      <details class="measurements"><summary>Histórico de medidas (${entries.length})</summary>
        ${entries.reverse().map(entry => `<div class="measure-row">
          <div><strong>${shortDate(entry.date)}</strong><p class="muted">${measureEntries.filter(([key]) => entry[key] != null)
            .map(([key, label]) => label + ' ' + number.format(entry[key]) + ' cm').join(' · ')}</p></div>
          ${readOnly ? '' : glyph('edit', 'Editar medidas de ' + shortDate(entry.date), 'edit-measures', 'data-date="' + entry.date + '"')}
        </div>`).join('')}
      </details>` : '<p class="muted">Acompanhe as circunferências do abdômen, quadril, braço e coxa em centímetros.</p>'}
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
  let minutes = null;
  let abs = null;
  for (const entry of entries) {
    const key = monthKey(new Date(entry.finished));
    byMonth.set(key, (byMonth.get(key) || 0) + 1);
    logs += model.counts(entry).logged;
    if (entry.warmup) minutes = (minutes ?? 0) + entry.warmup.minutes;
    if (entry.abs?.done != null) abs = (abs ?? 0) + entry.abs.done;
  }
  const values = months.map(date => byMonth.get(monthKey(date)) || 0);
  const max = Math.max(1, ...values);
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'short' });
  return `<section class="panel trend"><h2>Frequência de treino</h2>
    <div class="metrics"><div><span>Treinos acumulados</span><strong>${entries.length}</strong></div>
    <div><span>Séries registradas</span><strong>${logs}</strong></div>
    <div><span>Aquecimento</span><strong>${minutes === null ? '—' : number.format(minutes) + ' min'}</strong></div>
    <div><span>Abdominais feitos</span><strong>${abs === null ? '—' : number.format(abs)}</strong></div></div>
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
  const body = selected?.unit === 'body';
  const loads = trend.map(entry => ({ date: model.dateInputValue(entry.time), at: entry.time,
    value: Math.max(...entry.sets.map(set => body ? set.reps : set.weight)) }));
  const other = sharedProfile();
  return `<div class="section-head history-head intro"><div><h1>Evolução<span>.</span></h1><p>Histórico de ${esc(person.name)}${readOnly ? ' · somente leitura' : ''}</p></div>
    <div class="button-row">${readOnly ? action('Minha evolução', 'own-evolution', { iconName: 'back' })
      : action('Gerar PDF', 'report', { style: 'primary', iconName: 'download' })
        + (other === null ? '' : action('Consultar ' + state.profiles[other].name, 'shared-evolution', { iconName: 'duo' }))
        + action('Compartilhamento', 'sharing', { iconName: 'settings' })}</div></div>
    ${weightPanel(person, readOnly)}
    ${measurementsPanel(person, readOnly)}
    ${activityPanel(entries)}
    <div class="chart-spacer"></div>
    <div class="history-grid"><section class="panel records"><h2>Sessões registradas</h2>
      ${entries.length ? entries.map((entry, i) => '<button type="button" class="exercise-row" data-action="history-detail" data-index="' + i + '"><span class="item-number">' + esc(entry.key) + '</span><span class="row-name"><strong>' + esc(entry.name) + '</strong><small>' + formatDay.format(entry.finished) + '</small></span><span class="row-meta">' + Math.max(1, Math.round((entry.finished - entry.started) / 60000)) + ' min</span>' + icon('chevron') + '</button>').join('')
      : '<div class="blank">As sessões aparecem aqui após o primeiro treino concluído.</div>'}
    </section><aside>${monthView(entries)}</aside></div>
    ${selected ? `<section class="panel trend"><div class="section-head"><h2>Carga por exercício</h2>
        <label><span class="visually-hidden">Exercício</span><select id="history-exercise">${[...options].map(([key, item]) => '<option value="' + esc(key) + '"' + (item === selected ? ' selected' : '') + '>' + esc(item.name + (item.equipment ? ' · ' + item.equipment : '') + ' · ' + model.UNITS[item.unit]) + '</option>').join('')}</select></label></div>
        <p class="muted">${esc(model.UNITS[selected.unit])}</p>
        ${lineChart('load', body ? 'Maior série por sessão' : 'Maior carga por sessão', body ? 'rep.' : 'kg', loads)}
        <details class="last-results"><summary>Todas as sessões deste exercício (${trend.length})</summary>${trend.slice().reverse().map(entry => '<div><strong>' + formatDay.format(entry.time) + '</strong><span>' + entry.sets.map(set => number.format(set.weight) + ' kg × ' + set.reps).join(' · ') + '</span></div>').join('')}</details>
      </section>` : ''}`;
}

function render() {
  charts.clear();
  document.documentElement.dataset.profile = state.active;
  document.querySelector('#navigation').innerHTML = [
    ['train', 'Treinar', 'dumbbell'], ['plans', 'Fichas', 'list'], ['history', 'Evolução', 'chart'], ['goal', 'Meta', 'target']
  ].map(([id, label, symbol]) => '<button type="button" data-action="navigate" data-tab="' + id + '"'
    + (tab === id ? ' aria-current="page"' : '') + '>' + icon(symbol) + '<span>' + label + '</span></button>').join('');
  const profileControl = document.querySelector('#profile-control');
  profileControl.innerHTML = '<button type="button" class="profile-btn" data-action="profiles" aria-haspopup="dialog">'
    + avatar(profile(), state.active) + '<span>' + esc(profile().name) + '</span>' + icon('down') + '</button>';
  const unlocked = canUseProfile(state.active);
  profileControl.hidden = !unlocked;
  document.querySelector('#navigation').hidden = !unlocked;
  document.querySelector('.footer button').hidden = !unlocked;
  if (!unlocked) {
    main.innerHTML = '<section class="panel lock-screen"><h1>Escolha seu perfil</h1><div class="profile-choices">'
      + state.profiles.map((person, index) => '<button type="button" class="profile-choice" data-action="profile-switch" data-index="' + index + '">'
        + avatar(person, index) + '<span>' + esc(person.name) + '</span></button>').join('')
      + '</div></section>';
    return;
  }
  main.innerHTML = tab === 'plans' ? plansView() : tab === 'history' ? historyView() : tab === 'goal' ? goalView() :
    profile().session ? sessionView(profile().session) : (state.duo ? duoStrip() : '') + home();
  connectionStatus();
  refreshTimers();
  fitSession();
}

function profilesDialog() {
  const other = sharedProfile();
  openDialog('Perfis', '<div class="profile-list">' + state.profiles.map((person, i) =>
    '<div class="profile-line"><button type="button" class="text-btn person-name" data-action="profile-switch" data-index="' + i + '">'
    + avatar(person, i) + '<span>' + esc(person.name) + '</span>'
    + (state.active === i ? icon('check') : '') + '</button>'
    + (canUseProfile(i) ? glyph('edit', 'Editar ' + person.name, 'edit-profile', 'data-index="' + i + '"') : '') + '</div>').join('')
    + '</div><div class="button-row">' + action(state.duo ? 'Gerenciar dupla' : 'Dupla e Juntinhos', 'duo', { iconName: 'duo' })
    + (canUseProfile(state.active) ? action('Dados e preferências', 'settings', { iconName: 'settings' }) : '')
    + (other === null ? '' : action('Consultar ' + state.profiles[other].name, 'shared-evolution', { iconName: 'duo' }))
    + (canUseProfile(state.active) ? action('Sair da minha conta', 'logout') : '') + '</div>');
}

function sharingDialog() {
  if (!canUseProfile(state.active)) return;
  const shared = state.profileAccess.shared[state.active];
  openDialog('Compartilhar minha evolução', '<p>Permita que o outro perfil consulte seu peso, medidas corporais, meta, sessões e gráficos neste aparelho.</p>'
    + '<p class="muted">' + (shared ? 'Compartilhamento ativado.' : 'Compartilhamento desativado.') + '</p>'
    + action(shared ? 'Desativar compartilhamento' : 'Permitir consulta', 'sharing-toggle', { style: 'primary' }));
}

function duoDialog() {
  const plans = model.jointPlans(state, previewIndex);
  const running = state.profiles.some(person => person.session);
  openDialog('Treinar juntos', `<p>Usem um celular. Cada perfil tem suas cargas, séries e pausas. Cada pessoa finaliza seu treino.</p>
    <div class="setup-rows mode-choices">
      <div><h3>Dupla</h3><p>Iniciem cada ficha separadamente. Toquem nas figurinhas para mudar de pessoa quando quiserem.</p>
        ${action(state.duo && !state.together ? 'Continuar em Dupla' : 'Ativar Dupla', 'duo-on', { style: 'secondary full' })}</div>
      <div><h3>Juntinhos</h3><p>Nas fichas ABC, os exercícios em comum vêm primeiro, em <strong class="joint-label">lilás</strong>. O app troca a vez a cada série no mesmo exercício. Nos individuais, usem as figurinhas.</p>
        ${plans ? action((running ? 'Revezar' : 'Iniciar os dois') + ' · Treino ' + plans[0].key, 'together', { style: 'primary full', iconName: 'duo' })
        : '<p class="muted">Para revezar, é preciso ter exercícios em comum na mesma ficha ABC. Se já iniciaram fichas diferentes, usem Dupla até terminar.</p>'}</div>
    </div>
    ${state.duo ? action('Voltar ao modo individual', 'duo-off', { style: 'ghost full' }) : ''}`);
}

function chooseMode(mode) {
  if (!save(data => {
    if (mode === 'together') {
      if (!model.beginTogether(data, previewIndex)) throw new Error('Plans changed');
    } else {
      data.duo = mode === 'duo';
      data.together = false;
    }
  })) return;
  if (mode === 'together') {
    previewIndex = null;
    unlockAudio();
  }
  handedOverBy = null;
  closeDialog();
  switchTab('train');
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
    + photoInput('Foto do perfil', person.photo, 'Voltar à figurinha padrão')
    + action('Salvar perfil', 'submit', { style: 'primary', type: 'submit' }) + '</form>');
}

function measuresForm(date = model.dateInputValue()) {
  const entry = profile().measurements?.find(row => row.date === date);
  const today = model.dateInputValue();
  openDialog(entry ? 'Editar medidas' : 'Registrar medidas', `
    <form class="edit-form" data-form="measures" data-date="${entry?.date || ''}">
      ${input('Data', 'date', date, 'type="date" required min="1900-01-01" max="' + today + '"')}
      <p class="muted">Preencha as circunferências que mediu em centímetros. Para comparar, use sempre o mesmo lado do corpo e o mesmo ponto.</p>
      <div class="measure-fields">${measureEntries.map(([key, label]) =>
        input(label + ' (cm)', key, entry?.[key] != null ? number.format(entry[key]) : '',
          'inputmode="decimal" maxlength="6" placeholder="—"')).join('')}</div>
      ${entry ? '<small class="muted">Ao salvar, os campos apagados serão removidos deste registro.</small>' : ''}
      <div class="button-row">
        ${action('Salvar medidas', 'submit', { style: 'primary', type: 'submit' })}
        ${entry ? action('Nova data', 'new-measures') + action('Excluir registro', 'delete-measures', {
          style: 'danger', data: 'data-date="' + entry.date + '"' }) : ''}
      </div>
    </form>`);
}

function reportForm() {
  const person = profile();
  const today = model.dateInputValue();
  const first = [...(person.weights || []), ...(person.measurements || []), ...person.history.map(entry =>
    ({ date: model.dateInputValue(entry.finished) }))].reduce((day, row) => row.date < day ? row.date : day, today);
  const limits = 'type="date" required min="1900-01-01" max="' + today + '"';
  openDialog('Relatório em PDF', `<form class="edit-form report-form" data-form="report" data-first="${first}">
    <p><strong>${esc(person.name)}</strong> · Saúde e treino</p>
    <div class="button-row">${[[30, '30 dias'], [90, '90 dias'], [0, 'Tudo']].map(([days, label]) =>
      action(label, 'report-period', { data: 'data-days="' + days + '"' })).join('')}</div>
    ${input('Data inicial', 'from', tab === 'goal' && goalDays ? graphStart() : first, limits)}
    ${input('Data final', 'to', today, limits)}
    <p class="report-count" role="status"></p>
    <p class="muted">Inclui as duas datas. O PDF é criado neste aparelho com o peso, as medidas e os treinos finalizados desse perfil.</p>
    ${action('Baixar PDF', 'submit', { style: 'primary full', type: 'submit', iconName: 'download' })}
  </form>`);
  updateReportForm(dialog.querySelector('form'));
}

function updateReportForm(form) {
  const from = form.elements.from.value;
  const to = form.elements.to.value;
  const person = profile();
  const inRange = date => date >= from && date <= to;
  const count = (entries, singular, plural) => entries.length + ' ' + (entries.length === 1 ? singular : plural);
  const weights = (person.weights || []).filter(entry => inRange(entry.date));
  const measures = (person.measurements || []).filter(entry => inRange(entry.date));
  const sessions = person.history.filter(entry => inRange(model.dateInputValue(entry.finished)));
  const empty = !(weights.length || measures.length || sessions.length);
  const error = !model.validWeightDate(from) || !model.validWeightDate(to) ? 'Preencha as duas datas.'
    : from > to ? 'A data inicial deve ser anterior ou igual à final.'
    : to > model.dateInputValue() ? 'Escolha um período até hoje.'
    : empty ? 'Nenhum registro nesse período. Escolha outras datas.' : '';
  form.querySelector('.report-count').textContent = error || [count(weights, 'pesagem', 'pesagens'),
    count(measures, 'dia com medidas', 'dias com medidas'), count(sessions, 'treino', 'treinos')].join(' · ');
  form.querySelector('[type="submit"]').disabled = Boolean(error);
  return !error;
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
  const { weightGoal: goal, heightCm } = profile();
  openDialog('Meta e altura', '<form class="edit-form" data-form="goal">'
    + input('Meta de peso em kg', 'kg', goal ? number.format(goal) : '',
      'inputmode="decimal" maxlength="7" placeholder="Ex. 70,5"')
    + input('Altura em metros', 'height', heightCm ? heightText(heightCm).split(' ')[0] : '',
      'inputmode="decimal" maxlength="5" placeholder="Ex. 1,68"')
    + '<div class="button-row">' + action('Salvar', 'submit', { style: 'primary', type: 'submit' })
    + (goal ? action('Remover meta', 'goal-remove') : '') + '</div></form>');
}

let pendingMeasurements;
function previewMeasurements(value, install = false) {
  try {
    pendingMeasurements = model.readMeasurements(value);
  } catch {
    pendingMeasurements = null;
    toast('Não foi possível ler as medidas. Confira o link e a data do aparelho.');
    return;
  }
  pendingMeasurements.install = install;
  const { date, profiles } = pendingMeasurements;
  const single = profiles.length === 1;
  const rows = profiles.map(entry => {
    const index = state.profileAccess.codes.indexOf(entry.code);
    const person = state.profiles[index];
    return `<div class="side-title">${avatar(person, index)}<div><strong>${esc(person.name)}</strong>
      <p>${heightText(entry.heightCm)} · ${weightText(entry.kg)} · meta de ${weightText(entry.weightGoal)}</p></div></div>`;
  }).join('');
  openDialog(single ? 'Seu perfil no BohMalhar' : 'Peso, altura e meta dos dois', `<p>Pesagem de ${formatDay.format(new Date(date + 'T12:00:00'))}</p>
    <div class="setup-rows">${rows}</div>
    <p class="muted">Os dados já salvos ficam como estão. Você pode editar os valores na aba Meta.</p>
    ${install ? '<p>Para instalar no Android, abra o link original no Chrome.</p>' : ''}
    ${action(single ? 'Salvar e entrar' : 'Salvar neste aparelho', 'setup-confirm', { style: 'primary full', iconName: 'check' })}`);
}

function openMeasurementLink() {
  const url = new URL(location.href);
  const install = url.searchParams.has('instalar');
  const value = url.hash.startsWith('#medidas=') ? url.hash : '';
  if (!install && !value) return;
  url.searchParams.delete('instalar');
  history.replaceState(null, '', url.pathname + url.search);
  if (value) previewMeasurements(value, install);
  else androidInstallDialog();
}

function androidInstallDialog() {
  if (matchMedia('(display-mode: standalone)').matches) return;
  openDialog('BohMalhar no Android', `<section class="install-steps">
    ${action('Instalar BohMalhar', 'install', { style: 'primary full', data: installPrompt ? '' : 'hidden' })}
    <p>No Chrome, toque em <strong>⋮</strong>, depois em <strong>Instalar e criar atalho</strong> e em <strong>Instalar</strong>.</p>
    <p>Se o app já estiver instalado, feche a versão antiga e abra o BohMalhar novamente. Mantenha os dados do navegador para preservar os treinos.</p>
    ${action('Continuar no app', 'close', { style: 'secondary full' })}
  </section>`);
}

function settingsDialog() {
  openDialog('Dados e preferências', `<form data-form="settings" class="edit-form">
    <fieldset><legend>Alertas de descanso</legend>
    ${[['sound', 'Som'], ['vibrate', 'Vibração, quando disponível'], ['notification', 'Notificação, quando disponível']].map(([key, label]) =>
      '<label class="check"><input type="checkbox" name="' + key + '"' + (state.alerts[key] ? ' checked' : '') + '> ' + label + '</label>').join('')}
    <p class="muted">Os alertas dependem do navegador enquanto o app está em uso.</p></fieldset>
    ${action('Salvar preferências', 'submit', { style: 'primary', type: 'submit' })}</form>
    <section class="backup"><h3>Cópia de segurança</h3><p>Exporte os dados do perfil atual. Para transferir a outro aparelho, restaure o arquivo lá.</p>
      <div class="button-row">${action('Exportar dados', 'export')} ${action('Restaurar backup', 'import')}</div>
      <input id="backup-file" type="file" accept=".json,application/json" hidden>
    </section>
    <section class="backup">${action('Compartilhamento', 'sharing')}</section>
    ${installPrompt ? '<section class="backup">' + action('Instalar no aparelho', 'install') + '</section>' : ''}`);
}

function considerFinish(extrasOnly = false) {
  const session = profile().session;
  const info = model.counts(session);
  if (!info.logged && !model.hasExtras(session) && !extrasOnly) {
    openDialog('Cancelar sessão?', '<p>Esta sessão está sem séries registradas.</p>'
      + '<div class="button-row">' + action('Cancelar sessão', 'cancel-session', { style: 'danger' })
      + action('Registrar só aquecimento ou abdominais', 'finish-extras') + '</div>');
    return;
  }
  const pending = session.items.filter(item => item.logs.length < item.sets);
  const summary = info.logged && pending.length ? '<details class="incomplete"><summary>Exercícios incompletos (' + pending.length + ')</summary><ul class="pending-list">'
    + pending.map(item => '<li>' + esc(item.name) + ' · ' + item.logs.length + '/' + item.sets
      + (item.skipped ? ' (pulado)' : '') + '</li>').join('') + '</ul></details>' : '';
  openDialog('Finalizar treino?', '<p>' + esc(profile().name) + ' · '
    + (info.logged ? info.logged + ' de ' + info.total + ' séries registradas.' : 'Sem séries. Sua próxima ficha será mantida.') + '</p>'
    + summary + trainingForm(true)
    + (!info.logged && model.hasExtras(session) ? action('Descartar sessão', 'discard-extras', { style:'ghost full' }) : ''));
}

function historyDetail(index) {
  const entry = historyProfile().history[index];
  if (!entry) return;
  const minutes = Math.max(1, Math.round((entry.finished - entry.started) / 60000));
  const warmup = entry.warmup ? model.WARMUPS[entry.warmup.type] + (entry.warmup.type === 'none' ? '' : ' · ' + entry.warmup.minutes + ' min') : 'Sem registro';
  const abs = entry.abs?.done == null ? 'Sem registro' : entry.abs.done + ' feitos';
  openDialog(entry.name, '<p>' + formatDay.format(entry.finished) + ' · ' + minutes + ' min'
    + (entry.durationMinutes ? ' · ' + entry.durationMinutes + ' min previstos' : '') + '</p><div class="history-details">'
    + '<div><p><strong>Aquecimento</strong> · ' + warmup + '</p><p><strong>Abdominais</strong> · ' + abs
    + (entry.abs?.target == null ? '' : ' · meta de ' + entry.abs.target) + '</p></div>'
    + entry.items.map(item => '<section><h3>' + esc(item.name) + '</h3><p class="muted">'
      + esc([item.equipment, model.UNITS[item.unit]].filter(Boolean).join(' · ')) + '</p><p>'
      + (item.logs.length ? item.logs.map(set => number.format(set.weight) + ' kg × ' + set.reps).join(' · ') : 'Sem séries')
      + (item.skipped ? ' · Pulado' : '') + '</p>'
      + (item.setup ? '<p>Ajuste · ' + esc(item.setup) + '</p>' : '')
      + (item.notes ? '<p>' + esc(item.notes) + '</p>' : '') + '</section>').join('') + '</div>');
}

function actionSession(change, { reset = true, message = '', log = false } = {}) {
  const id = profile().session?.id;
  const previous = state.active;
  const item = model.current(profile().session);
  if (!id || !save((data, person) => {
    if (person.session?.id !== id || model.current(person.session)?.runId !== item?.runId
      || model.current(person.session)?.logs.length !== item?.logs.length) throw new Error('Session changed');
    change(person.session, person, data);
    if (!person.session) {
      data.together = false;
      returnToIndividual(data);
    }
  })) return false;
  if (reset) handedOverBy = log && previous !== state.active ? previous : null;
  if (reset && item) drafts.delete(item.runId);
  if (!profile().session) drafts.clear();
  closeDialog();
  render();
  if (profile().session && (reset || model.current(profile().session)?.runId !== item?.runId)) {
    const card = document.querySelector('.session-card');
    document.querySelector('#current-title').focus({ preventScroll: true });
    if (previous !== state.active || (log && matchMedia('(max-width: 760px)').matches)) window.scrollTo(0, 0);
    else if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
  }
  if (message) toast(message);
  return true;
}

function exportBackup() {
  if (!canUseProfile(state.active)) return;
  const payload = { kind: 'bohmalhar-profile', version: 1,
    login: state.profileAccess.codes[state.active], data: profile() };
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  downloadFile(blob, 'bohmalhar-backup-' + new Date().toISOString().slice(0, 10) + '.json');
  toast('Backup exportado.');
}

function downloadFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function step(button) {
  const field = document.getElementById(button.dataset.field);
  field.setCustomValidity('');
  const increment = field.id === 'weight' ? model.current(profile().session).step : 1;
  const current = parseField(field.value) || 0;
  const value = Math.max(field.id === 'weight' ? 0 : 1,
    Math.min(Number(field.dataset.max), Math.round((current + increment * Number(button.dataset.direction)) * 100) / 100));
  field.value = String(value).replace('.', ',');
  currentDraft()[field.id] = field.value;
}

const handlers = {
  navigate: button => switchTab(button.dataset.tab),
  profiles: profilesDialog,
  'profile-switch': (_, index) => setProfile(index),
  'edit-profile': (_, index) => { if (canUseProfile(index)) profileForm(index); },
  logout: () => {
    if (!save(data => {
      data.profileAccess.remembered = data.profileAccess.remembered.filter(index => index !== data.active);
      data.together = data.duo = false;
    })) return;
    previewIndex = planIndex = null;
    drafts.clear();
    closeDialog();
    switchTab('train');
  },
  sharing: sharingDialog,
  'sharing-toggle': () => {
    if (!save(data => { data.profileAccess.shared[data.active] = !data.profileAccess.shared[data.active]; })) return;
    closeDialog();
    render();
    toast(state.profileAccess.shared[state.active]
      ? 'Sua evolução foi compartilhada neste aparelho.' : 'Compartilhamento desativado.');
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
  guide: trainingGuide,
  together: () => chooseMode('together'),
  'duo-on': () => chooseMode('duo'),
  'duo-off': () => chooseMode('solo'),
  'choose-plan': () => openDialog('Escolher ficha', '<div class="choice-list">' + profile().plans.map((plan, i) =>
    action((plan.program === 'abc-v1' ? 'Treino ' : 'Anterior ') + plan.key + ' · ' + plan.name, 'choose-plan-index', { data: 'data-index="' + i + '"' })).join('') + '</div>'),
  'choose-plan-index': (_, index) => { previewIndex = index; closeDialog(); render(); },
  start: () => {
    const id = selectedPlan().id;
    if (save((_, person) => {
      const plan = person.plans.find(entry => entry.id === id);
      if (plan) model.start(person, plan);
    })) {
      drafts.clear();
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
  'show-sequence': () => {
    const title = document.querySelector('#sequence-title');
    title.focus({ preventScroll: true });
    title.closest('.sequence').scrollIntoView({ block: 'nearest' });
  },
  jump: (_, index) => {
    const target = profile().session.items[index];
    if (!target || !model.isPending(target)) return;
    actionSession(session => {
      const next = session.items.find(item => item.runId === target.runId);
      if (next && model.isPending(next)) session.current = next.runId;
    }, { reset: false });
  },
  'session-details': (_, index) => {
    const item = profile().session.items[index];
    const logged = item.logs.map((entry, i) => 'Série ' + (i + 1) + ' · ' + number.format(entry.weight) + ' kg × ' + entry.reps);
    openDialog(item.name, (logged.length ? '<p>' + logged.join('<br>') + '</p>' : '') + settingText(item));
  },
  'current-details': () => {
    const item = model.current(profile().session);
    const more = document.querySelector('.session-grid.trim')
      ? exerciseOptions(item) + setHistory(item, model.previous(profile(), item, item.logs.length)) : '';
    openDialog(item.name, more + settingText(item));
  },
  'edit-set': button => {
    const form = button.form;
    form.classList.toggle('editing');
    updateQuickSet(form);
    if (form.classList.contains('editing') && !form.elements.weight.value) form.elements.weight.focus();
  },
  later: () => {
    const shared = model.sharedItems(state).has(model.current(profile().session)?.runId);
    actionSession(session => model.later(session), { message: shared
      ? 'Adiado só para ' + profile().name + '. Adie no outro perfil para continuarem juntos.' : 'Exercício movido para o fim.' });
  },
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
  'undo-handover': () => {
    const previous = handedOverBy;
    if (previous !== 1 - state.active) return;
    const last = state.profiles[previous].session;
    actionSession((_, person, data) => {
      const partner = data.profiles[previous].session;
      if (!data.together || partner?.id !== last?.id || partner?.undo?.kind !== 'set'
        || partner.undo.at !== last.undo.at) throw new Error('Session changed');
      model.undo(partner);
      data.active = previous;
    }, { message: 'Série desfeita.' });
  },
  extend: () => { actionSession(session => { session.until = Math.max(Date.now(), session.until) + 15000; }, { reset: false }); },
  'stop-rest': () => { actionSession(session => { session.until = 0; }, { reset: false }); },
  finish: () => considerFinish(),
  'finish-extras': () => considerFinish(true),
  'discard-extras': () => openDialog('Descartar esta sessão?', '<p>Os registros de hoje desta sessão serão perdidos.</p>'
    + '<div class="button-row">' + action('Voltar', 'finish') + action('Descartar sessão', 'cancel-session', { style: 'danger' }) + '</div>'),
  'cancel-session': () => {
    actionSession((session, person) => { if (!model.counts(session).logged) person.session = null; },
      { message: 'Sessão cancelada.' });
  },
  calendar: button => {
    calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + Number(button.dataset.direction), 1);
    render();
  },
  'history-detail': (_, index) => historyDetail(index),
  'goal-period': button => { goalDays = Number(button.dataset.key) || 0; refreshGraphs(button); },
  'goal-measure': button => { goalMeasure = button.dataset.key; refreshGraphs(button); },
  'goal-training': button => { goalTraining = button.dataset.key; refreshGraphs(button); },
  'chart-step': button => {
    const box = button.closest('[data-chart]');
    const id = box.dataset.chart;
    const chart = charts.get(id);
    const direction = Number(button.dataset.direction);
    chart.index = Math.max(0, Math.min(chart.rows.length - 1, chart.index + direction));
    box.innerHTML = graphContent(id);
    const next = box.querySelector('[data-direction="' + direction + '"]:enabled') || box.querySelector('button:enabled');
    next?.focus({preventScroll:true});
  },
  'add-measures': () => measuresForm(),
  'new-measures': () => measuresForm(''),
  'edit-measures': button => measuresForm(button.dataset.date),
  'delete-measures': button => openDialog('Excluir as medidas de ' + shortDate(button.dataset.date) + '?',
    '<p>O peso e os treinos desse dia serão preservados.</p><div class="button-row">'
    + action('Cancelar', 'close') + action('Excluir medidas', 'confirm-delete-measures',
      { style: 'danger', data: 'data-date="' + button.dataset.date + '"' }) + '</div>'),
  'confirm-delete-measures': button => {
    if (save((_, person) => { person.measurements = person.measurements.filter(row => row.date !== button.dataset.date); })) {
      closeDialog();
      render();
      toast('Medidas excluídas.');
    }
  },
  report: reportForm,
  'report-period': button => {
    const form = button.form;
    const days = Number(button.dataset.days);
    const first = new Date();
    first.setDate(first.getDate() - days + 1);
    form.elements.from.value = days ? model.dateInputValue(first) : form.dataset.first;
    form.elements.to.value = model.dateInputValue();
    updateReportForm(form);
  },
  'add-weight': () => weightForm(),
  'edit-weight': button => weightForm(button.dataset.date),
  'weight-goal': weightGoalForm,
  'setup-paste': () => openDialog('Importar dados iniciais',
    '<p>Se recebeu um link de configuração do BohMalhar, cole aqui para conferir o peso, a altura e a meta antes de salvar.</p>'
    + '<p class="muted">O link contém esses valores e não sincroniza o histórico. Se já preencheu os dados, pode pular esta etapa.</p>'
    + '<form class="edit-form" data-form="setup">'
    + input('Link de configuração', 'link', '', 'required autocomplete="off" autocapitalize="off" maxlength="300"')
    + action('Conferir dados', 'submit', { type: 'submit', style: 'primary' }) + '</form>'),
  'setup-confirm': () => {
    if (!pendingMeasurements) return;
    const { install, profiles } = pendingMeasurements;
    if (!save(data => {
      model.applyMeasurements(data, pendingMeasurements);
      if (profiles.length === 1) rememberProfile(data, data.profileAccess.codes.indexOf(profiles[0].code));
    })) return;
    pendingMeasurements = null;
    drafts.clear();
    planIndex = previewIndex = null;
    closeDialog();
    switchTab(install || !canUseProfile(state.active) ? 'train' : 'goal');
    if (install) androidInstallDialog();
    else toast('Dados iniciais salvos neste aparelho. Confira a aba Meta.');
  },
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
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = null;
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') closeDialog();
      else if (dialog.open) dialog.querySelector('[data-action="install"]')?.remove();
    } catch {
      toast('Use a opção de instalar no menu do navegador.');
    }
  }
};

let pendingBackup;
async function readBackup(file) {
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('Large file');
    const data = JSON.parse(await file.text());
    const index = state.active;
    const code = state.profileAccess.codes[index];
    let imported;
    if (model.validBackup(data)) {
      const codes = data.profileAccess?.codes || inferProfileCodes(data.profiles);
      imported = data.profiles[codes.indexOf(code)];
    } else if (data?.kind === 'bohmalhar-profile' && data.version === 1 && typeof data.login === 'string') {
      const legacyLogin = state.profileAccess.legacyLogins[index];
      if (data.login === legacyLogin || await codeFromLegacyLogin(data.login) === code) imported = data.data;
    }
    const next = structuredClone(state);
    next.profiles[index] = imported;
    if (!model.validBackup(next)) throw new Error('Invalid backup');
    if (state.active !== index || !canUseProfile(index)) return;
    pendingBackup = { index, imported };
    openDialog('Restaurar a cópia de segurança?', '<p>Os dados do perfil atual neste navegador serão substituídos pelos dados do arquivo.</p>'
      + '<div class="button-row">' + action('Restaurar dados', 'restore-confirm', { style: 'danger' })
      + action('Exportar dados atuais', 'export') + '</div>');
  } catch { toast('Arquivo inválido ou incompatível com esta versão da BohMalhar.'); }
}
handlers['restore-confirm'] = () => {
  if (!pendingBackup) return;
  const { index, imported } = pendingBackup;
  if (!save(data => {
    if (data.active !== index || !data.profileAccess.remembered.includes(index)) throw new Error('Profile changed');
    data.profiles[index] = imported;
    setDefaultProfileNames(data);
    data.together = false;
    returnToIndividual(data);
    model.addTrainingPlans(data);
  })) return;
  pendingBackup = null;
  planIndex = previewIndex = null;
  historyKey = '';
  drafts.clear();
  announced.clear();
  closeDialog();
  switchTab('train');
  toast('Backup restaurado.');
};

document.addEventListener('click', event => {
  const plot = event.target.closest('.plot');
  if (plot) {
    const box = plot.closest('[data-chart]');
    const chart = charts.get(box.dataset.chart);
    const bounds = plot.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * 100 / bounds.width;
    chart.index = chart.rows.reduce((best, row, i) =>
      Math.abs(row.x - x) < Math.abs(chart.rows[best].x - x) ? i : best, 0);
    box.innerHTML = graphContent(box.dataset.chart);
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button || button.type === 'submit' || button.disabled) return;
  if (!canUseProfile(state.active) && !['profiles', 'profile-switch', 'close', 'setup-confirm', 'install'].includes(button.dataset.action)) return;
  handlers[button.dataset.action]?.(button, Number(button.dataset.index));
});
document.querySelector('#brand').addEventListener('click', () => switchTab('train'));
document.addEventListener('change', event => {
  if (event.target.name === 'warmupType') {
    const minutes = event.target.form.elements.warmupMinutes;
    if (minutes) {
      if (minutes.disabled || !event.target.value) minutes.value = '';
      minutes.disabled = event.target.value === 'none';
      if (minutes.disabled) minutes.value = '0';
    }
  }
  if (event.target.id === 'history-exercise') {
    historyKey = event.target.value;
    render();
    document.querySelector('#history-exercise')?.focus();
  }
  if (event.target.id === 'backup-file' && event.target.files[0]) readBackup(event.target.files[0]);
});
document.addEventListener('input', event => {
  if (event.target.form?.dataset.form === 'report') updateReportForm(event.target.form);
  if (event.target.form?.id === 'log-form') {
    event.target.setCustomValidity('');
    currentDraft()[event.target.name] = event.target.value;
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
  if (!canUseProfile(state.active)) return;
  const field = name => String(data.get(name) ?? '').trim();
  if (kind === 'training' || kind === 'finish') {
    saveTraining(form, field);
    return;
  }
  if (kind === 'setup') {
    previewMeasurements(field('link'));
    return;
  }
  if (kind === 'report') {
    if (!updateReportForm(form)) return;
    try {
      const from = field('from');
      const to = field('to');
      const pdf = createReport(profile(), from, to);
      downloadFile(pdf, 'BohMalhar-' + state.profileAccess.codes[state.active] + '-' + from + '-' + to + '.pdf');
      closeDialog();
      toast('PDF gerado. Confira os downloads do navegador.');
    } catch {
      toast('Não foi possível gerar o PDF. Tente um período menor.');
    }
    return;
  }
  if (kind === 'measures') {
    const date = field('date');
    const original = form.dataset.date;
    if (!model.validWeightDate(date) || date > model.dateInputValue()) return toast('Informe uma data válida até hoje.');
    if (date !== original && profile().measurements?.some(row => row.date === date)) {
      return toast('Já há medidas nesse dia. Edite o registro no histórico ou escolha outra data.');
    }
    const values = {};
    for (const [key, label] of measureEntries) {
      if (!field(key)) continue;
      const value = parseField(field(key));
      if (!(value >= 1 && value <= 400)) {
        form.elements[key].focus();
        return toast(label + ' deve ter de 1 a 400 cm, com até duas casas decimais.');
      }
      values[key] = value;
    }
    if (!Object.keys(values).length) return toast('Preencha pelo menos uma medida.');
    if (save((_, person) => {
      if (!model.setMeasurements(person, date, values, original)) throw new Error('Invalid measurements');
    })) {
      closeDialog();
      render();
      toast('Medidas salvas.');
    }
    return;
  }
  if (kind === 'weight' || kind === 'goal') {
    const kg = kind === 'goal' && !field('kg') ? null : parseField(field('kg'));
    const height = field('height') ? parseField(field('height')) : null;
    const heightCm = height === null ? null : height >= 50 ? height : Math.round(height * 100);
    const date = field('date');
    if (kg !== null && !(kg >= 1 && kg <= 650)) {
      toast('Informe um peso de 1 a 650 kg.');
      return;
    }
    if (kind === 'goal' && heightCm !== null && !(Number.isInteger(heightCm) && heightCm >= 50 && heightCm <= 280)) {
      toast('Confira a altura em metros, por exemplo 1,68.');
      return;
    }
    if (kind === 'weight' && (!model.validWeightDate(date) || date > model.dateInputValue())) {
      toast('Informe uma data válida até hoje.');
      return;
    }
    if (kind === 'weight' && date !== form.dataset.date && profile().weights?.some(entry => entry.date === date)) {
      weightForm(date);
      toast('Já existe uma pesagem nesse dia. Edite o valor registrado para substituí-lo.');
      return;
    }
    if (save((_, person) => {
      if (kind === 'goal') {
        person.weightGoal = kg;
        person.heightCm = heightCm;
      }
      else {
        if (form.dataset.date && form.dataset.date !== date) {
          person.weights = person.weights.filter(entry => entry.date !== form.dataset.date);
        }
        model.addWeighIn(person, date, kg);
      }
    })) {
      closeDialog();
      render();
      toast(kind === 'goal' ? 'Meta e altura salvas.' : 'Peso registrado.');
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
    actionSession((session, person, data) => model.recordSet(data, weight, reps), { log: true });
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
  const budget = document.querySelector('.session-clock');
  if (budget && session) {
    const end = model.sessionEnd(profile());
    const value = clockText(end);
    const display = budget.querySelector('strong');
    if (display.textContent !== value) display.textContent = value;
    const expired = now >= end;
    if (budget.classList.contains('expired') !== expired) {
      budget.classList.toggle('expired', expired);
      budget.querySelector('span').textContent = expired ? 'Tempo!' : 'Restam';
    }
  }
  const caption = document.querySelector('#rest-caption');
  if (caption && session) {
    const text = restCaption(session);
    if (caption.textContent !== text) {
      caption.textContent = text;
      document.querySelector('#timer-actions').hidden = session.until <= now;
      fitSession();
    }
  }
}

function connectionStatus() {
  document.querySelector('#offline-status').textContent = !navigator.onLine
    ? 'Sem conexão · dados locais' : registration?.active ? 'Disponível offline · dados locais' : 'Dados salvos neste dispositivo';
}
window.addEventListener('online', connectionStatus);
window.addEventListener('offline', connectionStatus);
window.addEventListener('resize', fitSession);
document.fonts?.ready.then(fitSession);
document.addEventListener('visibilitychange', refreshTimers);
window.addEventListener('storage', event => {
  if (event.key !== STORAGE || !event.newValue) return;
  try {
    const data = JSON.parse(event.newValue);
    if (!model.validBackup(data)) return;
    data.profileAccess ||= state.profileAccess;
    setDefaultProfileNames(data);
    state = data;
    handedOverBy = null;
    if (!canUseProfile(state.active)) tab = 'train';
    previewIndex = planIndex = null;
    historyKey = '';
    if (viewedProfile !== sharedProfile()) viewedProfile = null;
    drafts.clear();
    closeDialog();
    render();
  } catch { /* Ignore invalid data from another tab. */ }
});
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  const button = dialog.querySelector('.install-steps [data-action="install"]');
  if (button) button.hidden = false;
});
window.addEventListener('appinstalled', () => {
  installPrompt = null;
  if (dialog.querySelector('.install-steps')) closeDialog();
  toast('BohMalhar instalado.');
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(result => {
    registration = result;
    connectionStatus();
  }).catch(() => {});
}
render();
openMeasurementLink();
window.addEventListener('hashchange', openMeasurementLink);
setInterval(refreshTimers, 400);


