import { v } from "convex/values";
import { query } from "./_generated/server";
import { googleEnabled } from "./googleConfig";

/**
 * Informa ao app quais provedores OAuth estão configurados no servidor.
 * Assim a tela de entrada não mostra um botão do Google que ainda não pode
 * funcionar por falta das credenciais.
 */
export const providers = query({
    args: {},
    returns: v.object({ google: v.boolean() }),
    handler: async () => ({ google: googleEnabled }),
});
