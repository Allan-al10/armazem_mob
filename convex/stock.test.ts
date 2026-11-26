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

async function seedProduct(
    t: Test,
    userId: Id<"users">,
    options?: { quantity?: number; unit?: "unidade" | "kg" | "pacote" },
) {
    const asUser = t.withIdentity({ subject: userId });
    const unit = options?.unit ?? "unidade";
    const quantity = options?.quantity ?? 10;

    return await asUser.mutation(api.stock.registerEntry, {
        newProductName: unit === "kg" ? "Tomate" : "Planta",
        newProductUnit: unit,
        quantity,
        boxTotalCostCents: Math.round(quantity * 100),
        unitCostCents: 100,
        salePriceCents: 300,
        arrivedAt: Date.now(),
    });
}

async function readMovements(t: Test, productId: Id<"products">) {
    return await t.run(
        async (ctx) =>
            await ctx.db
                .query("stockMovements")
                .withIndex("by_product", (q) => q.eq("productId", productId))
                .collect(),
    );
}

describe("stock.registerLoss", () => {
    test("registra a quantidade perdida, o motivo e a observação", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });
        const productId = await seedProduct(t, userId);

        await asMaria.mutation(api.stock.registerLoss, {
            productId,
            quantity: 3,
            reason: "Planta morreu",
            note: "Ficou no sol da tarde",
        });

        expect(await readProduct(t, productId)).toMatchObject({ stockQty: 7 });

        const movements = await readMovements(t, productId);
        const loss = movements.find((movement) => movement.type === "perda");
        expect(loss).toMatchObject({
            type: "perda",
            quantity: -3,
            balanceAfter: 7,
            reason: "Planta morreu",
            note: "Ficou no sol da tarde",
        });

        const history = await asMaria.query(api.stock.history, { productId });
        expect(history.movements.find((movement) => movement.type === "perda")).toMatchObject({
            quantity: -3,
            balanceAfter: 7,
            reason: "Planta morreu",
            note: "Ficou no sol da tarde",
        });
    });

    test("aceita quantidade fracionada em quilos", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });
        const productId = await seedProduct(t, userId, { unit: "kg", quantity: 2.5 });

        await asMaria.mutation(api.stock.registerLoss, {
            productId,
            quantity: 1.25,
            reason: "Passou da validade",
        });

        expect(await readProduct(t, productId)).toMatchObject({ stockQty: 1.25 });

        const movements = await readMovements(t, productId);
        const loss = movements.find((movement) => movement.type === "perda");
        expect(loss).toMatchObject({
            quantity: -1.25,
            balanceAfter: 1.25,
            reason: "Passou da validade",
        });
    });

    test("recusa baixa maior que o estoque e não altera o saldo", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });
        const productId = await seedProduct(t, userId);

        await expect(
            asMaria.mutation(api.stock.registerLoss, {
                productId,
                quantity: 11,
                reason: "Quebrou",
            }),
        ).rejects.toThrow(/maior que o estoque/);

        expect(await readProduct(t, productId)).toMatchObject({ stockQty: 10 });
        const movements = await readMovements(t, productId);
        expect(movements.filter((movement) => movement.type === "perda")).toHaveLength(0);
    });

    test("recusa quantidade zero ou fracionada em unidades", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });
        const productId = await seedProduct(t, userId);

        await expect(
            asMaria.mutation(api.stock.registerLoss, {
                productId,
                quantity: 0,
                reason: "Quebrou",
            }),
        ).rejects.toThrow(/quantidade inteira/);

        await expect(
            asMaria.mutation(api.stock.registerLoss, {
                productId,
                quantity: 1.5,
                reason: "Quebrou",
            }),
        ).rejects.toThrow(/quantidade inteira/);

        expect(await readProduct(t, productId)).toMatchObject({ stockQty: 10 });
    });

    test("exige o motivo da baixa", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });
        const productId = await seedProduct(t, userId);

        await expect(
            asMaria.mutation(api.stock.registerLoss, {
                productId,
                quantity: 1,
                reason: "   ",
            }),
        ).rejects.toThrow(/Escolha o motivo da baixa/);
    });

    test("recusa observação muito comprida", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });
        const productId = await seedProduct(t, userId);

        await expect(
            asMaria.mutation(api.stock.registerLoss, {
                productId,
                quantity: 1,
                reason: "Quebrou",
                note: "a".repeat(201),
            }),
        ).rejects.toThrow(/observação está muito comprida/);
    });

    test("não deixa registrar baixa em produto de outra loja", async () => {
        const t = convexTest(schema, modules);
        const { userId } = await seedUserAndStore(t);
        const asMaria = t.withIdentity({ subject: userId });

        const { productId } = await t.run(async (ctx) => {
            const otherUserId = await ctx.db.insert("users", {
                name: "João",
                email: "joao@example.com",
            });
            const otherStoreId = await ctx.db.insert("stores", {
                ownerId: otherUserId,
                tradeName: "Loja do João",
                cnpj: "99888777000166",
                ownerName: "João Silva",
                phone: "11888888888",
                address: {
                    street: "Rua das Flores",
                    number: "20",
                    district: "Centro",
                    city: "São Paulo",
                    state: "SP",
                },
                nextSaleNumber: 1,
            });
            const otherProductId = await ctx.db.insert("products", {
                storeId: otherStoreId,
                name: "Planta do João",
                nameQuery: "planta do joao",
                unit: "unidade",
                stockQty: 5,
                lastUnitCostCents: 100,
                salePriceCents: 300,
                lowStockThreshold: 2,
                active: true,
            });
            return { productId: otherProductId };
        });

        await expect(
            asMaria.mutation(api.stock.registerLoss, {
                productId,
                quantity: 1,
                reason: "Quebrou",
            }),
        ).rejects.toThrow(/Produto não encontrado/);
    });
});
