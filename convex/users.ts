import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";

// Evita gravar a cada abertura de tela; uma vez por hora já mantém o contador fiel.
const ACTIVITY_UPDATE_INTERVAL_MS = 60 * 60 * 1000;

/**
 * Informa ao app se o e-mail já tem conta e por qual método ela foi criada.
 * Isso permite que a tela única de entrada decida entre entrar, pedir os
 * dados restantes do cadastro ou orientar o uso do Google.
 */
export const accountStatus = query({
    args: { email: v.string() },
    returns: v.object({
        exists: v.boolean(),
        hasPassword: v.boolean(),
        hasGoogle: v.boolean(),
    }),
    handler: async (ctx, args) => {
        const email = args.email.trim().toLowerCase();
        if (!email) {
            return { exists: false, hasPassword: false, hasGoogle: false };
        }

        const users = await ctx.db
            .query("users")
            .withIndex("email", (q) => q.eq("email", email))
            .take(5);

        if (users.length === 0) {
            return { exists: false, hasPassword: false, hasGoogle: false };
        }

        const accounts = (
            await Promise.all(
                users.map((user) =>
                    ctx.db
                        .query("authAccounts")
                        .withIndex("userIdAndProvider", (q) => q.eq("userId", user._id))
                        .collect(),
                ),
            )
        ).flat();

        return {
            exists: true,
            hasPassword: accounts.some((account) => account.provider === "password"),
            hasGoogle: accounts.some((account) => account.provider === "google"),
        };
    },
});

export const current = query({
    args: {},
    returns: v.union(
        v.object({
            name: v.union(v.string(), v.null()),
            email: v.union(v.string(), v.null()),
            phone: v.union(v.string(), v.null()),
            lastActiveAt: v.union(v.number(), v.null()),
            inactiveDays: v.number(),
            deactivatedAt: v.union(v.number(), v.null()),
            purgeStartedAt: v.union(v.number(), v.null()),
        }),
        v.null(),
    ),
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (userId === null) return null;

        const user = await ctx.db.get(userId);
        if (user === null) return null;

        return {
            name: user.name ?? null,
            email: user.email ?? null,
            phone: user.phone ?? null,
            lastActiveAt: user.lastActiveAt ?? null,
            inactiveDays: user.inactiveDays ?? 0,
            deactivatedAt: user.deactivatedAt ?? null,
            purgeStartedAt: user.purgeStartedAt ?? null,
        };
    },
});

/**
 * Heartbeat do app. Atualiza a última atividade e zera o contador de dias
 * parado. Contas desativadas não são reativadas por aqui: isso só acontece
 * quando a pessoa entra de novo com e-mail/senha ou Google.
 */
export const registerActivity = mutation({
    args: {},
    returns: v.null(),
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (userId === null) {
            throw new ConvexError("Entre na sua conta para continuar.");
        }

        const user = await ctx.db.get(userId);
        if (user === null) {
            throw new ConvexError("Entre na sua conta para continuar.");
        }
        if (
            user.deactivatedAt !== undefined ||
            user.purgeStartedAt !== undefined
        ) {
            return null;
        }

        const now = Date.now();
        if (
            user.lastActiveAt !== undefined &&
            now - user.lastActiveAt < ACTIVITY_UPDATE_INTERVAL_MS
        ) {
            return null;
        }

        await ctx.db.patch(userId, {
            lastActiveAt: now,
            inactiveDays: 0,
        });
        return null;
    },
});

/**
 * Desativa a conta sem apagar a loja, os produtos, as vendas ou os clientes.
 * As sessões e os avisos push são removidos. Se a pessoa entrar de novo dentro
 * de 365 dias, a conta é reativada com todos os dados.
 */
export const deactivateAccount = mutation({
    args: {},
    returns: v.null(),
    handler: async (ctx) => {
        const userId = await getAuthUserId(ctx);
        if (userId === null) {
            throw new ConvexError("Entre na sua conta para continuar.");
        }

        const user = await ctx.db.get(userId);
        if (user === null) {
            throw new ConvexError("Entre na sua conta para continuar.");
        }

        const now = Date.now();
        await ctx.db.patch(userId, {
            deactivatedAt: now,
            lastActiveAt: now,
            inactiveDays: 0,
        });

        const tokens = await ctx.db
            .query("pushTokens")
            .withIndex("by_user", (q) => q.eq("userId", userId))
            .collect();
        for (const token of tokens) {
            await ctx.db.delete(token._id);
        }

        // Encerra as sessões para o aparelho sair da conta imediatamente. As
        // contas de autenticação continuam guardadas para permitir a volta.
        const sessions = await ctx.db
            .query("authSessions")
            .withIndex("userId", (q) => q.eq("userId", userId))
            .collect();
        for (const session of sessions) {
            const refreshTokens = await ctx.db
                .query("authRefreshTokens")
                .withIndex("sessionId", (q) => q.eq("sessionId", session._id))
                .collect();
            for (const refreshToken of refreshTokens) {
                await ctx.db.delete(refreshToken._id);
            }
            await ctx.db.delete(session._id);
        }

        return null;
    },
});
