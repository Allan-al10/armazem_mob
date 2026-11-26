import { v } from "convex/values";
import { ACCOUNT_INACTIVE_LIMIT_DAYS } from "../src/lib/account";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";

const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 200;
const SIMPLE_DELETE_BATCH = 100;
const PARENT_DELETE_BATCH = 20;
const CHILD_DELETE_BATCH = 20;

/**
 * A exclusão definitiva é dividida em etapas. Cada chamada apaga um lote e
 * agenda a próxima etapa, para não estourar o limite de uma transação quando
 * a loja tem muitos produtos, vendas e fiados.
 */
const PURGE_STEP = {
    tokens: 0,
    sessions: 1,
    accounts: 2,
    credits: 3,
    sales: 4,
    movements: 5,
    entries: 6,
    products: 7,
    customers: 8,
    stores: 9,
    user: 10,
} as const;

async function schedulePurge(
    ctx: MutationCtx,
    userId: Id<"users">,
    step: number,
) {
    await ctx.scheduler.runAfter(0, internal.accountLifecycle.purgeAccount, {
        userId,
        step,
    });
}

async function ownedStores(ctx: MutationCtx, userId: Id<"users">) {
    return await ctx.db
        .query("stores")
        .withIndex("by_owner", (q) => q.eq("ownerId", userId))
        .collect();
}

/**
 * Recalcula o contador diário de inatividade e inicia a exclusão das contas
 * que chegaram a 365 dias sem atividade. Roda todo dia às 03:00 UTC, que é
 * 00:00 no horário de Brasília.
 */
export const refreshInactiveAccounts = internalMutation({
    args: {
        cursor: v.optional(v.union(v.string(), v.null())),
        // Permite testar o contador com uma data fixa. O cron não envia nada.
        now: v.optional(v.number()),
    },
    returns: v.null(),
    handler: async (ctx, args) => {
        const now = args.now ?? Date.now();
        const page = await ctx.db.query("users").paginate({
            numItems: PAGE_SIZE,
            cursor: args.cursor ?? null,
        });

        for (const user of page.page) {
            if (user.purgeStartedAt !== undefined) continue;

            // Contas criadas antes deste recurso não têm lastActiveAt. Elas
            // começam a contar a partir de hoje para não serem apagadas por engano.
            if (user.lastActiveAt === undefined) {
                await ctx.db.patch(user._id, {
                    lastActiveAt: now,
                    inactiveDays: 0,
                });
                continue;
            }

            const inactiveDays = Math.max(
                0,
                Math.floor((now - user.lastActiveAt) / DAY_MS),
            );

            if (inactiveDays >= ACCOUNT_INACTIVE_LIMIT_DAYS) {
                await ctx.db.patch(user._id, {
                    inactiveDays,
                    purgeStartedAt: now,
                });
                await schedulePurge(ctx, user._id, PURGE_STEP.tokens);
            } else if (user.inactiveDays !== inactiveDays) {
                await ctx.db.patch(user._id, { inactiveDays });
            }
        }

        if (!page.isDone) {
            await ctx.scheduler.runAfter(
                0,
                internal.accountLifecycle.refreshInactiveAccounts,
                { cursor: page.continueCursor, now },
            );
        }

        return null;
    },
});

/**
 * Apaga definitivamente uma conta e todos os dados da loja, em lotes.
 *
 * Ordem de exclusão (filtrada sempre pelo ownerId do usuário, nunca apaga
 * dados de outra loja):
 *  1. pushTokens   (avisos do aparelho)
 *  2. authSessions + authRefreshTokens + authVerifiers (sessões de auth)
 *  3. authAccounts + authVerificationCodes + authRateLimits (contas de auth)
 *  4. credits + creditPayments (fiados e pagamentos)
 *  5. sales + saleItems (vendas e itens)
 *  6. stockMovements (histórico de estoque)
 *  7. stockEntries (entradas de mercadoria)
 *  8. products (produtos)
 *  9. customers (clientes)
 * 10. stores (lojas)
 * 11. users (o próprio usuário, por último)
 *
 * Cada etapa apaga um lote e agenda a próxima, para não estourar o limite de
 * uma única transação quando a loja tem muitos dados. Só avança de etapa quando
 * o lote atual está completamente vazio; se algo travar (ex.: muitos filhos
 * para deletar de uma vez), a mesma etapa é re-agendada na próxima execução.
 *
 * Só é chamada internamente pelo cron, depois dos 365 dias de inatividade.
 * Depois que purgeStartedAt é preenchido, a conta não pode mais ser reativada
 * pelo login (veja authAccount.ts), então esta é a operação sem retorno.
 */
