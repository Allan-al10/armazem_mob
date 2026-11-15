import { getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { query } from "./_generated/server";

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
        };
    },
});
