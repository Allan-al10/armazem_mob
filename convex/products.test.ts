/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

type Test = TestConvex<typeof schema>;

const modules = import.meta.glob("./**/*.ts");

async function seedProduct(t: Test) {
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

        return { userId, storeId, productId };
    });
}

describe("products.update", () => {
    test("salva e remove o desconto por quantidade", async () => {
        const t = convexTest(schema, modules);
        const { userId, productId } = await seedProduct(t);
        const asMaria = t.withIdentity({ subject: userId });

        await asMaria.mutation(api.products.update, {
            productId,
            salePriceCents: 300,
            lowStockThreshold: 2,
            active: true,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        const withDiscount = await asMaria.query(api.products.get, { productId });
        expect(withDiscount).toMatchObject({
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        await asMaria.mutation(api.products.update, {
            productId,
            salePriceCents: 300,
            lowStockThreshold: 2,
            active: true,
            discountQuantity: 0,
            discountPriceCents: 0,
        });

        const withoutDiscount = await asMaria.query(api.products.get, { productId });
        expect(withoutDiscount).toMatchObject({
            discountQuantity: 0,
            discountPriceCents: 0,
        });
    });

    test("recusa desconto que não é menor que o preço normal", async () => {
        const t = convexTest(schema, modules);
        const { userId, productId } = await seedProduct(t);
        const asMaria = t.withIdentity({ subject: userId });

        await expect(
            asMaria.mutation(api.products.update, {
                productId,
                salePriceCents: 300,
                lowStockThreshold: 2,
                active: true,
                discountQuantity: 4,
                discountPriceCents: 1200,
            }),
        ).rejects.toThrow(/menor que R\$ 12,00/);
    });

    test("recusa desconto pela metade", async () => {
        const t = convexTest(schema, modules);
        const { userId, productId } = await seedProduct(t);
        const asMaria = t.withIdentity({ subject: userId });

        await expect(
            asMaria.mutation(api.products.update, {
                productId,
                salePriceCents: 300,
                lowStockThreshold: 2,
                active: true,
                discountQuantity: 4,
            }),
        ).rejects.toThrow(/Preencha a quantidade e o preço/);
    });

    test("preserva o desconto quando os campos não são enviados", async () => {
        const t = convexTest(schema, modules);
        const { userId, productId } = await seedProduct(t);
        const asMaria = t.withIdentity({ subject: userId });

        await asMaria.mutation(api.products.update, {
            productId,
            salePriceCents: 300,
            lowStockThreshold: 2,
            active: true,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });
        await asMaria.mutation(api.products.update, {
            productId,
            salePriceCents: 350,
            lowStockThreshold: 3,
            active: true,
        });

        const product = await asMaria.query(api.products.get, { productId });
        expect(product).toMatchObject({
            salePriceCents: 350,
            lowStockThreshold: 3,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });
    });
});
