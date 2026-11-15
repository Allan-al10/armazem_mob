/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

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
