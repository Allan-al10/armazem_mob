import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireStore } from "./lib";

export const customerValidator = v.object({
    _id: v.id("customers"),
    _creationTime: v.number(),
    storeId: v.id("stores"),
    name: v.string(),
    nameQuery: v.string(),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    // Clientes antigos não têm o campo e continuam ativos.
    active: v.optional(v.boolean()),
});

/** Um cliente sem o campo `active` é considerado ativo. */
export function isCustomerActive(customer: { active?: boolean }): boolean {
    return customer.active !== false;
}

/** Lista os clientes da loja em ordem alfabética. */
export const list = query({
    args: { includeInactive: v.optional(v.boolean()) },
    returns: v.array(customerValidator),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const customers = await ctx.db
            .query("customers")
            .withIndex("by_store", (q) => q.eq("storeId", store._id))
            .collect();

        return customers
            .filter(
                (customer) =>
                    args.includeInactive === true || isCustomerActive(customer),
            )
            .sort((a, b) => {
                if (a.nameQuery === b.nameQuery) {
                    return a._creationTime - b._creationTime;
                }
                return a.nameQuery < b.nameQuery ? -1 : 1;
            });
    },
});

/** Busca um cliente pelo ID, garantindo que pertence à loja do usuário logado. */
export const get = query({
    args: { customerId: v.id("customers") },
    returns: v.union(customerValidator, v.null()),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const customer = await ctx.db.get(args.customerId);
        if (customer === null || customer.storeId !== store._id) {
            return null;
        }
        return customer;
    },
});

/**
 * Desativa o cliente sem apagar o cadastro nem o histórico de vendas e fiados.
 * Ele deixa de aparecer nas sugestões de novas vendas.
 */
export const remove = mutation({
    args: { customerId: v.id("customers") },
    returns: v.null(),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const customer = await ctx.db.get(args.customerId);
        if (customer === null || customer.storeId !== store._id) {
            throw new ConvexError("Cliente não encontrado.");
        }

        await ctx.db.patch(customer._id, { active: false });
        return null;
    },
});

/** Volta a mostrar o cliente nas sugestões de venda. */
export const reactivate = mutation({
    args: { customerId: v.id("customers") },
    returns: v.null(),
    handler: async (ctx, args) => {
        const store = await requireStore(ctx);

        const customer = await ctx.db.get(args.customerId);
        if (customer === null || customer.storeId !== store._id) {
            throw new ConvexError("Cliente não encontrado.");
        }

        await ctx.db.patch(customer._id, { active: true });
        return null;
    },
});
