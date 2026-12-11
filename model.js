import { validProfileAccess } from './profiles.js?v=6';
import { makeRoutines } from './routines.js?v=9';

const uid = () => globalThis.crypto?.randomUUID?.()
  || Date.now().toString(36) + Math.random().toString(36).slice(2);

export const UNITS = {
  machine: 'kg na máquina', dumbbell: 'kg por halter', bar: 'kg total da barra',
  added: 'kg adicionais', body: 'peso corporal'
};

export const MEASURES = { abdomen: 'Abdômen', hip: 'Quadril', arm: 'Braço', thigh: 'Coxa' };
export const WARMUPS = { bike: 'Bicicleta', treadmill: 'Esteira', none: 'Sem aquecimento' };

export const trainingPlan = profile => profile.training || {
  durationMinutes: 45, warmupType: '', absTarget: null
};

export const GEAR = {
  'bench-press': 'Banco de supino reto com barra e anilhas', dumbbells: 'Halteres',
  'pec-deck': 'Máquina peck deck', cable: 'Torre de polia', pulldown: 'Puxada na polia alta',
  'cable-row': 'Máquina de remada baixa', 'leg-press': 'Leg press inclinado',
  'leg-extension': 'Cadeira extensora', 'leg-curl': 'Mesa flexora', barbell: 'Barra e anilhas',
  'incline-bench': 'Banco inclinado e halteres', 'hip-thrust': 'Banco e barra para elevação pélvica',
  'calf-raise': 'Máquina de panturrilha em pé'
};

const STOCK_GEAR = {
  'supino reto': 'bench-press', 'supino inclinado': 'incline-bench', crucifixo: 'pec-deck',
  'tríceps na polia': 'cable', 'elevação lateral': 'dumbbells', 'puxada alta': 'pulldown',
  'remada baixa': 'cable-row', 'remada unilateral': 'dumbbells', 'rosca direta': 'barbell',
  'rosca martelo': 'dumbbells', 'leg press': 'leg-press', 'cadeira extensora': 'leg-extension',
  'mesa flexora': 'leg-curl', 'elevação pélvica': 'hip-thrust', 'panturrilha em pé': 'calf-raise'
};

export function referenceGear(item) {
  if (item.gear && item.gear !== 'auto') return Object.hasOwn(GEAR, item.gear) ? item.gear : '';
  if (item.swapGear) return '';
  const name = item.name.trim().toLocaleLowerCase('pt-BR');
  return (Object.hasOwn(STOCK_GEAR, name) && STOCK_GEAR[name])
    || ({ dumbbell: 'dumbbells', bar: 'barbell' })[item.unit] || '';
}

const workout = (key, name, exercises) => ({
  id: uid(), key, name,
  items: exercises.map(([name, equipment, unit, target, alternative]) => ({
    id: uid(), name, equipment, unit, target, alternative,
    sets: 3, rest: 75, step: unit === 'dumbbell' ? 1 : 2.5,
    setup: '', notes: '', demo: '', photo: ''
  }))
});

export function addTrainingPlans(data) {
  data.profiles.forEach((person, index) => {
    if (person.plans.some(plan => plan.program === 'abc-v1')) return;
    const plans = makeRoutines(data.profileAccess.codes[index], workout);
    const next = plans.findIndex(plan => plan.key === person.plans[person.next]?.key);
    person.plans.unshift(...plans);
    person.next = Math.max(0, next);
  });
}

export function initialState() {
  return {
    version: 1, active: 0, duo: false, alerts: { sound: false, vibrate: true, notification: false },
    profiles: [0, 1].map(index => ({
      name: 'Perfil ' + (index + 1), photo: '', plans: makeRoutines(index ? 'gui' : 'su', workout), next: 0, session: null, history: [],
      weights: [], measurements: [], weightGoal: null, heightCm: null
    }))
  };
}

export function newExercise() {
  return { id: uid(), name: '', equipment: '', unit: 'machine', target: '8–12', alternative: '',
    sets: 3, rest: 75, step: 2.5, setup: '', notes: '', demo: '', photo: '' };
}

export function duplicatePlans(plans) {
  return plans.map(plan => ({ ...plan, id: uid(), items: plan.items.map(item => ({
    ...item, id: uid(), setup: '', photo: ''
  })) }));
}