export const purgeAccount = internalMutation({
    args: {
        userId: v.id("users"),
        step: v.optional(v.number()),
    },
    returns: v.null(),
    handler: async (ctx, args) => {
        const user = await ctx.db.get(args.userId);
        if (user === null) return null;

        if (user.purgeStartedAt === undefined) {
            await ctx.db.patch(user._id, { purgeStartedAt: Date.now() });
        }

        const step = args.step ?? PURGE_STEP.tokens;

        if (step === PURGE_STEP.tokens) {
            const tokens = await ctx.db
                .query("pushTokens")
                .withIndex("by_user", (q) => q.eq("userId", user._id))
                .take(SIMPLE_DELETE_BATCH);
            for (const token of tokens) {
                await ctx.db.delete(token._id);
            }
            await schedulePurge(
                ctx,
                user._id,
                tokens.length === SIMPLE_DELETE_BATCH
                    ? PURGE_STEP.tokens
                    : PURGE_STEP.sessions,
            );
            return null;
        }

        if (step === PURGE_STEP.sessions) {
            const sessions = await ctx.db
                .query("authSessions")
                .withIndex("userId", (q) => q.eq("userId", user._id))
                .take(PARENT_DELETE_BATCH);
            let blocked = false;

            for (const session of sessions) {
                const refreshTokens = await ctx.db
                    .query("authRefreshTokens")
                    .withIndex("sessionId", (q) => q.eq("sessionId", session._id))
                    .take(CHILD_DELETE_BATCH);
                for (const refreshToken of refreshTokens) {
                    await ctx.db.delete(refreshToken._id);
                }

                const remainingRefreshToken = await ctx.db
                    .query("authRefreshTokens")
                    .withIndex("sessionId", (q) => q.eq("sessionId", session._id))
                    .first();

                if (remainingRefreshToken === null) {
                    await ctx.db.delete(session._id);
                } else {
                    blocked = true;
                }
            }

            // Os verificadores PKCE são temporários e não têm índice por sessão.
            if (sessions.length > 0) {
                const sessionIds = new Set(sessions.map((session) => session._id));
                const verifiers = await ctx.db.query("authVerifiers").collect();
                for (const verifier of verifiers) {
                    if (
                        verifier.sessionId !== undefined &&
                        sessionIds.has(verifier.sessionId)
                    ) {
                        await ctx.db.delete(verifier._id);
                    }
                }
            }

            await schedulePurge(
                ctx,
                user._id,
                sessions.length === PARENT_DELETE_BATCH || blocked
                    ? PURGE_STEP.sessions
                    : PURGE_STEP.accounts,
            );
            return null;
        }

        if (step === PURGE_STEP.accounts) {
            const accounts = await ctx.db
                .query("authAccounts")
                .withIndex("userIdAndProvider", (q) => q.eq("userId", user._id))
                .take(PARENT_DELETE_BATCH);
            let blocked = false;

            for (const account of accounts) {
                const codes = await ctx.db
                    .query("authVerificationCodes")
                    .withIndex("accountId", (q) => q.eq("accountId", account._id))
                    .take(CHILD_DELETE_BATCH);
                for (const code of codes) {
                    await ctx.db.delete(code._id);
                }

                const remainingCode = await ctx.db
                    .query("authVerificationCodes")
                    .withIndex("accountId", (q) => q.eq("accountId", account._id))
                    .first();

                if (remainingCode !== null) {
                    blocked = true;
                    continue;
                }

                // O limite de tentativas de senha usa o id da conta.
                const rateLimits = await ctx.db
                    .query("authRateLimits")
                    .withIndex("identifier", (q) =>
                        q.eq("identifier", account._id),
                    )
                    .collect();
                for (const rateLimit of rateLimits) {
                    await ctx.db.delete(rateLimit._id);
                }

                await ctx.db.delete(account._id);
            }

            await schedulePurge(
                ctx,
                user._id,
                accounts.length === PARENT_DELETE_BATCH || blocked
                    ? PURGE_STEP.accounts
                    : PURGE_STEP.credits,
            );
            return null;
        }

        const stores = await ownedStores(ctx, user._id);

        if (step === PURGE_STEP.credits) {
            let blocked = false;
            let foundFullBatch = false;

            for (const store of stores) {
                const credits = await ctx.db
                    .query("credits")
                    .withIndex("by_store", (q) => q.eq("storeId", store._id))
                    .take(PARENT_DELETE_BATCH);
                if (credits.length === PARENT_DELETE_BATCH) foundFullBatch = true;

                for (const credit of credits) {
                    const payments = await ctx.db
                        .query("creditPayments")
                        .withIndex("by_credit", (q) => q.eq("creditId", credit._id))
                        .take(CHILD_DELETE_BATCH);
                    for (const payment of payments) {
                        await ctx.db.delete(payment._id);
                    }

                    const remainingPayment = await ctx.db
                        .query("creditPayments")
                        .withIndex("by_credit", (q) => q.eq("creditId", credit._id))
                        .first();

                    if (remainingPayment === null) {
                        await ctx.db.delete(credit._id);
                    } else {
                        blocked = true;
                    }
                }
            }

            await schedulePurge(
                ctx,
                user._id,
                foundFullBatch || blocked
                    ? PURGE_STEP.credits
                    : PURGE_STEP.sales,
            );
            return null;
        }

        if (step === PURGE_STEP.sales) {
            let blocked = false;
            let foundFullBatch = false;

            for (const store of stores) {
                const sales = await ctx.db
                    .query("sales")
                    .withIndex("by_store", (q) => q.eq("storeId", store._id))
                    .take(PARENT_DELETE_BATCH);
                if (sales.length === PARENT_DELETE_BATCH) foundFullBatch = true;

                for (const sale of sales) {
                    const items = await ctx.db
                        .query("saleItems")
                        .withIndex("by_sale", (q) => q.eq("saleId", sale._id))
                        .take(CHILD_DELETE_BATCH);
                    for (const item of items) {
                        await ctx.db.delete(item._id);
                    }

                    const remainingItem = await ctx.db
                        .query("saleItems")
                        .withIndex("by_sale", (q) => q.eq("saleId", sale._id))
                        .first();

                    if (remainingItem === null) {
                        await ctx.db.delete(sale._id);
                    } else {
                        blocked = true;
                    }
                }
            }

            await schedulePurge(
                ctx,
                user._id,
                foundFullBatch || blocked
                    ? PURGE_STEP.sales
                    : PURGE_STEP.movements,
            );
            return null;
        }

        if (step === PURGE_STEP.movements) {
            let foundFullBatch = false;
            for (const store of stores) {
                const movements = await ctx.db
                    .query("stockMovements")
                    .withIndex("by_store", (q) => q.eq("storeId", store._id))
                    .take(SIMPLE_DELETE_BATCH);
                if (movements.length === SIMPLE_DELETE_BATCH) foundFullBatch = true;
                for (const movement of movements) {
                    await ctx.db.delete(movement._id);
                }
            }
            await schedulePurge(
                ctx,
                user._id,
                foundFullBatch ? PURGE_STEP.movements : PURGE_STEP.entries,
            );
            return null;
        }

        if (step === PURGE_STEP.entries) {
            let foundFullBatch = false;
            for (const store of stores) {
                const entries = await ctx.db
                    .query("stockEntries")
                    .withIndex("by_store", (q) => q.eq("storeId", store._id))
                    .take(SIMPLE_DELETE_BATCH);
                if (entries.length === SIMPLE_DELETE_BATCH) foundFullBatch = true;
                for (const entry of entries) {
                    await ctx.db.delete(entry._id);
                }
            }
            await schedulePurge(
                ctx,
                user._id,
                foundFullBatch ? PURGE_STEP.entries : PURGE_STEP.products,
            );
            return null;
        }

        if (step === PURGE_STEP.products) {
            let foundFullBatch = false;
            for (const store of stores) {
                const products = await ctx.db
                    .query("products")
                    .withIndex("by_store", (q) => q.eq("storeId", store._id))
                    .take(SIMPLE_DELETE_BATCH);
                if (products.length === SIMPLE_DELETE_BATCH) foundFullBatch = true;
                for (const product of products) {
                    await ctx.db.delete(product._id);
                }
            }
            await schedulePurge(
                ctx,
                user._id,
                foundFullBatch ? PURGE_STEP.products : PURGE_STEP.customers,
            );
            return null;
        }

        if (step === PURGE_STEP.customers) {
            let foundFullBatch = false;
            for (const store of stores) {
                const customers = await ctx.db
                    .query("customers")
                    .withIndex("by_store", (q) => q.eq("storeId", store._id))
                    .take(SIMPLE_DELETE_BATCH);
                if (customers.length === SIMPLE_DELETE_BATCH) foundFullBatch = true;
                for (const customer of customers) {
                    await ctx.db.delete(customer._id);
                }
            }
            await schedulePurge(
                ctx,
                user._id,
                foundFullBatch ? PURGE_STEP.customers : PURGE_STEP.stores,
            );
            return null;
        }

        if (step === PURGE_STEP.stores) {
            const batch = stores.slice(0, SIMPLE_DELETE_BATCH);
            for (const store of batch) {
                await ctx.db.delete(store._id);
            }
            await schedulePurge(
                ctx,
                user._id,
                stores.length > SIMPLE_DELETE_BATCH
                    ? PURGE_STEP.stores
                    : PURGE_STEP.user,
            );
            return null;
        }

        // Última etapa: verificação dupla antes de apagar o usuário.
        // Só chega aqui se todas as etapas anteriores limparam seus lotes
        // completamente (sem blocked e sem lote cheio). Qualquer dado remanescente
        // re-agenda a etapa correspondente; o usuário só é deletado quando nada
        // sobrar, evitando perda de dados por execução parcial.
        const remainingStore = await ctx.db
            .query("stores")
            .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
            .first();
        if (remainingStore !== null) {
            await schedulePurge(ctx, user._id, PURGE_STEP.stores);
            return null;
        }

        const remainingSession = await ctx.db
            .query("authSessions")
            .withIndex("userId", (q) => q.eq("userId", user._id))
            .first();
        if (remainingSession !== null) {
            await schedulePurge(ctx, user._id, PURGE_STEP.sessions);
            return null;
        }

        const remainingAccount = await ctx.db
            .query("authAccounts")
            .withIndex("userIdAndProvider", (q) => q.eq("userId", user._id))
            .first();
        if (remainingAccount !== null) {
            await schedulePurge(ctx, user._id, PURGE_STEP.accounts);
            return null;
        }

        await ctx.db.delete(user._id);
        return null;
    },
});
