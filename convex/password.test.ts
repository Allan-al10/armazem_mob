/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { Scrypt } from "lucia";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

describe("password.checkPassword", () => {
    test("distingue senha correta, senha errada e conta inexistente", async () => {
        const t = convexTest(schema, modules);
        const secret = await new Scrypt().hash("Senha12345");

        await t.run(async (ctx) => {
            const userId = await ctx.db.insert("users", {
                name: "Teste Check",
                email: "check@example.com",
            });
            await ctx.db.insert("authAccounts", {
                userId,
                provider: "password",
                providerAccountId: "check@example.com",
                secret,
            });
        });

        await expect(
            t.action(api.password.checkPassword, {
                email: "CHECK@example.com",
                password: "Senha12345",
            }),
        ).resolves.toBe("ok");

        await expect(
            t.action(api.password.checkPassword, {
                email: "check@example.com",
                password: "errada",
            }),
        ).resolves.toBe("invalid");

        await expect(
            t.action(api.password.checkPassword, {
                email: "nao-existe@example.com",
                password: "Senha12345",
            }),
        ).resolves.toBe("not-found");
    });
});