export const exerciseKey = item => [item.name, item.equipment, item.unit]
  .map(value => value.trim().toLocaleLowerCase('pt-BR')).join(' / ');

export const isPending = item => !item.skipped && item.logs.length < item.sets;
export const counts = session => session.items.reduce((result, item) => ({
  logged: result.logged + item.logs.length,
  total: result.total + item.sets,
  skipped: result.skipped + (item.skipped ? item.sets - item.logs.length : 0)
}), { logged: 0, total: 0, skipped: 0 });

export function current(session) {
  return session?.items.find(item => item.runId === session.current && isPending(item))
    || session?.items.find(isPending);
}

export function start(profile, plan) {
  if (profile.session || !plan.items.length) return;
  const items = plan.items.map(item => ({ ...item, runId: uid(), logs: [], skipped: false }));
  const { durationMinutes, warmupType, absTarget } = trainingPlan(profile);
  profile.session = { id: uid(), planId: plan.id, key: plan.key, name: plan.name,
    durationMinutes, warmupType, warmup: null, abs: absTarget === null ? null : { target: absTarget, done: null },
    started: Date.now(), until: 0, current: items[0].runId, items, undo: null, program: plan.program };
}

export const sessionEnd = profile => profile.session.started
  + (profile.session.durationMinutes ?? trainingPlan(profile).durationMinutes) * 60000;

export const hasExtras = session => session.warmup?.minutes > 0 || session.abs?.done > 0;

// Consume each occurrence once, using the first person's order for both.
function pairExercises(first, second) {
  const available = new Map();
  for (const item of second) {
    const key = exerciseKey(item);
    if (!available.has(key)) available.set(key, []);
    available.get(key).push(item);
  }
  const pairs = [];
  for (const item of first) {
    const other = available.get(exerciseKey(item))?.shift();
    if (other) pairs.push([item, other]);
  }
  return pairs;
}

function sharedPairs(data) {
  if (!data.duo || !data.together) return [];
  const lists = data.profiles.map(({ session }) => {
    if (!session) return [];
    const items = session.items.filter(item => !item.skipped);
    // Keep the original matches through "Fazer depois" and unequal set counts.
    // Use live exercises so swaps, skips and undo are reflected immediately.
    if (!Array.isArray(session.jointOrder)) return items;
    const byId = new Map(items.map(item => [item.runId, item]));
    return session.jointOrder.map(id => byId.get(id)).filter(Boolean);
  });
  return pairExercises(lists[0], lists[1]);
}

export function sharedItems(data, personId = data.active) {
  return new Set(sharedPairs(data).map(pair => pair[personId].runId));
}

export function jointPlans(data, preview) {
  const own = data.profiles[data.active];
  const other = data.profiles[1 - data.active];
  const reference = own.session || other.session || own.plans[preview ?? own.next];
  if (reference.program !== 'abc-v1') return null;
  const plans = data.profiles.map(person => person.session ||
    person.plans.find(plan => plan.program === reference.program && plan.key === reference.key));
  if (plans.some(plan => !plan || plan.program !== reference.program || plan.key !== reference.key)) return null;
  const pending = plan => plan.items.filter(item => !item.logs || isPending(item));
  if (!pairExercises(pending(plans[0]), pending(plans[1])).length) return null;
  return plans;
}

function orderSharedFirst(data) {
  const sessions = data.profiles.map(person => person.session);
  // Never interrupt a set, rest or manual selection when joining a running session.
  const pinned = sessions.map(session => {
    const ongoing = session.undo || session.until || session.current !== session.items[0].runId
      || session.items.some(item => item.logs.length || item.skipped);
    return ongoing ? current(session) : null;
  });
  const lead = !pinned[data.active] && pinned[1 - data.active] ? 1 - data.active : data.active;
  const pending = sessions.map((session, i) => {
    const items = session.items.filter(isPending);
    return pinned[i] ? [pinned[i], ...items.filter(item => item !== pinned[i])] : items;
  });
  const pairs = pairExercises(pending[lead], pending[1 - lead]);
  sessions.forEach((session, i) => {
    const shared = new Set(pairs.map(pair => pair[i === lead ? 0 : 1]));
    const order = [...shared, ...pending[i].filter(item => !shared.has(item))];
    session.jointOrder = order.map(item => item.runId);
    const remaining = order.filter(item => item !== pinned[i]);
    let index = 0;
    session.items = session.items.map(item => item !== pinned[i] && isPending(item) ? remaining[index++] : item);
    if (!pinned[i]) session.current = order[0].runId;
  });
}

