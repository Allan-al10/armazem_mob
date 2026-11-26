/** Prazo de inatividade antes da exclusão definitiva da conta. */
export const ACCOUNT_INACTIVE_LIMIT_DAYS = 365;

/** Quantos dias ainda faltam para a conta ser apagada. */
export function remainingInactiveDays(inactiveDays: number): number {
    return Math.max(0, ACCOUNT_INACTIVE_LIMIT_DAYS - Math.max(0, inactiveDays));
}
