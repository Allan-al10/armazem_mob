import { StyleSheet, Text, View } from "react-native";
import { MoneyInput } from "@/components/MoneyInput";
import { TextField } from "@/components/TextField";
import { fieldHelp } from "@/lib/help";
import { formatCents } from "@/lib/money";
import { formatQuantityWithUnit, parseQuantity } from "@/lib/quantity";
import type { ProductUnit } from "@/lib/types";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

type QuantityDiscountFieldsProps = {
    unit: ProductUnit;
    salePriceCents: number;
    quantityText: string;
    priceCents: number;
    onChangeQuantityText: (text: string) => void;
    onChangePriceCents: (cents: number) => void;
    quantityError?: string | null;
    priceError?: string | null;
};

/**
 * Campos opcionais para o desconto por quantidade. Exemplo: 4 unidades por
 * R$ 10,00. Deixar os dois campos vazios/zerados significa "sem desconto".
 */
export function QuantityDiscountFields({
    unit,
    salePriceCents,
    quantityText,
    priceCents,
    onChangeQuantityText,
    onChangePriceCents,
    quantityError,
    priceError,
}: QuantityDiscountFieldsProps) {
    const { colors } = useAppTheme();
    const quantity = parseQuantity(quantityText);
    const hasInput = quantityText.trim() !== "" || priceCents > 0;
    const normalTotalCents =
        Number.isFinite(quantity) && quantity > 0 && salePriceCents > 0
            ? Math.round(quantity * salePriceCents)
            : 0;
    const hasValidPreview =
        hasInput &&
        !quantityError &&
        !priceError &&
        Number.isFinite(quantity) &&
        quantity > 0 &&
        priceCents > 0 &&
        normalTotalCents > 0;
    const savingsCents =
        hasValidPreview && priceCents < normalTotalCents
            ? normalTotalCents - priceCents
            : 0;
    const missingFields =
        hasInput &&
        (!Number.isFinite(quantity) || quantity <= 0 || priceCents <= 0);
    const notBeneficial =
        hasInput &&
        Number.isFinite(quantity) &&
        quantity > 0 &&
        priceCents > 0 &&
        normalTotalCents > 0 &&
        priceCents >= normalTotalCents;
    const quantityPlaceholder = unit === "kg" ? "Ex.: 2" : "Ex.: 4";

    return (
        <View
            style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
            ]}
        >
            <View style={styles.header}>
                <Text style={[styles.title, { color: colors.text }]}>
                    Desconto por quantidade
                </Text>
                <Text style={[styles.optional, { color: colors.textMuted }]}>
                    OPCIONAL
                </Text>
            </View>

            <Text style={[styles.help, { color: colors.textMuted }]}>
                Exemplo: preço de venda de R$ 3,00 e desconto de 4 unidades por R$
                10,00. O cliente paga R$ 10,00 levando 4 e R$ 3,00 por cada unidade
                que passar de 4.
            </Text>

            <TextField
                label="Quantidade do desconto"
                info={fieldHelp.quantityDiscount}
                value={quantityText}
                onChangeText={onChangeQuantityText}
                error={quantityError}
                placeholder={quantityPlaceholder}
                keyboardType={unit === "kg" ? "decimal-pad" : "number-pad"}
                maxLength={8}
            />

            <MoneyInput
                label="Preço total do desconto"
                info={fieldHelp.quantityDiscountPrice}
                valueCents={priceCents}
                onChangeCents={onChangePriceCents}
                error={priceError}
                placeholder="Ex.: 10,00"
                allowEmpty
            />

            {hasValidPreview && savingsCents > 0 ? (
                <View style={[styles.preview, { backgroundColor: colors.successBg }]}>
                    <Text style={[styles.previewTitle, { color: colors.success }]}>
                        {formatQuantityWithUnit(quantity, unit)} por{" "}
                        {formatCents(priceCents)}
                    </Text>
                    <Text style={[styles.previewText, { color: colors.success }]}>
                        O cliente economiza {formatCents(savingsCents)}.
                    </Text>
                </View>
            ) : notBeneficial && !priceError ? (
                <Text style={[styles.empty, { color: colors.danger }]}>
                    O preço do desconto precisa ser menor que{" "}
                    {formatCents(normalTotalCents)}.
                </Text>
            ) : missingFields && !quantityError && !priceError ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                    Preencha a quantidade e o preço total do desconto.
                </Text>
            ) : !hasInput ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                    Sem desconto por quantidade.
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.md,
    },
    header: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: theme.spacing.sm,
    },
    title: {
        flexShrink: 1,
        fontSize: theme.font.bodyLarge,
        lineHeight: 25,
        fontWeight: "800",
    },
    optional: {
        fontSize: 12,
        lineHeight: 17,
        fontWeight: "800",
        letterSpacing: 0.5,
    },
    help: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
    },
    preview: {
        borderRadius: theme.radius.md,
        padding: theme.spacing.md,
        gap: 2,
    },
    previewTitle: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "800",
    },
    previewText: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        fontWeight: "700",
    },
    empty: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
    },
});
