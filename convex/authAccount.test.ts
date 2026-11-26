/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { createOrUpdateAuthUser } from "./authAccount";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

describe("createOrUpdateAuthUser", () => {
    test("cria usuário por senha sem marcar o e-mail como verificado", async () => {
        const t = convexTest(schema, modules);

        const userId = await t.run(async (ctx) =>
            createOrUpdateAuthUser(ctx, {
                existingUserId: null,
                providerId: "password",
                profile: {
                    email: "  MARIA@EXAMPLE.COM ",
                    name: "Maria Souza",
                    phone: "(11) 99999-9999",
                },
            }),
        );

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user).toMatchObject({
            email: "maria@example.com",
            name: "Maria Souza",
            phone: "11999999999",
            inactiveDays: 0,
        });
        expect(user?.lastActiveAt).toEqual(expect.any(Number));
        expect(user?.emailVerificationTime).toBeUndefined();
    });

    test("cria usuário Google com e-mail verificado e imagem", async () => {
        const t = convexTest(schema, modules);

        const userId = await t.run(async (ctx) =>
            createOrUpdateAuthUser(ctx, {
                existingUserId: null,
                providerId: "google",
                profile: {
                    email: "maria@gmail.com",
                    name: "Maria Souza",
                    image: "https://example.com/maria.png",
                    emailVerified: true,
                },
            }),
        );

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user).toMatchObject({
            email: "maria@gmail.com",
            name: "Maria Souza",
            image: "https://example.com/maria.png",
        });
        expect(user?.emailVerificationTime).toEqual(expect.any(Number));
    });

    test("vincula Google verificado a uma conta existente por senha", async () => {
        const t = convexTest(schema, modules);

        const userId = await t.run(async (ctx) => {
            const id = await ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@example.com",
            });
            await ctx.db.insert("authAccounts", {
                userId: id,
                provider: "password",
                providerAccountId: "maria@example.com",
            });
            return id;
        });

        const returnedId = await t.run(async (ctx) =>
            createOrUpdateAuthUser(ctx, {
                existingUserId: null,
                providerId: "google",
                profile: {
                    email: "maria@example.com",
                    name: "Maria Atualizada",
                    image: "https://example.com/maria.png",
                    emailVerified: true,
                },
            }),
        );

        expect(returnedId).toBe(userId);

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user).toMatchObject({
            email: "maria@example.com",
            name: "Maria Atualizada",
            image: "https://example.com/maria.png",
        });
        expect(user?.emailVerificationTime).toEqual(expect.any(Number));

        const accounts = await t.run(async (ctx) =>
            ctx.db
                .query("authAccounts")
                .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
                .collect(),
        );
        expect(accounts.map((account) => account.provider)).toEqual(["password"]);
    });

    test("bloqueia Google não verificado quando o e-mail já tem conta por senha", async () => {
        const t = convexTest(schema, modules);

        await t.run(async (ctx) => {
            const userId = await ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@example.com",
            });
            await ctx.db.insert("authAccounts", {
                userId,
                provider: "password",
                providerAccountId: "maria@example.com",
            });
        });

        await expect(
            t.run(async (ctx) =>
                createOrUpdateAuthUser(ctx, {
                    existingUserId: null,
                    providerId: "google",
                    profile: {
                        email: "maria@example.com",
                        name: "Maria Souza",
                        emailVerified: false,
                    },
                }),
            ),
        ).rejects.toThrow(
            "Este e-mail já tem uma conta com senha. Entre com seu e-mail e senha.",
        );
    });

    test("bloqueia cadastro por senha quando o e-mail já tem conta Google", async () => {
        const t = convexTest(schema, modules);

        await t.run(async (ctx) => {
            const userId = await ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@gmail.com",
                emailVerificationTime: Date.now(),
            });
            await ctx.db.insert("authAccounts", {
                userId,
                provider: "google",
                providerAccountId: "google-sub-123",
            });
        });

        await expect(
            t.run(async (ctx) =>
                createOrUpdateAuthUser(ctx, {
                    existingUserId: null,
                    providerId: "password",
                    profile: {
                        email: "maria@gmail.com",
                        name: "Maria Souza",
                        phone: "11999999999",
                    },
                }),
            ),
        ).rejects.toThrow(
            "Já existe uma conta com este e-mail. Entre com sua senha ou use o Continuar com Google.",
        );
    });

    test("login Google existente atualiza nome e imagem sem trocar de usuário", async () => {
        const t = convexTest(schema, modules);

        const userId = await t.run(async (ctx) =>
            ctx.db.insert("users", {
                name: "Nome Antigo",
                email: "maria@gmail.com",
                phone: "11999999999",
            }),
        );

        const returnedId = await t.run(async (ctx) =>
            createOrUpdateAuthUser(ctx, {
                existingUserId: userId,
                providerId: "google",
                profile: {
                    email: "maria@gmail.com",
                    name: "Maria Atualizada",
                    image: "https://example.com/nova.png",
                    emailVerified: true,
                },
            }),
        );

        expect(returnedId).toBe(userId);

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user).toMatchObject({
            name: "Maria Atualizada",
            image: "https://example.com/nova.png",
            phone: "11999999999",
        });
    });
});

