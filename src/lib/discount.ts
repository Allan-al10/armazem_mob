import { formatCents } from "./money";
import { formatQuantityWithUnit, isValidQuantityForUnit } from "./quantity";
import type { ProductUnit } from "./types";

/**
 * Desconto por quantidade: o cliente leva uma quantidade fechada por um preço
 * total menor. Exemplo: 4 unidades por R$ 10,00.
 */
export type QuantityDiscountRule = {
    quantity: number;
    priceCents: number;
};

export type QuantityDiscountValidation = {
    quantityError: string | null;
    priceError: string | null;
    /** Primeira mensagem de erro, usada pelas funções do Convex. */
    message: string | null;
};

export type LinePricingInput = {
    quantity: number;
    unitPriceCents: number;
    tablePriceCents: number;
    discountQuantity?: number;
    discountPriceCents?: number;
};

export type AppliedQuantityDiscount = QuantityDiscountRule & {
    /** Quantos grupos completos do desconto entraram na conta. */
    groups: number;
    /** Quantidade que sobrou e foi cobrada pelo preço unitário. */
    remainder: number;
};

export type LinePricing = {
    regularSubtotalCents: number;
    subtotalCents: number;
    savingsCents: number;
    appliedDiscount: AppliedQuantityDiscount | null;
};

export function hasQuantityDiscount(
    quantity: number | null | undefined,
    priceCents: number | null | undefined,
): boolean {
    return (
        typeof quantity === "number" &&
        Number.isFinite(quantity) &&
        quantity > 0 &&
        typeof priceCents === "number" &&
        Number.isFinite(priceCents) &&
        priceCents > 0
    );
}

/**
 * Valida os dois campos do desconto. Campos vazios/zerados significam
 * "sem desconto". O preço promocional precisa ser menor que o preço normal.
 */
export function validateQuantityDiscount({
    discountQuantity,
    discountPriceCents,
    salePriceCents,
    unit,
}: {
    discountQuantity: number;
    discountPriceCents: number;
    salePriceCents: number;
    unit: ProductUnit;
}): QuantityDiscountValidation {
    // Apenas zero significa "campo vazio". NaN e valores inválidos precisam
    // aparecer como erro para não salvar um desconto pela metade.
    const quantityEmpty = discountQuantity === 0;
    const priceEmpty = discountPriceCents === 0;
    if (quantityEmpty && priceEmpty) {
        return { quantityError: null, priceError: null, message: null };
    }

    let quantityError: string | null = null;
    if (!Number.isFinite(discountQuantity) || discountQuantity <= 0) {
        quantityError =
            unit === "kg"
                ? "Digite a quantidade do desconto em quilos. Exemplo: 2."
                : "Digite a quantidade do desconto, sem vírgula. Exemplo: 4.";
    } else if (!isValidQuantityForUnit(discountQuantity, unit)) {
        quantityError =
            unit === "kg"
                ? "Digite a quantidade do desconto em quilos. Exemplo: 2,5."
                : "A quantidade do desconto precisa ser um número inteiro.";
    }

    let priceError: string | null = null;
    if (!Number.isFinite(discountPriceCents) || discountPriceCents <= 0) {
        priceError = "Digite o preço total do desconto. Exemplo: 10,00.";
    }

    let message = quantityError ?? priceError;
    if (message === null) {
        if (!Number.isFinite(salePriceCents) || salePriceCents <= 0) {
            message = "Digite o preço de venda antes do desconto.";
        } else {
            const normalTotalCents = Math.round(discountQuantity * salePriceCents);
            if (discountPriceCents >= normalTotalCents) {
                priceError = `O desconto precisa ser menor que ${formatCents(
                    normalTotalCents,
                )}.`;
                message = priceError;
            }
        }
    }

    return { quantityError, priceError, message };
}

function roundQuantity(value: number): number {
    return Math.round(value * 1000) / 1000;
}

/**
 * Calcula o subtotal de um item aplicando grupos completos do desconto.
 * O restante continua sendo cobrado pelo preço unitário.
 *
 * Exemplo com preço unitário R$ 3,00 e desconto "4 por R$ 10,00":
 * 4 unidades = R$ 10,00; 5 unidades = R$ 10,00 + R$ 3,00 = R$ 13,00.
 *
 * A promoção só vale quando o preço da venda é o preço de tabela. Se o
 * comerciante alterou o preço naquela venda, o preço alterado prevalece.
 */
export function calculateLinePricing(input: LinePricingInput): LinePricing {
    const regularSubtotalCents = Math.max(
        0,
        Math.round(input.quantity * input.unitPriceCents),
    );
    const noDiscount: LinePricing = {
        regularSubtotalCents,
        subtotalCents: regularSubtotalCents,
        savingsCents: 0,
        appliedDiscount: null,
    };

    if (
        !Number.isFinite(input.quantity) ||
        input.quantity <= 0 ||
        !Number.isFinite(input.unitPriceCents) ||
        input.unitPriceCents < 0 ||
        input.unitPriceCents !== input.tablePriceCents ||
        !hasQuantityDiscount(input.discountQuantity, input.discountPriceCents)
    ) {
        return noDiscount;
    }

    const discountQuantity = roundQuantity(input.discountQuantity as number);
    const discountPriceCents = Math.round(input.discountPriceCents as number);
    if (
        !Number.isFinite(discountQuantity) ||
        discountQuantity <= 0 ||
        !Number.isFinite(discountPriceCents) ||
        discountPriceCents <= 0 ||
        input.quantity + 1e-9 < discountQuantity
    ) {
        return noDiscount;
    }

    const groups = Math.floor(input.quantity / discountQuantity + 1e-9);
    if (groups < 1) {
        return noDiscount;
    }

    const remainder = roundQuantity(
        Math.max(0, input.quantity - groups * discountQuantity),
    );
    const subtotalCents =
        groups * discountPriceCents + Math.round(remainder * input.unitPriceCents);

    if (
        !Number.isFinite(subtotalCents) ||
        subtotalCents < 0 ||
        subtotalCents >= regularSubtotalCents
    ) {
        return noDiscount;
    }

    return {
        regularSubtotalCents,
        subtotalCents,
        savingsCents: regularSubtotalCents - subtotalCents,
        appliedDiscount: {
            quantity: discountQuantity,
            priceCents: discountPriceCents,
            groups,
            remainder,
        },
    };
}

export function calculateLineSubtotalCents(input: LinePricingInput): number {
    return calculateLinePricing(input).subtotalCents;
}

export function quantityDiscountLabel(
    quantity: number,
    priceCents: number,
    unit: ProductUnit,
): string {
    return `${formatQuantityWithUnit(quantity, unit)} por ${formatCents(priceCents)}`;
}
