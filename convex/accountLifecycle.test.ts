/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import { ACCOUNT_INACTIVE_LIMIT_DAYS } from "../src/lib/account";
import { internal } from "./_generated/api";
import schema from "./schema";

type Test = TestConvex<typeof schema>;

const modules = import.meta.glob("./**/*.ts");
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 24, 3, 0, 0);

async function seedAccount(
    t: Test,
    options: {
        email: string;
        cnpj: string;
        lastActiveAt?: number;
    },
) {
    return await t.run(async (ctx) => {
        const userId = await ctx.db.insert("users", {
            name: "Dona Maria",
            email: options.email,
            ...(options.lastActiveAt !== undefined
                ? { lastActiveAt: options.lastActiveAt, inactiveDays: 5 }
                : {}),
        });
        const storeId = await ctx.db.insert("stores", {
            ownerId: userId,
            tradeName: "Armazém da Maria",
            cnpj: options.cnpj,
            ownerName: "Maria Souza",
            phone: "11999999999",
            address: {
                street: "Rua do Comércio",
                number: "10",
                district: "Centro",
                city: "São Paulo",
                state: "SP",
            },
            nextSaleNumber: 2,
        });
        const customerId = await ctx.db.insert("customers", {
            storeId,
            name: "Ana Souza",
            nameQuery: "ana souza",
            phone: "11988887777",
            active: true,
        });
        const productId = await ctx.db.insert("products", {
            storeId,
            name: "Arroz 5 kg",
            nameQuery: "arroz 5 kg",
            unit: "unidade",
            stockQty: 8,
            lastUnitCostCents: 400,
            salePriceCents: 500,
            lowStockThreshold: 2,
            active: true,
        });
        const saleId = await ctx.db.insert("sales", {
            storeId,
            customerId,
            number: 1,
            customerName: "Ana Souza",
            customerPhone: "11988887777",
            totalCents: 500,
            paymentMethod: "cash",
            status: "completed",
            createdAt: NOW - DAY,
        });
        await ctx.db.insert("saleItems", {
            saleId,
            productId,
            productName: "Arroz 5 kg",
            unit: "unidade",
            quantity: 1,
            unitPriceCents: 500,
            unitCostCents: 400,
            subtotalCents: 500,
        });
        const creditId = await ctx.db.insert("credits", {
            storeId,
            saleId,
            customerId,
            customerName: "Ana Souza",
            phone: "11988887777",
            address: "Rua do Comércio, 10, Centro, São Paulo",
            totalCents: 500,
            paidCents: 0,
            dueDate: NOW,
            status: "open",
            createdAt: NOW - DAY,
        });
        await ctx.db.insert("creditPayments", {
            creditId,
            amountCents: 100,
            method: "cash",
            paidAt: NOW - DAY,
        });
        await ctx.db.insert("stockEntries", {
            storeId,
            productId,
            quantity: 8,
            boxTotalCostCents: 3200,
            unitCostCents: 400,
            salePriceCents: 500,
            arrivedAt: NOW - DAY,
        });
        await ctx.db.insert("stockMovements", {
            storeId,
            productId,
            type: "entrada",
            quantity: 8,
            balanceAfter: 8,
            createdAt: NOW - DAY,
        });
        await ctx.db.insert("pushTokens", {
            userId,
            storeId,
            token: "ExponentPushToken[teste-da-maria]",
            platform: "android",
            createdAt: NOW - DAY,
            updatedAt: NOW - DAY,
        });
        const accountId = await ctx.db.insert("authAccounts", {
            userId,
            provider: "password",
            providerAccountId: options.email,
        });
        await ctx.db.insert("authVerificationCodes", {
            accountId,
            provider: "password",
            code: "123456",
            expirationTime: NOW + DAY,
        });
        await ctx.db.insert("authRateLimits", {
            identifier: accountId,
            lastAttemptTime: NOW - DAY,
            attemptsLeft: 3,
        });
        const sessionId = await ctx.db.insert("authSessions", {
            userId,
            expirationTime: NOW + DAY,
        });
        await ctx.db.insert("authRefreshTokens", {
            sessionId,
            expirationTime: NOW + DAY,
        });
        await ctx.db.insert("authVerifiers", {
            sessionId,
            signature: "assinatura-de-teste",
        });

        return { userId, storeId, productId, customerId, saleId, creditId };
    });
}

