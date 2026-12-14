// Agendamento de uma mídia na playlist: datas, dias da semana (0 = domingo) e horário.
// A avaliação é feita no app de TV, com o relógio do aparelho, para valer também sem internet.

function invalid(message) {
  return Object.assign(new Error(message), { statusCode: 400, code: 'INVALID_SCHEDULE' });
}

function date(value, label) {
  if (value === undefined || value === null || value === '') return '';
  const text = String(value);
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) throw invalid(`${label} inválida.`);
  return text;
}

function time(value, label) {
  if (value === undefined || value === null || value === '') return '';
  const text = String(value);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw invalid(`${label} inválido.`);
  return text;
}

// null significa "sempre exibir".
function normalizeSchedule(input = {}) {
  const startDate = date(input.startDate, 'Data inicial');
  const endDate = date(input.endDate, 'Data final');
  if (startDate && endDate && endDate < startDate) throw invalid('A data final não pode ser anterior à inicial.');
  const rawDays = input.days ?? [];
  if (!Array.isArray(rawDays) || rawDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) throw invalid('Dia da semana inválido.');
  const days = [...new Set(rawDays)].sort((a, b) => a - b);
  const startTime = time(input.startTime, 'Horário inicial');
  const endTime = time(input.endTime, 'Horário final');
  if (startTime && startTime === endTime) throw invalid('O horário final precisa ser diferente do inicial.');
  const everyDay = days.length === 0 || days.length === 7;
  if (!startDate && !endDate && everyDay && !startTime && !endTime) return null;
  return { startDate, endDate, days: everyDay ? [] : days, startTime, endTime };
}

function parseSchedule(json) {
  if (!json) return null;
  try { return normalizeSchedule(JSON.parse(json)); } catch (_) { return null; }
}

module.exports = { normalizeSchedule, parseSchedule };
