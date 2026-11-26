import { ConvexError, v } from "convex/values";
import { validateQuantityDiscount } from "../src/lib/discount";
import { mutation, query } from "./_generated/server";
import { requireStore } from "./lib";
import { productUnitValidator } from "./validators";

const MAX_PRICE_CENTS = 100_000_000; // R$ 1.000.000,00

const productValidator = v.object({
    _id: v.id("products"),
    _creationTime: v.number(),
    storeId: v.id("stores"),
    name: v.string(),
    nameQuery: v.string(),
    unit: productUnitValidator,
    stockQty: v.number(),
    lastUnitCostCents: v.number(),
    salePriceCents: v.number(),
    lowStockThreshold: v.number(),
    active: v.boolean(),
    discountQuantity: v.optional(v.number()),
    discountPriceCents: v.optional(v.number()),
});

/** Lista os produtos da loja em ordem alfabética. */
export const list = query({
    args: { includeInactive: v.optional(v.boolean()) },
    returns: v.array(productValidator),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const products = await ctx.db
            .query("products")
            .withIndex("by_store", (q) => q.eq("storeId", store._id))
            .collect();

        return products
            .filter(
                (product) =>
                    args.includeInactive === true || product.active,
            )
            .sort((a, b) => {
                if (a.nameQuery === b.nameQuery) return a._creationTime - b._creationTime;
                return a.nameQuery < b.nameQuery ? -1 : 1;
            });
    },
});

/** Busca um produto da loja. Retorna null se não existir ou for de outra loja. */
export const get = query({
    args: { productId: v.id("products") },
    returns: v.union(productValidator, v.null()),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const product = await ctx.db.get(args.productId);
        if (product === null || product.storeId !== store._id) {
            return null;
        }
        return product;
    },
});

/** Edita preço de venda e limite de estoque baixo. */
export const update = mutation({
    args: {
        productId: v.id("products"),
        salePriceCents: v.number(),
        lowStockThreshold: v.number(),
        active: v.boolean(),
        // Omitir os dois campos preserva o desconto atual. Enviar 0 nos dois
        // remove o desconto. Enviar só um deles é inválido.
        discountQuantity: v.optional(v.number()),
        discountPriceCents: v.optional(v.number()),
    },
    returns: v.null(),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const product = await ctx.db.get(args.productId);
        if (product === null || product.storeId !== store._id) {
            throw new ConvexError("Produto não encontrado.");
        }

        if (!Number.isFinite(args.salePriceCents) || args.salePriceCents < 0) {
            throw new ConvexError("Digite um preço de venda válido.");
        }
        if (args.salePriceCents > MAX_PRICE_CENTS) {
            throw new ConvexError("O preço de venda está alto demais. Confira o valor.");
        }
        if (!Number.isFinite(args.lowStockThreshold) || args.lowStockThreshold < 0) {
            throw new ConvexError("Digite um aviso de estoque baixo válido.");
        }
        if (product.unit !== "kg" && !Number.isInteger(args.lowStockThreshold)) {
            throw new ConvexError("O aviso de estoque baixo precisa ser um número inteiro.");
        }

        const salePriceCents = Math.round(args.salePriceCents);
        const hasDiscountArgs =
            args.discountQuantity !== undefined || args.discountPriceCents !== undefined;
        if (
            hasDiscountArgs &&
            (args.discountQuantity === undefined || args.discountPriceCents === undefined)
        ) {
            throw new ConvexError(
                "Preencha a quantidade e o preço do desconto, ou deixe os dois em branco.",
            );
        }

        const rawDiscountQuantity = hasDiscountArgs
            ? args.discountQuantity ?? 0
            : product.discountQuantity ?? 0;
        const discountQuantity = Math.round(rawDiscountQuantity * 1000) / 1000;
        const discountPriceCents = Math.round(
            hasDiscountArgs
                ? args.discountPriceCents ?? 0
                : product.discountPriceCents ?? 0,
        );
        const discountValidation = validateQuantityDiscount({
            discountQuantity: rawDiscountQuantity,
            discountPriceCents,
            salePriceCents,
            unit: product.unit,
        });
        if (discountValidation.message) {
            throw new ConvexError(discountValidation.message);
        }

        await ctx.db.patch(product._id, {
            salePriceCents,
            lowStockThreshold: args.lowStockThreshold,
            active: args.active,
            discountQuantity,
            discountPriceCents,
        });
        return null;
    },
});

/**
 * Exclui um produto da lista sem apagar o histórico de vendas e entradas.
 * O produto deixa de aparecer para novas vendas e novas entradas.
 */
export const remove = mutation({
    args: { productId: v.id("products") },
    returns: v.null(),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const product = await ctx.db.get(args.productId);
        if (product === null || product.storeId !== store._id) {
            throw new ConvexError("Produto não encontrado.");
        }

        await ctx.db.patch(product._id, { active: false });
        return null;
    },
});

/** Volta a mostrar o produto nas vendas e entradas de mercadoria. */
export const reactivate = mutation({
    args: { productId: v.id("products") },
    returns: v.null(),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const product = await ctx.db.get(args.productId);
        if (product === null || product.storeId !== store._id) {
            throw new ConvexError("Produto não encontrado.");
        }

        await ctx.db.patch(product._id, { active: true });
        return null;
    },
});
