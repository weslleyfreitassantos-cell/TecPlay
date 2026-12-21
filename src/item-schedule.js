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
  try {
    const input = JSON.parse(json);
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    // Content schedules use weekday names and may target selected screens. Keep
    // those fields; the legacy normalizer intentionally only knows numeric days.
    if (Object.prototype.hasOwnProperty.call(input, 'enabled')
      || Object.prototype.hasOwnProperty.call(input, 'terminalIds')
      || Object.prototype.hasOwnProperty.call(input, 'daySchedules')
      || Object.prototype.hasOwnProperty.call(input, 'maxPerHour')) {
      const days = Array.isArray(input.days) ? [...new Set(input.days.map((day) => {
        const text = String(day).toLowerCase();
        const numeric = Number(text);
        return text.length === 1 && Number.isInteger(numeric) && numeric >= 0 && numeric <= 6 ? numeric : text;
      }))] : [];
      const daySchedules = input.daySchedules && typeof input.daySchedules === 'object' && !Array.isArray(input.daySchedules) ? input.daySchedules : {};
      return {
        enabled: input.enabled !== false,
        days: days.length ? days : Object.keys(daySchedules),
        daySchedules,
        startDate: input.startDate ?? null,
        endDate: input.endDate ?? null,
        startTime: input.startTime ?? null,
        endTime: input.endTime ?? null,
        terminalIds: Array.isArray(input.terminalIds) ? input.terminalIds.map(String) : [],
        maxPerHour: input.maxPerHour ?? null,
        maxPerDay: input.maxPerDay ?? null,
        maxPerMonth: input.maxPerMonth ?? null
      };
    }
    return normalizeSchedule(input);
  } catch (_) { return null; }
}

module.exports = { normalizeSchedule, parseSchedule };
