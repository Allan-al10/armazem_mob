import type { GenericMutationCtx, WithoutSystemFields } from "convex/server";
import { ConvexError } from "convex/values";
import { onlyDigits } from "../src/lib/validation";
import type { DataModel, Doc, Id } from "./_generated/dataModel";

type AuthProfile = Record<string, unknown> & {
    email?: string;
    phone?: string;
    emailVerified?: boolean;
};

type CreateOrUpdateAuthUserArgs = {
    existingUserId: Id<"users"> | null;
    providerId: string;
    profile: AuthProfile;
};

/**
 * Cria ou atualiza o documento em `users` durante o login/cadastro.
 *
 * Regra de segurança: o vínculo automático só acontece quando o Google
 * confirma que a pessoa controla o e-mail (`emailVerified === true`). O
 * cadastro por senha não confirma a posse do endereço, então ele continua
 * bloqueado quando o e-mail já pertence a outra conta.
 */
export async function createOrUpdateAuthUser(
    ctx: GenericMutationCtx<DataModel>,
    { existingUserId, providerId, profile }: CreateOrUpdateAuthUserArgs,
): Promise<Id<"users">> {
    const email =
        typeof profile.email === "string"
            ? profile.email.trim().toLowerCase()
            : undefined;
    const name =
        typeof profile.name === "string" ? profile.name.trim() : undefined;
    const phone =
        typeof profile.phone === "string" ? onlyDigits(profile.phone) : undefined;
    const image =
        typeof profile.image === "string" ? profile.image : undefined;
    const isGoogle = providerId === "google";
    const now = Date.now();

    // Login em uma conta que já existe: registra a atividade e reativa a conta
    // se ela tinha sido desativada. A exclusão definitiva, depois de 365 dias,
    // não pode ser desfeita.
    if (existingUserId !== null) {
        const existingUser = await ctx.db.get(existingUserId);
        if (existingUser === null) {
            throw new ConvexError(
                "Não foi possível encontrar sua conta. Tente entrar de novo.",
            );
        }
        if (existingUser.purgeStartedAt !== undefined) {
            throw new ConvexError(
                "Esta conta foi encerrada por inatividade. Crie uma nova conta para continuar.",
            );
        }

        const updates: WithoutSystemFields<Doc<"users">> = {
            lastActiveAt: now,
            inactiveDays: 0,
            deactivatedAt: undefined,
        };
        if (isGoogle) {
            if (name) updates.name = name;
            if (image) updates.image = image;
        }
        await ctx.db.patch(existingUserId, updates);
        return existingUserId;
    }

    // Cadastro novo. O e-mail precisa ser único para evitar duas contas com o
    // mesmo endereço e possíveis sequestros de conta.
    if (email) {
        const existingUsers = await ctx.db
            .query("users")
            .withIndex("email", (q) => q.eq("email", email))
            .take(2);

        if (existingUsers.length > 0) {
            // O Google já verificou este e-mail, então a pessoa controla o
            // endereço. Vinculamos o Google à conta existente para que ela
            // continue com a mesma loja e os mesmos dados. A senha antiga
            // continua funcionando.
            if (
                isGoogle &&
                profile.emailVerified === true &&
                existingUsers.length === 1
            ) {
                const existingUser = existingUsers[0];
                if (existingUser.purgeStartedAt !== undefined) {
                    throw new ConvexError(
                        "Esta conta foi encerrada por inatividade. Crie uma nova conta para continuar.",
                    );
                }
                const updates: WithoutSystemFields<Doc<"users">> = {
                    lastActiveAt: now,
                    inactiveDays: 0,
                    deactivatedAt: undefined,
                };
                if (name) updates.name = name;
                if (image) updates.image = image;
                if (!existingUser.emailVerificationTime) {
                    updates.emailVerificationTime = now;
                }
                await ctx.db.patch(existingUser._id, updates);
                return existingUser._id;
            }

            throw new ConvexError(
                isGoogle
                    ? "Este e-mail já tem uma conta com senha. Entre com seu e-mail e senha."
                    : "Já existe uma conta com este e-mail. Entre com sua senha ou use o Continuar com Google.",
            );
        }
    }

    const user: WithoutSystemFields<Doc<"users">> = {};
    if (email) user.email = email;
    if (name) user.name = name;
    if (phone) user.phone = phone;
    if (image) user.image = image;
    user.lastActiveAt = now;
    user.inactiveDays = 0;
    if (isGoogle && profile.emailVerified !== false) {
        user.emailVerificationTime = now;
    }

    return await ctx.db.insert("users", user);
}