export function beginTogether(data, preview) {
  const plans = jointPlans(data, preview);
  if (!plans) return false;
  data.profiles.forEach((person, i) => {
    if (!person.session) start(person, plans[i]);
  });
  if (!data.together) orderSharedFirst(data);
  data.duo = data.together = true;
  data.profileAccess.remembered = [0, 1];
  return true;
}

export function willHandOver(data) {
  if (!data.duo || !data.together || !data.profileAccess.remembered.includes(1 - data.active)) return false;
  const session = data.profiles[data.active].session;
  const item = current(session);
  const partner = current(data.profiles[1 - data.active].session);
  if (!item || !partner) return false;
  const pair = sharedPairs(data).find(pair => pair[1 - data.active] === partner);
  if (!pair) return false;
  if (pair[data.active] === item) return true;
  // The partner may have finished this station and be waiting at the next one.
  if (item.logs.length + 1 !== item.sets) return false;
  const next = session.items.find(entry => entry !== item && isPending(entry));
  return next === pair[data.active];
}

export function recordSet(data, weight, reps) {
  const session = data.profiles[data.active].session;
  const paired = willHandOver(data);
  logSet(session, weight, reps);
  // Hand over only at a shared station. Never change the partner's exercise or timer.
  if (paired) data.active = 1 - data.active;
}

export function later(session, skip = false) {
  const item = current(session);
  if (!item) return;
  session.undo = { kind: 'move', order: session.items.map(entry => entry.runId), at: item.runId, until: session.until };
  const index = session.items.indexOf(item);
  session.items.splice(index, 1);
  session.items.push(item);
  item.skipped = skip;
  session.current = session.items.find(isPending)?.runId || '';
  session.until = 0;
}

export function swap(session, alternative) {
  const item = current(session);
  if (!item || item.logs.length || !item.alternative) return;
  session.undo = { kind: 'swap', at: item.runId, item: { ...item }, until: session.until };
  Object.assign(item, alternative, { setup: '', notes: '', demo: '', photo: '', alternative: '', swapGear: true });
}

export function logSet(session, weight, reps) {
  const item = current(session);
  if (!item) return;
  session.undo = { kind: 'set', at: item.runId, until: session.until };
  item.logs.push({ weight, reps });
  const next = current(session);
  session.current = next?.runId || '';
  session.until = next && item.rest ? Date.now() + item.rest * 1000 : 0;
}

export function undo(session) {
  const action = session.undo;
  if (!action) return;
  const item = session.items.find(entry => entry.runId === action.at);
  if (action.kind === 'set') item.logs.pop();
  if (action.kind === 'move') {
    session.items.sort((a, b) => action.order.indexOf(a.runId) - action.order.indexOf(b.runId));
    item.skipped = false;
  }
  if (action.kind === 'swap') {
    for (const key of ['gear', 'swapGear']) delete item[key];
    Object.assign(item, action.item);
  }
  session.current = item.runId;
  session.until = action.until;
  session.undo = null;
}

export function finish(profile) {
  const session = profile.session;
  if (!session) return false;
  const logged = counts(session).logged;
  if (!logged && !hasExtras(session)) return false;
  const { id, key, name, started, items } = session;
  const recordedItems = items.map(item => ({ ...item, photo: '' }));
  profile.history.unshift({ id, key, name, started, finished: Date.now(), items: recordedItems,
    durationMinutes: session.durationMinutes ?? trainingPlan(profile).durationMinutes,
    warmup: session.warmup ?? null, abs: session.abs ?? null });
  const index = profile.plans.findIndex(plan => plan.id === session.planId);
  if (logged && index >= 0) {
    const program = profile.plans[index].program;
    const group = profile.plans.filter(plan => plan.program === program);
    const nextPlan = group[(group.indexOf(profile.plans[index]) + 1) % group.length];
    const newCycle = !program && profile.plans.find(plan => plan.program === 'abc-v1' && plan.key === nextPlan.key);
    profile.next = profile.plans.indexOf(newCycle || nextPlan);
  }
  profile.session = null;
  return true;
}

