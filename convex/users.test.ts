/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

type Test = TestConvex<typeof schema>;

const modules = import.meta.glob("./**/*.ts");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

async function seedUserLifecycle(t: Test) {
    return await t.run(async (ctx) => {
        const userId = await ctx.db.insert("users", {
            name: "Dona Maria",
            email: "dona-maria@example.com",
        });
        const storeId = await ctx.db.insert("stores", {
            ownerId: userId,
            tradeName: "Armazém da Maria",
            cnpj: "11222333000181",
            ownerName: "Maria Souza",
            phone: "11999999999",
            address: {
                street: "Rua do Comércio",
                number: "10",
                district: "Centro",
                city: "São Paulo",
                state: "SP",
            },
            nextSaleNumber: 1,
        });
        const productId = await ctx.db.insert("products", {
            storeId,
            name: "Planta",
            nameQuery: "planta",
            unit: "unidade",
            stockQty: 10,
            lastUnitCostCents: 100,
            salePriceCents: 300,
            lowStockThreshold: 2,
            active: true,
        });
        const customerId = await ctx.db.insert("customers", {
            storeId,
            name: "Ana Souza",
            nameQuery: "ana souza",
            active: true,
        });
        await ctx.db.insert("pushTokens", {
            userId,
            storeId,
            token: "ExponentPushToken[teste-da-maria]",
            platform: "android",
            createdAt: Date.now(),
            updatedAt: Date.now(),
        });
        const sessionId = await ctx.db.insert("authSessions", {
            userId,
            expirationTime: Date.now() + DAY,
        });
        await ctx.db.insert("authRefreshTokens", {
            sessionId,
            expirationTime: Date.now() + DAY,
        });

        return { userId, storeId, productId, customerId, sessionId };
    });
}

describe("users.accountStatus", () => {
    test("informa que o e-mail ainda não tem conta", async () => {
        const t = convexTest(schema, modules);

        const status = await t.query(api.users.accountStatus, {
            email: "nova@example.com",
        });

        expect(status).toEqual({
            exists: false,
            hasPassword: false,
            hasGoogle: false,
        });
    });

    test("normaliza o e-mail e detecta conta com senha", async () => {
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

        const status = await t.query(api.users.accountStatus, {
            email: "  MARIA@EXAMPLE.COM ",
        });

        expect(status).toEqual({
            exists: true,
            hasPassword: true,
            hasGoogle: false,
        });
    });

    test("detecta conta criada somente com Google", async () => {
        const t = convexTest(schema, modules);

        await t.run(async (ctx) => {
            const userId = await ctx.db.insert("users", {
                name: "Maria Souza",
                email: "maria@gmail.com",
            });
            await ctx.db.insert("authAccounts", {
                userId,
                provider: "google",
                providerAccountId: "google-sub-123",
            });
        });

        const status = await t.query(api.users.accountStatus, {
            email: "maria@gmail.com",
        });

        expect(status).toEqual({
            exists: true,
            hasPassword: false,
            hasGoogle: true,
        });
    });

    test("detecta quando a mesma conta tem senha e Google", async () => {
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
            await ctx.db.insert("authAccounts", {
                userId,
                provider: "google",
                providerAccountId: "google-sub-123",
            });
        });

        const status = await t.query(api.users.accountStatus, {
            email: "maria@example.com",
        });

        expect(status).toEqual({
            exists: true,
            hasPassword: true,
            hasGoogle: true,
        });
    });
});

describe("users.current", () => {
    test("devolve a última atividade e o contador de dias", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserLifecycle(t);
        await t.run(async (ctx) => {
            await ctx.db.patch(userId, {
                lastActiveAt: 1_700_000_000_000,
                inactiveDays: 7,
            });
        });
        const asMaria = t.withIdentity({ subject: userId });

        const me = await asMaria.query(api.users.current, {});

        expect(me).toMatchObject({
            name: "Dona Maria",
            email: "dona-maria@example.com",
            lastActiveAt: 1_700_000_000_000,
            inactiveDays: 7,
            deactivatedAt: null,
            purgeStartedAt: null,
        });
    });
});

