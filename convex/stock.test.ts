/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

type Test = TestConvex<typeof schema>;

const modules = import.meta.glob("./**/*.ts");

async function seedUserAndStore(t: Test) {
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

        return { userId, storeId };
    });
}

async function readProduct(t: Test, productId: Id<"products">) {
    return await t.run(async (ctx) => await ctx.db.get(productId));
}

describe("stock.registerEntry", () => {
    test("salva o desconto ao criar um produto novo", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });

        const productId = await asMaria.mutation(api.stock.registerEntry, {
            newProductName: "Planta",
            newProductUnit: "unidade",
            quantity: 10,
            boxTotalCostCents: 1000,
            unitCostCents: 100,
            salePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
            arrivedAt: Date.now(),
        });

        expect(await readProduct(t, productId)).toMatchObject({
            name: "Planta",
            discountQuantity: 4,
            discountPriceCents: 1000,
        });
    });

    test("atualiza o desconto ao registrar nova entrada em produto existente", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });

        const productId = await asMaria.mutation(api.stock.registerEntry, {
            newProductName: "Planta",
            newProductUnit: "unidade",
            quantity: 10,
            boxTotalCostCents: 1000,
            unitCostCents: 100,
            salePriceCents: 300,
            arrivedAt: Date.now(),
        });

        await asMaria.mutation(api.stock.registerEntry, {
            productId,
            quantity: 5,
            boxTotalCostCents: 500,
            unitCostCents: 100,
            salePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
            arrivedAt: Date.now(),
        });

        expect(await readProduct(t, productId)).toMatchObject({
            stockQty: 15,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });
    });

    test("recusa desconto que não traz economia", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });

        await expect(
            asMaria.mutation(api.stock.registerEntry, {
                newProductName: "Planta",
                newProductUnit: "unidade",
                quantity: 10,
                boxTotalCostCents: 1000,
                unitCostCents: 100,
                salePriceCents: 300,
                discountQuantity: 4,
                discountPriceCents: 1300,
                arrivedAt: Date.now(),
            }),
        ).rejects.toThrow(/menor que R\$ 12,00/);
    });
});
