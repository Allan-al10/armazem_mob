import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// O minuto :00 é evitado para não coincidir com outros trabalhos agendados.
// O envio roda de hora em hora porque cada loja escolhe um horário local.
crons.hourly(
    "atualiza fiados atrasados",
    { minuteUTC: 5 },
    internal.reminders.refreshOverdueCredits,
);

crons.hourly(
    "envia avisos de fiado",
    { minuteUTC: 10 },
    internal.reminders.sendDueReminders,
);

// 03:00 UTC = 00:00 no horário de Brasília (UTC-3), o fuso padrão do app.
// Recalcula o contador de dias sem atividade e inicia a exclusão definitiva
// das contas que chegaram a 365 dias paradas.
crons.daily(
    "atualiza contas inativas",
    { hourUTC: 3, minuteUTC: 0 },
    internal.accountLifecycle.refreshInactiveAccounts,
    {},
);

export default crons;
