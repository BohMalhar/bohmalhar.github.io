// Each exercise uses the same fields as the workout factory in model.js.
function movement(name, equipment, unit, target, alternative, rest, notes, gear = 'auto') {
  return { exercise: [name, equipment, unit, target, alternative], rest, notes, gear };
}

const legPress = movement('Leg press', 'Máquina', 'machine', '8–12', 'Agachamento com halter', 90,
  'Ajuste o encosto. Mantenha os pés apoiados e desça até onde o quadril continuar no banco.');
const press = movement('Supino inclinado', 'Halteres', 'dumbbell', '8–12', 'Supino na máquina', 90,
  'Use uma inclinação baixa. Apoie os pés e desça os halteres com controle. Registre o peso de cada halter.');
const row = movement('Remada baixa', 'Polia baixa', 'machine', '8–12', 'Remada na máquina', 90,
  'Mantenha o tronco estável e puxe os cotovelos para trás sem levantar os ombros.');
const curl = movement('Mesa flexora', 'Máquina', 'machine', '10–12', 'Cadeira flexora', 75,
  'Alinhe os joelhos ao eixo do aparelho. Dobre as pernas sem levantar o quadril do apoio.');
const raise = movement('Elevação lateral', 'Halteres', 'dumbbell', '10–12', 'Elevação lateral na polia', 60,
  'Com os cotovelos levemente dobrados, levante os braços até uma altura confortável sem balançar o tronco.');
const hip = movement('Elevação pélvica', 'Barra', 'bar', '8–12', 'Elevação pélvica na máquina', 90,
  'Peça ao instrutor para ajustar o banco e a barra leve com proteção. Eleve o quadril sem arquear a lombar.');
const triceps = movement('Tríceps na polia', 'Polia com corda', 'machine', '10–12', 'Tríceps com halter', 60,
  'Conserve os cotovelos perto do corpo. Estenda os braços e retorne devagar.');
const pulldown = movement('Puxada alta', 'Polia alta', 'machine', '8–12', 'Puxada neutra', 90,
  'Ajuste o apoio das coxas. Puxe a barra à frente em direção ao peito sem embalar o tronco.');
const shoulder = movement('Desenvolvimento sentado', 'Halteres e banco com encosto', 'dumbbell', '8–12',
  'Desenvolvimento na máquina', 90, 'Apoie as costas. Eleve os halteres sem arquear a lombar e desça com controle.', 'dumbbells');
const extension = movement('Cadeira extensora', 'Máquina', 'machine', '10–12', 'Leg press', 75,
  'Alinhe os joelhos ao eixo da máquina. Estenda as pernas e retorne devagar, sem impulso.');
const fly = movement('Crucifixo', 'Máquina peck deck', 'machine', '10–12', 'Crucifixo na polia', 75,
  'Ajuste o banco para as mãos ficarem na altura do peito. Abra os braços só até onde for confortável.');
const squat = movement('Agachamento com halter', 'Um halter junto ao peito', 'dumbbell', '8–12', 'Leg press', 90,
  'Segure o halter junto ao peito e mantenha os pés apoiados. Desça até uma altura confortável.', 'dumbbells');
const core = movement('Antirrotação na polia', 'Polia à altura do peito', 'machine', '8–10 por lado',
  'Antirrotação com elástico', 75, 'De lado para a polia, estenda os braços sem girar o tronco. Faça os dois lados e registre as repetições por lado.', 'cable');

const days = [
  { key: 'A', name: 'Pernas, peito e costas', shared: [legPress, press, row], su: [curl, raise], gui: [hip, triceps] },
  { key: 'B', name: 'Quadril, costas e ombros', shared: [hip, pulldown, shoulder], su: [extension, fly], gui: [squat, press] },
  { key: 'C', name: 'Pernas, costas e abdômen', shared: [legPress, row, core], su: [hip, press], gui: [curl, fly] }
];

export function makeRoutines(code, workout) {
  if (code !== 'su' && code !== 'gui') throw new Error('Perfil desconhecido');
  return days.map(day => {
    const movements = [...day.shared, ...day[code]];
    const plan = workout(day.key, day.name, movements.map(move => move.exercise));
    plan.program = 'abc-v1';
    plan.owner = code;
    plan.items.forEach((item, index) => {
      const { rest, notes, gear } = movements[index];
      item.sets = code === 'gui' && index >= day.shared.length ? 3 : 2;
      Object.assign(item, { rest, notes, gear });
    });
    return plan;
  });
}
