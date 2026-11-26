/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

type Test = TestConvex<typeof schema>;

const modules = import.meta.glob("./**/*.ts");

async function seedCustomers(t: Test) {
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

        const otherUserId = await ctx.db.insert("users", {
            name: "Seu João",
            email: "seu-joao@example.com",
        });
        const otherStoreId = await ctx.db.insert("stores", {
            ownerId: otherUserId,
            tradeName: "Mercado do João",
            cnpj: "11222333000182",
            ownerName: "João Souza",
            phone: "11988887777",
            address: {
                street: "Rua do Comércio",
                number: "20",
                district: "Centro",
                city: "São Paulo",
                state: "SP",
            },
            nextSaleNumber: 1,
        });

        const activeId = await ctx.db.insert("customers", {
            storeId,
            name: "Ana Souza",
            nameQuery: "ana souza",
            phone: "11999999999",
            active: true,
        });
        const legacyId = await ctx.db.insert("customers", {
            storeId,
            name: "Carla Lima",
            nameQuery: "carla lima",
        });
        const inactiveId = await ctx.db.insert("customers", {
            storeId,
            name: "Beto Alves",
            nameQuery: "beto alves",
            active: false,
        });
        const otherStoreCustomerId = await ctx.db.insert("customers", {
            storeId: otherStoreId,
            name: "Ana do João",
            nameQuery: "ana do joao",
            active: true,
        });

        return {
            userId,
            storeId,
            otherStoreId,
            activeId,
            legacyId,
            inactiveId,
            otherStoreCustomerId,
        };
    });
}

describe("customers.list", () => {
    test("mostra ativos e clientes antigos sem o campo active", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedCustomers(t);
        const asMaria = t.withIdentity({ subject: userId });

        const customers = await asMaria.query(api.customers.list, {});

        expect(customers.map((customer) => customer.name)).toEqual([
            "Ana Souza",
            "Carla Lima",
        ]);
        expect(customers[1].active).toBeUndefined();
    });

    test("inclui desativados quando includeInactive é verdadeiro", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedCustomers(t);
        const asMaria = t.withIdentity({ subject: userId });

        const customers = await asMaria.query(api.customers.list, {
            includeInactive: true,
        });

        expect(customers.map((customer) => customer.name)).toEqual([
            "Ana Souza",
            "Beto Alves",
            "Carla Lima",
        ]);
        expect(
            customers.find((customer) => customer.name === "Beto Alves")?.active,
        ).toBe(false);
    });
});

describe("customers.remove e reactivate", () => {
    test("desativa sem apagar o cadastro e permite reativar", async () => {
        const t = convexTest(schema, modules);
        const { userId, activeId } = await seedCustomers(t);
        const asMaria = t.withIdentity({ subject: userId });

        await asMaria.mutation(api.customers.remove, { customerId: activeId });

        const stored = await t.run(async (ctx) => ctx.db.get(activeId));
        expect(stored).toMatchObject({
            name: "Ana Souza",
            phone: "11999999999",
            active: false,
        });

        const afterRemove = await asMaria.query(api.customers.list, {});
        expect(afterRemove.map((customer) => customer.name)).toEqual([
            "Carla Lima",
        ]);

        await asMaria.mutation(api.customers.reactivate, {
            customerId: activeId,
        });

        const afterReactivate = await asMaria.query(api.customers.list, {});
        expect(afterReactivate.map((customer) => customer.name)).toEqual([
            "Ana Souza",
            "Carla Lima",
        ]);
    });

    test("recusa desativar cliente de outra loja", async () => {
        const t = convexTest(schema, modules);
        const { userId, otherStoreCustomerId } = await seedCustomers(t);
        const asMaria = t.withIdentity({ subject: userId });

        await expect(
            asMaria.mutation(api.customers.remove, {
                customerId: otherStoreCustomerId,
            }),
        ).rejects.toThrow("Cliente não encontrado.");

        await expect(
            asMaria.mutation(api.customers.reactivate, {
                customerId: otherStoreCustomerId,
            }),
        ).rejects.toThrow("Cliente não encontrado.");
    });
});
