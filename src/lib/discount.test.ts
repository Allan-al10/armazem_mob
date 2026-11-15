import { describe, expect, test } from "vitest";
import {
    calculateLinePricing,
    calculateLineSubtotalCents,
    hasQuantityDiscount,
    quantityDiscountLabel,
    validateQuantityDiscount,
} from "./discount";

describe("hasQuantityDiscount", () => {
    test("exige quantidade e preço positivos", () => {
        expect(hasQuantityDiscount(4, 1000)).toBe(true);
        expect(hasQuantityDiscount(0, 1000)).toBe(false);
        expect(hasQuantityDiscount(4, 0)).toBe(false);
        expect(hasQuantityDiscount(undefined, 1000)).toBe(false);
        expect(hasQuantityDiscount(Number.NaN, 1000)).toBe(false);
    });
});

describe("validateQuantityDiscount", () => {
    test("aceita campos vazios como sem desconto", () => {
        expect(
            validateQuantityDiscount({
                discountQuantity: 0,
                discountPriceCents: 0,
                salePriceCents: 300,
                unit: "unidade",
            }),
        ).toEqual({ quantityError: null, priceError: null, message: null });
    });

    test("valida o exemplo 4 unidades por R$ 10,00 com preço unitário de R$ 3,00", () => {
        expect(
            validateQuantityDiscount({
                discountQuantity: 4,
                discountPriceCents: 1000,
                salePriceCents: 300,
                unit: "unidade",
            }),
        ).toEqual({ quantityError: null, priceError: null, message: null });
    });

    test("explica que o desconto precisa ser menor que o preço normal", () => {
        const result = validateQuantityDiscount({
            discountQuantity: 4,
            discountPriceCents: 1200,
            salePriceCents: 300,
            unit: "unidade",
        });

        expect(result.quantityError).toBeNull();
        expect(result.priceError).toContain("menor que R$ 12,00");
        expect(result.message).toContain("menor que R$ 12,00");
    });

    test("exige quantidade e preço quando um dos campos foi preenchido", () => {
        const missingPrice = validateQuantityDiscount({
            discountQuantity: 4,
            discountPriceCents: 0,
            salePriceCents: 300,
            unit: "unidade",
        });
        expect(missingPrice.quantityError).toBeNull();
        expect(missingPrice.priceError).toContain("Digite o preço total");

        const missingQuantity = validateQuantityDiscount({
            discountQuantity: Number.NaN,
            discountPriceCents: 1000,
            salePriceCents: 300,
            unit: "unidade",
        });
        expect(missingQuantity.quantityError).toContain("Digite a quantidade");
        expect(missingQuantity.priceError).toBeNull();

        const invalidQuantityAndEmptyPrice = validateQuantityDiscount({
            discountQuantity: Number.NaN,
            discountPriceCents: 0,
            salePriceCents: 300,
            unit: "unidade",
        });
        expect(invalidQuantityAndEmptyPrice.quantityError).toContain(
            "Digite a quantidade",
        );
        expect(invalidQuantityAndEmptyPrice.priceError).toContain(
            "Digite o preço total",
        );
    });

    test("não aceita quantidade quebrada em unidade, mas aceita em quilo", () => {
        const unitResult = validateQuantityDiscount({
            discountQuantity: 2.5,
            discountPriceCents: 1000,
            salePriceCents: 500,
            unit: "unidade",
        });
        expect(unitResult.quantityError).toContain("número inteiro");

        const kgResult = validateQuantityDiscount({
            discountQuantity: 2.5,
            discountPriceCents: 1000,
            salePriceCents: 500,
            unit: "kg",
        });
        expect(kgResult.quantityError).toBeNull();
        expect(kgResult.message).toBeNull();
    });
});

describe("calculateLinePricing", () => {
    test("não aplica desconto abaixo da quantidade mínima", () => {
        const pricing = calculateLinePricing({
            quantity: 3,
            unitPriceCents: 300,
            tablePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        expect(pricing).toEqual({
            regularSubtotalCents: 900,
            subtotalCents: 900,
            savingsCents: 0,
            appliedDiscount: null,
        });
    });

    test("aplica 4 unidades por R$ 10,00", () => {
        const pricing = calculateLinePricing({
            quantity: 4,
            unitPriceCents: 300,
            tablePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        expect(pricing.regularSubtotalCents).toBe(1200);
        expect(pricing.subtotalCents).toBe(1000);
        expect(pricing.savingsCents).toBe(200);
        expect(pricing.appliedDiscount).toEqual({
            quantity: 4,
            priceCents: 1000,
            groups: 1,
            remainder: 0,
        });
    });

    test("cobra o restante pelo preço unitário", () => {
        const pricing = calculateLinePricing({
            quantity: 5,
            unitPriceCents: 300,
            tablePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        expect(pricing.subtotalCents).toBe(1300);
        expect(pricing.savingsCents).toBe(200);
        expect(pricing.appliedDiscount?.remainder).toBe(1);
    });

    test("aplica vários grupos completos", () => {
        const pricing = calculateLinePricing({
            quantity: 8,
            unitPriceCents: 300,
            tablePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        expect(pricing.subtotalCents).toBe(2000);
        expect(pricing.savingsCents).toBe(400);
        expect(pricing.appliedDiscount?.groups).toBe(2);
    });

    test("não aplica quando o preço foi alterado na venda", () => {
        const pricing = calculateLinePricing({
            quantity: 4,
            unitPriceCents: 250,
            tablePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1000,
        });

        expect(pricing.subtotalCents).toBe(1000);
        expect(pricing.savingsCents).toBe(0);
        expect(pricing.appliedDiscount).toBeNull();
    });

    test("ignora uma regra que não traz economia", () => {
        const pricing = calculateLinePricing({
            quantity: 4,
            unitPriceCents: 300,
            tablePriceCents: 300,
            discountQuantity: 4,
            discountPriceCents: 1200,
        });

        expect(pricing.subtotalCents).toBe(1200);
        expect(pricing.savingsCents).toBe(0);
        expect(pricing.appliedDiscount).toBeNull();
    });

    test("funciona com quantidade em quilos", () => {
        const pricing = calculateLinePricing({
            quantity: 2.5,
            unitPriceCents: 500,
            tablePriceCents: 500,
            discountQuantity: 2,
            discountPriceCents: 800,
        });

        expect(pricing.subtotalCents).toBe(1050);
        expect(pricing.savingsCents).toBe(200);
        expect(pricing.appliedDiscount).toEqual({
            quantity: 2,
            priceCents: 800,
            groups: 1,
            remainder: 0.5,
        });
    });

    test("arredonda o subtotal do restante em centavos", () => {
        const pricing = calculateLinePricing({
            quantity: 1.333,
            unitPriceCents: 333,
            tablePriceCents: 333,
            discountQuantity: 1,
            discountPriceCents: 300,
        });

        expect(pricing.subtotalCents).toBe(411);
    });
});

describe("calculateLineSubtotalCents", () => {
    test("devolve apenas o subtotal final", () => {
        expect(
            calculateLineSubtotalCents({
                quantity: 5,
                unitPriceCents: 300,
                tablePriceCents: 300,
                discountQuantity: 4,
                discountPriceCents: 1000,
            }),
        ).toBe(1300);
    });
});

describe("quantityDiscountLabel", () => {
    test("mostra a quantidade e o preço total", () => {
        expect(quantityDiscountLabel(4, 1000, "unidade")).toBe(
            "4 unidades por R$ 10,00",
        );
        expect(quantityDiscountLabel(2, 800, "kg")).toBe("2 kg por R$ 8,00");
    });
});