describe("users.registerActivity", () => {
    test("atualiza a última atividade e zera o contador", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserLifecycle(t);
        await t.run(async (ctx) => {
            await ctx.db.patch(userId, {
                lastActiveAt: Date.now() - 2 * HOUR,
                inactiveDays: 3,
            });
        });
        const asMaria = t.withIdentity({ subject: userId });

        const before = Date.now();
        await asMaria.mutation(api.users.registerActivity, {});
        const after = Date.now();

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user?.inactiveDays).toBe(0);
        expect(user?.lastActiveAt).toBeGreaterThanOrEqual(before);
        expect(user?.lastActiveAt).toBeLessThanOrEqual(after);
    });

    test("não grava de novo dentro de uma hora", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserLifecycle(t);
        const lastActiveAt = Date.now() - 10 * 60 * 1000;
        await t.run(async (ctx) => {
            await ctx.db.patch(userId, { lastActiveAt, inactiveDays: 2 });
        });
        const asMaria = t.withIdentity({ subject: userId });

        await asMaria.mutation(api.users.registerActivity, {});

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user?.lastActiveAt).toBe(lastActiveAt);
        expect(user?.inactiveDays).toBe(2);
    });

    test("não reativa conta desativada", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserLifecycle(t);
        const deactivatedAt = Date.now() - DAY;
        const lastActiveAt = Date.now() - DAY;
        await t.run(async (ctx) => {
            await ctx.db.patch(userId, { deactivatedAt, lastActiveAt });
        });
        const asMaria = t.withIdentity({ subject: userId });

        await asMaria.mutation(api.users.registerActivity, {});

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user?.deactivatedAt).toBe(deactivatedAt);
        expect(user?.lastActiveAt).toBe(lastActiveAt);
    });
});

describe("users.deactivateAccount", () => {
    test("desativa a conta, remove sessões e mantém loja e dados", async () => {
        const t = convexTest(schema, modules);
        const { userId, storeId, productId, customerId } =
            await seedUserLifecycle(t);
        const asMaria = t.withIdentity({ subject: userId });

        await asMaria.mutation(api.users.deactivateAccount, {});

        const remaining = await t.run(async (ctx) => ({
            user: await ctx.db.get(userId),
            store: await ctx.db.get(storeId),
            product: await ctx.db.get(productId),
            customer: await ctx.db.get(customerId),
            pushTokens: await ctx.db.query("pushTokens").collect(),
            sessions: await ctx.db.query("authSessions").collect(),
            refreshTokens: await ctx.db.query("authRefreshTokens").collect(),
        }));

        expect(remaining.user?.deactivatedAt).toEqual(expect.any(Number));
        expect(remaining.user?.inactiveDays).toBe(0);
        expect(remaining.store).not.toBeNull();
        expect(remaining.product).not.toBeNull();
        expect(remaining.customer).not.toBeNull();
        expect(remaining.pushTokens).toHaveLength(0);
        expect(remaining.sessions).toHaveLength(0);
        expect(remaining.refreshTokens).toHaveLength(0);

        // As funções de estoque bloqueiam a conta desativada até entrar de novo.
        await expect(asMaria.query(api.products.list, {})).rejects.toThrow(
            "Esta conta está desativada. Entre de novo para reativar.",
        );
    });

    test("bloqueia o uso quando a exclusão definitiva já começou", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserLifecycle(t);
        await t.run(async (ctx) => {
            await ctx.db.patch(userId, { purgeStartedAt: Date.now() });
        });
        const asMaria = t.withIdentity({ subject: userId });

        await expect(asMaria.query(api.products.list, {})).rejects.toThrow(
            "Esta conta foi encerrada por inatividade. Crie uma nova conta para continuar.",
        );
    });
});