describe("accountLifecycle.refreshInactiveAccounts", () => {
    test("inicializa contas antigas sem lastActiveAt e não as apaga", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedAccount(t, {
            email: "antiga@example.com",
            cnpj: "11222333000181",
        });

        await t.mutation(internal.accountLifecycle.refreshInactiveAccounts, {
            now: NOW,
        });

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user).toMatchObject({
            lastActiveAt: NOW,
            inactiveDays: 0,
        });
        expect(user?.purgeStartedAt).toBeUndefined();
    });

    test("atualiza o contador diário sem apagar antes de 365 dias", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedAccount(t, {
            email: "quase@example.com",
            cnpj: "11222333000182",
            lastActiveAt: NOW - 364 * DAY,
        });

        await t.mutation(internal.accountLifecycle.refreshInactiveAccounts, {
            now: NOW,
        });

        const user = await t.run(async (ctx) => ctx.db.get(userId));
        expect(user).toMatchObject({ inactiveDays: 364 });
        expect(user?.purgeStartedAt).toBeUndefined();
    });
});

describe("accountLifecycle.purgeAccount", () => {
    test("apaga a conta e todos os dados depois de 365 dias", async () => {
        const t = convexTest(schema, modules);
        const account = await seedAccount(t, {
            email: "inativa@example.com",
            cnpj: "11222333000183",
            lastActiveAt: NOW - ACCOUNT_INACTIVE_LIMIT_DAYS * DAY,
        });

        vi.useFakeTimers();
        try {
            await t.mutation(internal.accountLifecycle.refreshInactiveAccounts, {
                now: NOW,
            });
            await t.finishAllScheduledFunctions(vi.runAllTimers);
        } finally {
            vi.useRealTimers();
        }

        const remaining = await t.run(async (ctx) => ({
            user: await ctx.db.get(account.userId),
            stores: await ctx.db.query("stores").collect(),
            products: await ctx.db.query("products").collect(),
            customers: await ctx.db.query("customers").collect(),
            sales: await ctx.db.query("sales").collect(),
            saleItems: await ctx.db.query("saleItems").collect(),
            credits: await ctx.db.query("credits").collect(),
            creditPayments: await ctx.db.query("creditPayments").collect(),
            stockEntries: await ctx.db.query("stockEntries").collect(),
            stockMovements: await ctx.db.query("stockMovements").collect(),
            pushTokens: await ctx.db.query("pushTokens").collect(),
            authSessions: await ctx.db.query("authSessions").collect(),
            authRefreshTokens: await ctx.db.query("authRefreshTokens").collect(),
            authAccounts: await ctx.db.query("authAccounts").collect(),
            authVerificationCodes: await ctx.db
                .query("authVerificationCodes")
                .collect(),
            authVerifiers: await ctx.db.query("authVerifiers").collect(),
            authRateLimits: await ctx.db.query("authRateLimits").collect(),
        }));

        expect(remaining.user).toBeNull();
        expect(remaining.stores).toHaveLength(0);
        expect(remaining.products).toHaveLength(0);
        expect(remaining.customers).toHaveLength(0);
        expect(remaining.sales).toHaveLength(0);
        expect(remaining.saleItems).toHaveLength(0);
        expect(remaining.credits).toHaveLength(0);
        expect(remaining.creditPayments).toHaveLength(0);
        expect(remaining.stockEntries).toHaveLength(0);
        expect(remaining.stockMovements).toHaveLength(0);
        expect(remaining.pushTokens).toHaveLength(0);
        expect(remaining.authSessions).toHaveLength(0);
        expect(remaining.authRefreshTokens).toHaveLength(0);
        expect(remaining.authAccounts).toHaveLength(0);
        expect(remaining.authVerificationCodes).toHaveLength(0);
        expect(remaining.authVerifiers).toHaveLength(0);
        expect(remaining.authRateLimits).toHaveLength(0);
    });

    test("não apaga os dados de outra loja", async () => {
        const t = convexTest(schema, modules);
        const inactive = await seedAccount(t, {
            email: "inativa@example.com",
            cnpj: "11222333000184",
            lastActiveAt: NOW - ACCOUNT_INACTIVE_LIMIT_DAYS * DAY,
        });
        const active = await seedAccount(t, {
            email: "ativa@example.com",
            cnpj: "11222333000185",
            lastActiveAt: NOW - DAY,
        });

        vi.useFakeTimers();
        try {
            await t.mutation(internal.accountLifecycle.refreshInactiveAccounts, {
                now: NOW,
            });
            await t.finishAllScheduledFunctions(vi.runAllTimers);
        } finally {
            vi.useRealTimers();
        }

        const remaining = await t.run(async (ctx) => ({
            inactiveUser: await ctx.db.get(inactive.userId),
            activeUser: await ctx.db.get(active.userId),
            activeStore: await ctx.db.get(active.storeId),
            activeProduct: await ctx.db.get(active.productId),
            activeCustomer: await ctx.db.get(active.customerId),
        }));

        expect(remaining.inactiveUser).toBeNull();
        expect(remaining.activeUser).not.toBeNull();
        expect(remaining.activeStore).not.toBeNull();
        expect(remaining.activeProduct).not.toBeNull();
        expect(remaining.activeCustomer).not.toBeNull();
    });
});