export function results(profile, item) {
  const key = exerciseKey(item);
  return profile.history.flatMap(session => {
    const sets = session.items.filter(entry => exerciseKey(entry) === key).flatMap(entry => entry.logs);
    return sets.length ? [{ time: session.finished, sets }] : [];
  });
}

export function previous(profile, item, index) {
  const sets = results(profile, item)[0]?.sets || [];
  return sets[index] || sets.at(-1);
}

export const dayKey = (value) => {
  const date = new Date(value);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
};

export function weekDays(value = Date.now()) {
  const date = new Date(value);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + index));
}

export function dateInputValue(value = Date.now()) {
  const date = new Date(value);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

export function validWeightDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00');
  return value >= '1900-01-01' && Number.isFinite(date.valueOf()) && dateInputValue(date) === value;
}

export function addWeighIn(profile, date, kg) {
  const previousWeights = profile.weights || [];
  profile.weights = [...previousWeights.filter(entry => entry.date !== date), { date, kg }]
    .sort((a, b) => a.date.localeCompare(b.date));
}

function validMeasurements(entry) {
  if (!validWeightDate(entry?.date)) return false;
  const keys = Object.keys(entry).filter(key => key !== 'date');
  return keys.length > 0 && keys.every(key => Object.hasOwn(MEASURES, key)
    && num(entry[key], 1, 400) && Number(entry[key].toFixed(2)) === entry[key]);
}

export function setMeasurements(profile, date, values, originalDate = '') {
  const entry = { ...values, date };
  if (!validMeasurements(entry) || date > dateInputValue()) return false;
  const entries = profile.measurements || [];
  if (originalDate && !entries.some(row => row.date === originalDate)) return false;
  if (date !== originalDate && entries.some(row => row.date === date)) return false;
  profile.measurements = [...entries.filter(row => row.date !== originalDate), entry]
    .sort((a, b) => a.date.localeCompare(b.date));
  return true;
}

// A setup link carries measurements only. Backups, workouts and account settings stay separate.
export function readMeasurements(value, today = dateInputValue()) {
  const token = value.trim().split('#medidas=').at(-1);
  if (!/^[A-Za-z0-9_-]{10,160}$/.test(token)) throw new Error('Invalid measurements');
  const [date, ...lines] = atob(token.replace(/-/g, '+').replace(/_/g, '/')).split(';');
  if (!validWeightDate(date) || date > today || lines.length < 1 || lines.length > 2) throw new Error('Invalid date or count');
  const profiles = lines.map(line => {
    if (!/^(gui|su),\d{2,3},\d{1,3}(?:\.\d{1,2})?,\d{1,3}(?:\.\d{1,2})?$/.test(line)) throw new Error('Invalid record');
    const [code, height, weight, goal] = line.split(',');
    if (!int(+height, 50, 280) || !num(+weight, 1, 650) || !num(+goal, 1, 650)) throw new Error('Invalid measurement');
    return { code, heightCm: +height, kg: +weight, weightGoal: +goal };
  });
  if (!unique(profiles, 'code')) throw new Error('Repeated profile');
  return { date, profiles };
}

export function applyMeasurements(state, { date, profiles }) {
  for (const entry of profiles) {
    const person = state.profiles[state.profileAccess.codes.indexOf(entry.code)];
    person.heightCm ??= entry.heightCm;
    person.weightGoal ??= entry.weightGoal;
    if (!person.weights?.some(weight => weight.date === date)) addWeighIn(person, date, entry.kg);
  }
}

const str = value => typeof value === 'string';
const bool = value => typeof value === 'boolean';
const num = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const int = (value, min, max) => Number.isInteger(value) && num(value, min, max);
const list = (value, test) => Array.isArray(value) && value.every(test);
const photo = value => value === '' || (str(value) && value.length <= 180000 &&
  /^data:image\/(?:jpeg|webp|png);base64,[\w+/]+=*$/i.test(value));
