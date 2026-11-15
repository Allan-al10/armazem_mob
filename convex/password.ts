import { retrieveAccount } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { action } from "./_generated/server";

const checkPasswordResult = v.union(
    v.literal("ok"),
    v.literal("invalid"),
    v.literal("not-found"),
    v.literal("rate-limited"),
);

/**
 * Confere a senha antes de chamar `auth:signIn`.
 *
 * O Convex Auth transforma uma senha errada em um erro interno
 * (`InvalidSecret`). Em produção o cliente recebe apenas
 * "Server Error", o que polui o console e não ajuda a pessoa a corrigir o
 * problema. Esta action usa a mesma verificação e o mesmo limite de
 * tentativas do login, mas devolve um resultado explícito para a tela.
 */
export const checkPassword = action({
    args: {
        email: v.string(),
        password: v.string(),
    },
    returns: checkPasswordResult,
    handler: async (ctx, args) => {
        const email = args.email.trim().toLowerCase();
        if (!email || !args.password) return "invalid" as const;

        try {
            await retrieveAccount(ctx, {
                provider: "password",
                account: { id: email, secret: args.password },
            });
            return "ok" as const;
        } catch (error) {
            if (error instanceof Error) {
                if (error.message === "InvalidSecret") return "invalid" as const;
                if (error.message === "InvalidAccountId") return "not-found" as const;
                if (error.message === "TooManyFailedAttempts") {
                    return "rate-limited" as const;
                }
            }
            throw error;
        }
    },
});
