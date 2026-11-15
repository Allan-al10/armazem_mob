import Google from "@auth/core/providers/google";
import { Password } from "@convex-dev/auth/providers/Password";
import {
    convexAuth,
    type AuthProviderConfig,
} from "@convex-dev/auth/server";
import type { GenericMutationCtx } from "convex/server";
import { ConvexError } from "convex/values";
import { isValidEmail, isValidPhone, onlyDigits } from "../src/lib/validation";
import type { DataModel } from "./_generated/dataModel";
import { createOrUpdateAuthUser } from "./authAccount";
import { googleClientId, googleClientSecret } from "./googleConfig";

const providers: AuthProviderConfig[] = [
    Password<DataModel>({
        profile(params) {
            const email = String(params.email ?? "").trim().toLowerCase();

            // O profile também é chamado no login; nesse caso só o e-mail existe.
            if (params.flow !== "signUp") {
                return { email };
            }

            const name = String(params.name ?? "").trim();
            const phone = onlyDigits(String(params.phone ?? ""));

            if (!name || !isValidEmail(email)) {
                throw new ConvexError("Digite seu nome completo e um e-mail válido.");
            }
            if (!isValidPhone(phone)) {
                throw new ConvexError("Digite um telefone com DDD. Exemplo: (11) 91234-5678.");
            }

            return { email, name, phone };
        },
        validatePasswordRequirements(password) {
            if (password.length < 8) {
                throw new ConvexError("A senha precisa ter pelo menos 8 caracteres.");
            }
        },
    }),
];

if (googleClientId && googleClientSecret) {
    providers.push(
        Google({
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            // O vínculo é tratado manualmente no callback abaixo. Nunca
            // vinculamos automaticamente contas por e-mail, porque o cadastro
            // por senha não confirma a posse do endereço.
            allowDangerousEmailAccountLinking: false,
            profile(profile) {
                const email = profile.email?.trim().toLowerCase();
                if (!email) {
                    throw new ConvexError("Não foi possível obter o e-mail da conta Google.");
                }

                return {
                    id: profile.sub,
                    name: profile.name,
                    email,
                    image: profile.picture,
                    emailVerified: profile.email_verified,
                };
            },
        }),
    );
}

function matchesOrigin(redirectTo: string, origin: string): boolean {
    if (!origin || !redirectTo.startsWith(origin)) return false;
    const after = redirectTo[origin.length];
    return after === undefined || after === "?" || after === "/";
}

function readRedirectConfig() {
    const siteUrl = (process.env.SITE_URL ?? "").replace(/\/$/, "");
    const additionalRedirectOrigins = (
        process.env.AUTH_REDIRECT_ORIGINS ?? ""
    )
        .split(",")
        .map((origin) => origin.trim().replace(/\/$/, ""))
        .filter(Boolean);
    return { siteUrl, additionalRedirectOrigins };
}

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
    providers,
    callbacks: {
        // O app roda no APK (scheme `estoquefacil://`) e no navegador
        // (por exemplo, `http://localhost:8081` ou `http://localhost:8082`).
        // O callback aceita os dois destinos sem afrouxar a validação para
        // qualquer URL externa.
        async redirect({ redirectTo }) {
            const { siteUrl, additionalRedirectOrigins } =
                readRedirectConfig();
            if (redirectTo.startsWith("?") || redirectTo.startsWith("/")) {
                return siteUrl ? `${siteUrl}${redirectTo}` : redirectTo;
            }
            if (matchesOrigin(redirectTo, siteUrl)) {
                return redirectTo;
            }
            if (
                additionalRedirectOrigins.some((origin) =>
                    matchesOrigin(redirectTo, origin),
                )
            ) {
                return redirectTo;
            }
            throw new Error(
                `Invalid redirectTo ${redirectTo} for configured SITE_URL: ${siteUrl}`,
            );
        },
        async createOrUpdateUser(ctx, { existingUserId, provider, profile }) {
            // O callback recebe um contexto genérico do Convex Auth; usamos o
            // DataModel do app para acessar o índice de e-mail da tabela users.
            return await createOrUpdateAuthUser(
                ctx as unknown as GenericMutationCtx<DataModel>,
                {
                    existingUserId,
                    providerId: provider.id,
                    profile,
                },
            );
        },
    },
});