const unique = (items, field) => new Set(items.map(item => item[field])).size === items.length;
const validItem = item => item && ['id', 'name', 'equipment', 'target', 'alternative', 'setup', 'notes', 'demo']
  .every(key => str(item[key])) && Object.hasOwn(UNITS, item.unit) && photo(item.photo)
  && (item.gear === undefined || ['auto', 'none'].includes(item.gear) || Object.hasOwn(GEAR, item.gear))
  && int(item.sets, 1, 30) && int(item.rest, 0, 3600) && num(item.step, 0.01, 100);
const validRun = item => validItem(item) && str(item.runId) && bool(item.skipped)
  && list(item.logs, log => log && num(log.weight, 0, 9999) && int(log.reps, 1, 999))
  && item.logs.length <= item.sets;
const validTime = time => int(time, 0, 8640000000000000);
const validAbs = value => value === null || int(value, 0, 9999);
const validWarmupType = type => type === '' || (str(type) && Object.hasOwn(WARMUPS, type));
const validTraining = plan => plan && int(plan.durationMinutes, 1, 999)
  && validWarmupType(plan.warmupType) && validAbs(plan.absTarget);
const validWarmup = entry => str(entry.type) && Object.hasOwn(WARMUPS, entry.type)
  && int(entry.minutes, 0, entry.type === 'none' ? 0 : 999);
const validRecord = value => value && ['id', 'key', 'name'].every(key => str(value[key]))
  && (value.durationMinutes === undefined || int(value.durationMinutes, 1, 999))
  && (value.warmup == null || validWarmup(value.warmup))
  && (value.abs == null || (validAbs(value.abs.target) && validAbs(value.abs.done)))
  && validTime(value.started) && list(value.items, validRun) && unique(value.items, 'runId');
const validJointOrder = session => {
  if (session.jointOrder === undefined) return true;
  const ids = new Set(session.items.map(item => item.runId));
  return list(session.jointOrder, id => ids.has(id)) && new Set(session.jointOrder).size === session.jointOrder.length;
};
const validUndo = session => {
  const action = session.undo;
  if (action === null) return true;
  if (!action || !validTime(action.until)) return false;
  const item = session.items.find(entry => entry.runId === action.at);
  if (!item) return false;
  if (action.kind === 'set') return item.logs.length > 0;
  if (action.kind === 'swap') return validRun(action.item) && action.item.runId === action.at;
  return action.kind === 'move' && list(action.order, str) && action.order.length === session.items.length &&
    new Set(action.order).size === session.items.length && session.items.every(entry => action.order.includes(entry.runId));
};

export function validBackup(data) {
  return data?.version === 1 && [0, 1].includes(data.active) && bool(data.duo)
    && (data.together === undefined || bool(data.together))
    && (data.profileAccess === undefined || validProfileAccess(data.profileAccess))
    && data.alerts && ['sound', 'vibrate', 'notification'].every(key => bool(data.alerts[key]))
    && Array.isArray(data.profiles) && data.profiles.length === 2 && data.profiles.every(profile =>
      profile && str(profile.name) && photo(profile.photo)
      && list(profile.plans, plan => plan && ['id', 'key', 'name'].every(key => str(plan[key])) &&
        list(plan.items, validItem) && unique(plan.items, 'id'))
      && profile.plans.length > 0 && unique(profile.plans, 'id') && int(profile.next, 0, profile.plans.length - 1)
      && list(profile.history, record => validRecord(record) && validTime(record.finished))
      && (profile.training === undefined || validTraining(profile.training))
      && (profile.weights === undefined || (list(profile.weights, entry => entry && validWeightDate(entry.date)
        && num(entry.kg, 1, 650)) && unique(profile.weights, 'date')))
      && (profile.measurements === undefined || (list(profile.measurements, validMeasurements)
        && unique(profile.measurements, 'date')))
      && (profile.weightGoal == null || num(profile.weightGoal, 1, 650))
      && (profile.heightCm == null || int(profile.heightCm, 50, 280))
      && (profile.session === null || (validRecord(profile.session) && str(profile.session.planId)
        && (profile.session.warmupType === undefined || validWarmupType(profile.session.warmupType))
        && str(profile.session.current) && validTime(profile.session.until) && validUndo(profile.session)
        && validJointOrder(profile.session)))
    );
}