describe("ciclo de vida da conta no login", () => {
    test("registra atividade e reativa uma conta desativada", async () => {
        const t = convexTest(schema, modules);
        const userId = await t.run(async (ctx) =>
            ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@example.com",
                phone: "11999999999",
                lastActiveAt: Date.now() - 3 * 24 * 60 * 60 * 1000,
                inactiveDays: 3,
                deactivatedAt: Date.now() - 24 * 60 * 60 * 1000,
            }),
        );

        const before = Date.now();
        const returnedId = await t.run(async (ctx) =>
            createOrUpdateAuthUser(ctx, {
                existingUserId: userId,
                providerId: "password",
                profile: { email: "maria@example.com" },
            }),
        );
        const after = Date.now();

        expect(returnedId).toBe(userId);

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user?.deactivatedAt).toBeUndefined();
        expect(user?.inactiveDays).toBe(0);
        expect(user?.lastActiveAt).toBeGreaterThanOrEqual(before);
        expect(user?.lastActiveAt).toBeLessThanOrEqual(after);
    });

    test("bloqueia o login de conta em exclusão definitiva", async () => {
        const t = convexTest(schema, modules);
        const userId = await t.run(async (ctx) =>
            ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@example.com",
                purgeStartedAt: Date.now() - 24 * 60 * 60 * 1000,
            }),
        );

        await expect(
            t.run(async (ctx) =>
                createOrUpdateAuthUser(ctx, {
                    existingUserId: userId,
                    providerId: "password",
                    profile: { email: "maria@example.com" },
                }),
            ),
        ).rejects.toThrow(
            "Esta conta foi encerrada por inatividade. Crie uma nova conta para continuar.",
        );
    });

    test("Google verificado reativa a conta desativada ao vincular", async () => {
        const t = convexTest(schema, modules);
        const userId = await t.run(async (ctx) => {
            const id = await ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@example.com",
                lastActiveAt: Date.now() - 5 * 24 * 60 * 60 * 1000,
                inactiveDays: 5,
                deactivatedAt: Date.now() - 2 * 24 * 60 * 60 * 1000,
            });
            await ctx.db.insert("authAccounts", {
                userId: id,
                provider: "password",
                providerAccountId: "maria@example.com",
            });
            return id;
        });

        const returnedId = await t.run(async (ctx) =>
            createOrUpdateAuthUser(ctx, {
                existingUserId: null,
                providerId: "google",
                profile: {
                    email: "maria@example.com",
                    name: "Maria Souza",
                    emailVerified: true,
                },
            }),
        );

        expect(returnedId).toBe(userId);

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user?.deactivatedAt).toBeUndefined();
        expect(user?.inactiveDays).toBe(0);
        expect(user?.lastActiveAt).toEqual(expect.any(Number));
    });
});
