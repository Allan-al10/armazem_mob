import { useMutation, useQuery } from "convex/react";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { ChoiceRow } from "@/components/ChoiceRow";
import { ConfirmationBanner } from "@/components/ConfirmationBanner";
import { ErrorBanner } from "@/components/ErrorBanner";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { LoadingScreen } from "@/components/LoadingScreen";
import { MoneyInput } from "@/components/MoneyInput";
import { QuantityDiscountFields } from "@/components/QuantityDiscountFields";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TextField } from "@/components/TextField";
import { api, type Doc, type Id } from "@/lib/api";
import { formatDateBR } from "@/lib/date";
import {
    calculateLinePricing,
    hasQuantityDiscount,
    quantityDiscountLabel,
    validateQuantityDiscount,
} from "@/lib/discount";
import { friendlyError } from "@/lib/errors";
import { fieldHelp } from "@/lib/help";
import { formatCents } from "@/lib/money";
import {
    formatQuantity,
    formatQuantityWithUnit,
    isValidQuantityForUnit,
    isValidStockLevel,
    parseQuantity,
    unitLabels,
} from "@/lib/quantity";
import type { ProductUnit } from "@/lib/types";
import { normalizeSpaces } from "@/lib/validation";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

type ProductRecord = Doc<"products">;

function PriceAndThresholdForm({ product }: { product: ProductRecord }) {
    const update = useMutation(api.products.update);
    const [salePriceCents, setSalePriceCents] = useState(product.salePriceCents);
    const [thresholdText, setThresholdText] = useState(() =>
        formatQuantity(product.lowStockThreshold),
    );
    const [saleError, setSaleError] = useState<string | null>(null);
    const [thresholdError, setThresholdError] = useState<string | null>(null);
    const [discountQuantityText, setDiscountQuantityText] = useState(() =>
        product.discountQuantity && product.discountQuantity > 0
            ? formatQuantity(product.discountQuantity)
            : "",
    );
    const [discountPriceCents, setDiscountPriceCents] = useState(
        product.discountPriceCents ?? 0,
    );
    const [discountQuantityError, setDiscountQuantityError] = useState<
        string | null
    >(null);
    const [discountPriceError, setDiscountPriceError] = useState<string | null>(
        null,
    );
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const [saving, setSaving] = useState(false);
    const [confirmBelowCost, setConfirmBelowCost] = useState(false);

    const persist = async () => {
        setConfirmBelowCost(false);
        setError(null);
        setSaving(true);
        const hasDiscountInput =
            discountQuantityText.trim() !== "" || discountPriceCents > 0;
        const discountQuantity = hasDiscountInput
            ? parseQuantity(discountQuantityText)
            : 0;
        try {
            await update({
                productId: product._id,
                salePriceCents,
                lowStockThreshold: parseQuantity(thresholdText),
                active: product.active,
                // Só envia os campos novos quando há desconto configurado.
                // Mantém a compatibilidade com deployments que ainda não têm
                // a funcionalidade de desconto.
                ...(hasDiscountInput
                    ? { discountQuantity, discountPriceCents }
                    : {}),
            });
            setSaved(true);
        } catch (err) {
            setError(friendlyError(err, "Não foi possível salvar. Tente de novo."));
        } finally {
            setSaving(false);
        }
    };

    const handleSave = () => {
        const nextSaleError = salePriceCents <= 0 ? "Digite o preço de venda." : null;
        const threshold = parseQuantity(thresholdText);
        const nextThresholdError = !isValidStockLevel(threshold, product.unit)
            ? product.unit === "kg"
                ? "Digite um número em quilos. Exemplo: 1,5."
                : "Digite um número inteiro."
            : null;

        const hasDiscountInput =
            discountQuantityText.trim() !== "" || discountPriceCents > 0;
        const discountValidation = hasDiscountInput
            ? validateQuantityDiscount({
                  discountQuantity: parseQuantity(discountQuantityText),
                  discountPriceCents,
                  salePriceCents,
                  unit: product.unit,
              })
            : { quantityError: null, priceError: null, message: null };

        setSaleError(nextSaleError);
        setThresholdError(nextThresholdError);
        setDiscountQuantityError(discountValidation.quantityError);
        setDiscountPriceError(discountValidation.priceError);
        setSaved(false);
        if (
            nextSaleError ||
            nextThresholdError ||
            discountValidation.quantityError ||
            discountValidation.priceError
        ) {
            return;
        }

        if (product.lastUnitCostCents > 0 && salePriceCents < product.lastUnitCostCents) {
            setConfirmBelowCost(true);
            return;
        }

        void persist();
    };

    return (
        <View style={styles.card}>
            <MoneyInput
                label="Preço de venda"
                info={fieldHelp.salePrice}
                required
                valueCents={salePriceCents}
                onChangeCents={(cents) => {
                    setSalePriceCents(cents);
                    setSaleError(null);
                    setSaved(false);
                }}
                error={saleError}
            />

            <TextField
                label="Aviso de estoque baixo"
                info={fieldHelp.lowStockThreshold}
                required
                value={thresholdText}
                onChangeText={(text) => {
                    setThresholdText(text);
                    setThresholdError(null);
                    setSaved(false);
                }}
                error={thresholdError}
                placeholder={product.unit === "kg" ? "Ex.: 2,5" : "Ex.: 5"}
                keyboardType={product.unit === "kg" ? "decimal-pad" : "number-pad"}
                maxLength={8}
            />

            <QuantityDiscountFields
                unit={product.unit}
                salePriceCents={salePriceCents}
                quantityText={discountQuantityText}
                priceCents={discountPriceCents}
                onChangeQuantityText={(text) => {
                    setDiscountQuantityText(text);
                    setDiscountQuantityError(null);
                    setSaved(false);
                }}
                onChangePriceCents={(cents) => {
                    setDiscountPriceCents(cents);
                    setDiscountPriceError(null);
                    setSaved(false);
                }}
                quantityError={discountQuantityError}
                priceError={discountPriceError}
            />

            <ErrorBanner message={error} />

            {saved ? (
                <Text style={styles.savedText} accessibilityLiveRegion="polite">
                    ✔ Dados salvos.
                </Text>
            ) : null}

            <BigButton label="Salvar dados" onPress={handleSave} loading={saving} icon="✓" />

            {confirmBelowCost ? (
                <ConfirmationBanner
                    visible
                    title="Preço abaixo do custo?"
                    message={`O preço de venda (${formatCents(
                        salePriceCents,
                    )}) é menor que o último custo (${formatCents(
                        product.lastUnitCostCents,
                    )}). Deseja salvar mesmo assim?`}
                    confirmLabel="Sim, salvar"
                    cancelLabel="Não, corrigir"
                    destructive
                    loading={saving}
                    onConfirm={() => void persist()}
                    onCancel={() => setConfirmBelowCost(false)}
                />
            ) : null}
        </View>
    );
}

type AdjustReason = "contagem" | "outro";

const ADJUST_REASON_OPTIONS = [
    { value: "contagem", label: "Contagem" },
    { value: "outro", label: "Outro motivo" },
] as const;

function AdjustStockForm({ product }: { product: ProductRecord }) {
    const adjust = useMutation(api.stock.adjust);
    const { colors } = useAppTheme();
    const [open, setOpen] = useState(false);
    const [quantityText, setQuantityText] = useState("");
    const [reason, setReason] = useState<AdjustReason>("contagem");
    const [otherReason, setOtherReason] = useState("");
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [quantityError, setQuantityError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [savedMessage, setSavedMessage] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const openForm = (initialQuantity?: number) => {
        setOpen(true);
        setQuantityText(
            initialQuantity === undefined ? "" : formatQuantity(initialQuantity),
        );
        setReason("contagem");
        setOtherReason("");
        setQuantityError(null);
        setReasonError(null);
        setError(null);
    };

    const step = product.unit === "kg" ? 0.5 : 1;
    const nextQuantity = Math.max(
        0,
        Math.round((product.stockQty + step) * 1000) / 1000,
    );
    const previousQuantity = Math.max(
        0,
        Math.round((product.stockQty - step) * 1000) / 1000,
    );

    const closeForm = () => {
        setOpen(false);
        setQuantityError(null);
        setReasonError(null);
        setError(null);
    };

    const newQuantity = parseQuantity(quantityText);
    const difference = Number.isFinite(newQuantity)
        ? Math.round((newQuantity - product.stockQty) * 1000) / 1000
        : Number.NaN;

    const handleSubmit = async () => {
        const nextQuantityError = !isValidStockLevel(newQuantity, product.unit)
            ? product.unit === "kg"
                ? "Digite a quantidade contada em quilos. Exemplo: 1,5."
                : "Digite a quantidade contada, sem vírgula."
            : difference === 0
              ? "A quantidade não mudou. Confira o valor."
              : null;
        const nextReasonError =
            reason === "outro" && !normalizeSpaces(otherReason)
                ? "Digite o motivo do ajuste."
                : null;

        setQuantityError(nextQuantityError);
        setReasonError(nextReasonError);
        if (nextQuantityError || nextReasonError) {
            return;
        }

        const reasonText =
            reason === "contagem"
                ? "Contagem do estoque"
                : `Outro: ${normalizeSpaces(otherReason)}`;

        setError(null);
        setSaving(true);
        try {
            await adjust({ productId: product._id, newQuantity, reason: reasonText });
            setSavedMessage(
                `Ajuste salvo. Estoque agora: ${formatQuantityWithUnit(
                    newQuantity,
                    product.unit,
                )}.`,
            );
            setOpen(false);
            setQuantityText("");
            setOtherReason("");
        } catch (err) {
            setError(friendlyError(err, "Não foi possível ajustar o estoque. Tente de novo."));
        } finally {
            setSaving(false);
        }
    };

    return (
        <View style={styles.card}>
            <View
                style={[
                    styles.stockRow,
                    { borderColor: colors.border, backgroundColor: colors.bg },
                ]}
            >
                <View style={styles.stockTexts}>
                    <Text style={[styles.stockLabel, { color: colors.textMuted }]}>
                        Quantidade atual
                    </Text>
                    <Text style={[styles.stockValue, { color: colors.text }]}>
                        {formatQuantityWithUnit(product.stockQty, product.unit)}
                    </Text>
                </View>
                <View style={styles.stepper}>
                    <Pressable
                        onPress={() => openForm(previousQuantity)}
                        disabled={product.stockQty <= 0 || open}
                        accessibilityRole="button"
                        accessibilityLabel="Corrigir quantidade para baixo"
                        style={({ pressed }) => [
                            styles.stepperButton,
                            { borderColor: colors.border, backgroundColor: colors.card },
                            product.stockQty <= 0 || open ? styles.disabled : null,
                            pressed ? styles.pressed : null,
                        ]}
                    >
                        <Text style={[styles.stepperSymbol, { color: colors.text }]}>
                            −
                        </Text>
                    </Pressable>
                    <Pressable
                        onPress={() => openForm(nextQuantity)}
                        disabled={open}
                        accessibilityRole="button"
                        accessibilityLabel="Corrigir quantidade para cima"
                        style={({ pressed }) => [
                            styles.stepperButton,
                            { borderColor: colors.border, backgroundColor: colors.card },
                            open ? styles.disabled : null,
                            pressed ? styles.pressed : null,
                        ]}
                    >
                        <Text style={[styles.stepperSymbol, { color: colors.text }]}>
                            +
                        </Text>
                    </Pressable>
                </View>
            </View>

            {savedMessage ? (
                <Text style={styles.savedText} accessibilityLiveRegion="polite">
                    ✔ {savedMessage}
                </Text>
            ) : null}

            {!open ? (
                <BigButton
                    label="Ajustar estoque"
                    description="Corrigir a quantidade contada"
                    onPress={openForm}
                    variant="secondary"
                />
            ) : (
                <>
                    <TextField
                        label={`Quantidade contada (${
                            product.unit === "kg"
                                ? "kg"
                                : product.unit === "pacote"
                                  ? "pacotes"
                                  : "unidades"
                        })`}
                        info={fieldHelp.newQuantity}
                        required
                        value={quantityText}
                        onChangeText={(text) => {
                            setQuantityText(text);
                            setQuantityError(null);
                            setError(null);
                        }}
                        error={quantityError}
                        placeholder={product.unit === "kg" ? "Ex.: 1,5" : "Ex.: 8"}
                        keyboardType={product.unit === "kg" ? "decimal-pad" : "number-pad"}
                        maxLength={8}
                    />

                    {Number.isFinite(newQuantity) && difference !== 0 ? (
                        <Text style={styles.hint}>
                            {difference > 0
                                ? `O estoque vai aumentar ${formatQuantityWithUnit(
                                      difference,
                                      product.unit,
                                  )}.`
                                : `O estoque vai diminuir ${formatQuantityWithUnit(
                                      Math.abs(difference),
                                      product.unit,
                                  )}.`}
                        </Text>
                    ) : null}

                    <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>Motivo</Text>
                        <ChoiceRow
                            options={ADJUST_REASON_OPTIONS}
                            value={reason}
                            onChange={(value) => {
                                setReason(value);
                                setReasonError(null);
                            }}
                        />
                    </View>

                    {reason === "outro" ? (
                        <TextField
                            label="Motivo do ajuste"
                            info={fieldHelp.adjustReason}
                            required
                            value={otherReason}
                            onChangeText={(text) => {
                                setOtherReason(text);
                                setReasonError(null);
                            }}
                            error={reasonError}
                            placeholder="Ex.: produto vencido"
                            autoCapitalize="sentences"
                            maxLength={80}
                        />
                    ) : null}

                    <ErrorBanner message={error} />

                    <BigButton
                        label="Confirmar ajuste"
                        onPress={handleSubmit}
                        loading={saving}
                        icon="✓"
                    />
                    <BigButton
                        label="Cancelar"
                        onPress={closeForm}
                        variant="ghost"
                        disabled={saving}
                    />
                </>
            )}
        </View>
    );
}

type LossReason = "morreu" | "validade" | "quebrou" | "outro";

const LOSS_REASON_OPTIONS = [
    { value: "morreu", label: "Planta morreu", icon: "🥀" },
    { value: "validade", label: "Passou da validade", icon: "📅" },
    { value: "quebrou", label: "Quebrou", icon: "💥" },
    { value: "outro", label: "Outro motivo", icon: "✏️" },
] as const;

const LOSS_REASON_LABELS: Record<LossReason, string> = {
    morreu: "Planta morreu",
    validade: "Passou da validade",
    quebrou: "Quebrou",
    outro: "Outro motivo",
};

function RegisterLossForm({ product }: { product: ProductRecord }) {
    const registerLoss = useMutation(api.stock.registerLoss);
    const [open, setOpen] = useState(false);
    const [quantityText, setQuantityText] = useState("");
    const [reason, setReason] = useState<LossReason>("morreu");
    const [otherReason, setOtherReason] = useState("");
    const [note, setNote] = useState("");
    const [quantityError, setQuantityError] = useState<string | null>(null);
    const [reasonError, setReasonError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [savedMessage, setSavedMessage] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);

    const openForm = () => {
        setOpen(true);
        setQuantityText("");
        setReason("morreu");
        setOtherReason("");
        setNote("");
        setQuantityError(null);
        setReasonError(null);
        setError(null);
    };

    const closeForm = () => {
        setOpen(false);
        setQuantityError(null);
        setReasonError(null);
        setError(null);
    };

    const quantity = parseQuantity(quantityText);
    const roundedQuantity = Math.round(quantity * 1000) / 1000;
    const quantityValid = isValidQuantityForUnit(quantity, product.unit);
    const exceedsStock = quantityValid && roundedQuantity > product.stockQty;
    const remaining = quantityValid
        ? Math.round((product.stockQty - roundedQuantity) * 1000) / 1000
        : Number.NaN;

    const handleSubmit = async () => {
        const nextQuantityError = !quantityValid
            ? product.unit === "kg"
                ? "Digite a quantidade perdida em quilos. Exemplo: 1,5."
                : "Digite a quantidade perdida, sem vírgula."
            : exceedsStock
              ? "A quantidade perdida não pode ser maior que o estoque atual."
              : null;
        const nextReasonError =
            reason === "outro" && !normalizeSpaces(otherReason)
                ? "Digite o motivo da baixa."
                : null;

        setQuantityError(nextQuantityError);
        setReasonError(nextReasonError);
        if (nextQuantityError || nextReasonError) {
            return;
        }

        const reasonText =
            reason === "outro"
                ? `Outro: ${normalizeSpaces(otherReason)}`
                : LOSS_REASON_LABELS[reason];
        const noteText = normalizeSpaces(note);

        setError(null);
        setSaving(true);
        try {
            await registerLoss({
                productId: product._id,
                quantity: roundedQuantity,
                reason: reasonText,
                ...(noteText ? { note: noteText } : {}),
            });
            setSavedMessage(
                `Baixa registrada. Estoque agora: ${formatQuantityWithUnit(
                    remaining,
                    product.unit,
                )}.`,
            );
            setOpen(false);
            setQuantityText("");
            setOtherReason("");
            setNote("");
        } catch (err) {
            setError(
                friendlyError(err, "Não foi possível registrar a baixa. Tente de novo."),
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <View style={styles.card}>
            {savedMessage ? (
                <Text style={styles.savedText} accessibilityLiveRegion="polite">
                    ✔ {savedMessage}
                </Text>
            ) : null}

            {!open ? (
                <BigButton
                    label="Registrar baixa ou perda"
                    description="Planta morreu, passou da validade ou quebrou"
                    icon="⚠"
                    variant="secondary"
                    onPress={openForm}
                />
            ) : (
                <>
                    <TextField
                        label={`Quantidade perdida (${
                            product.unit === "kg"
                                ? "kg"
                                : product.unit === "pacote"
                                  ? "pacotes"
                                  : "unidades"
                        })`}
                        info={fieldHelp.lossQuantity}
                        required
                        value={quantityText}
                        onChangeText={(text) => {
                            setQuantityText(text);
                            setQuantityError(null);
                            setError(null);
                        }}
                        error={quantityError}
                        placeholder={product.unit === "kg" ? "Ex.: 1,5" : "Ex.: 2"}
                        keyboardType={product.unit === "kg" ? "decimal-pad" : "number-pad"}
                        maxLength={8}
                    />

                    {quantityValid && !exceedsStock ? (
                        <Text style={styles.hint}>
                            O estoque vai diminuir{" "}
                            {formatQuantityWithUnit(roundedQuantity, product.unit)} e ficar com{" "}
                            {formatQuantityWithUnit(remaining, product.unit)}.
                        </Text>
                    ) : null}
                    {exceedsStock ? (
                        <Text style={styles.hintDanger}>
                            Você tem apenas{" "}
                            {formatQuantityWithUnit(product.stockQty, product.unit)} em estoque.
                        </Text>
                    ) : null}

                    <View style={styles.fieldGroup}>
                        <Text style={styles.fieldLabel}>Motivo da baixa</Text>
                        <ChoiceRow
                            options={LOSS_REASON_OPTIONS}
                            value={reason}
                            onChange={(value) => {
                                setReason(value);
                                setReasonError(null);
                            }}
                        />
                    </View>

                    {reason === "outro" ? (
                        <TextField
                            label="Qual foi o motivo?"
                            info={fieldHelp.lossReason}
                            required
                            value={otherReason}
                            onChangeText={(text) => {
                                setOtherReason(text);
                                setReasonError(null);
                            }}
                            error={reasonError}
                            placeholder="Ex.: caiu água e estragou"
                            autoCapitalize="sentences"
                            maxLength={80}
                        />
                    ) : null}

                    <TextField
                        label="Observação (opcional)"
                        info={fieldHelp.lossNote}
                        value={note}
                        onChangeText={(text) => {
                            setNote(text);
                            setError(null);
                        }}
                        placeholder="Ex.: lote da prateleira de baixo"
                        autoCapitalize="sentences"
                        maxLength={200}
                    />

                    <ErrorBanner message={error} />

                    <BigButton
                        label="Confirmar baixa"
                        onPress={handleSubmit}
                        loading={saving}
                        icon="✓"
                        variant="danger"
                    />
                    <BigButton
                        label="Cancelar"
                        onPress={closeForm}
                        variant="ghost"
                        disabled={saving}
                    />
                </>
            )}
        </View>
    );
}

type HistoryItem = {
    key: string;
    label: string;
    quantityText: string;
    detail: string;
    date: string;
    when: number;
};

function HistorySection({ productId, unit }: { productId: Id<"products">; unit: ProductUnit }) {
    const history = useQuery(api.stock.history, { productId });

    if (history === undefined) {
        return <Text style={styles.hint}>Carregando histórico...</Text>;
    }

    const items: HistoryItem[] = [
        ...history.entries.map((entry) => ({
            key: entry._id,
            label: "Entrada",
            quantityText: `+${formatQuantityWithUnit(entry.quantity, unit)}`,
            detail: `Custo: ${formatCents(entry.unitCostCents)} cada${
                entry.supplier ? ` • ${entry.supplier}` : ""
            }`,
            date: formatDateBR(entry.arrivedAt),
            when: entry.arrivedAt,
        })),
        ...history.movements
            .filter((movement) => movement.type !== "entrada")
            .map((movement) => ({
                key: movement._id,
                label:
                    movement.type === "saida"
                        ? "Saída"
                        : movement.type === "cancelamento"
                          ? "Cancelamento"
                          : movement.type === "perda"
                            ? "Baixa ou perda"
                            : "Ajuste",
                quantityText: `${movement.quantity > 0 ? "+" : "-"}${formatQuantityWithUnit(
                    Math.abs(movement.quantity),
                    unit,
                )}`,
                detail: [movement.reason, movement.note].filter(Boolean).join(" • "),
                date: formatDateBR(movement.createdAt),
                when: movement.createdAt,
            })),
    ].sort((a, b) => b.when - a.when);

    if (items.length === 0) {
        return (
            <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>Sem movimentações ainda.</Text>
            </View>
        );
    }

    return (
        <View style={styles.historyList}>
            {items.map((item) => (
                <View
                    key={item.key}
                    style={styles.historyItem}
                    accessible
                    accessibilityLabel={`${item.label}: ${item.quantityText}. ${
                        item.detail ? `${item.detail}. ` : ""
                    }${item.date}`}
                >
                    <View style={styles.historyTop}>
                        <Text style={styles.historyLabel}>{item.label}</Text>
                        <Text style={styles.historyQuantity}>{item.quantityText}</Text>
                    </View>
                    {item.detail ? <Text style={styles.historyDetail}>{item.detail}</Text> : null}
                    <Text style={styles.historyDate}>{item.date}</Text>
                </View>
            ))}
        </View>
    );
}

export default function ProductDetailScreen() {
    const params = useLocalSearchParams<{ id?: string }>();
    const productId = typeof params.id === "string" && params.id ? params.id : undefined;
    const product = useQuery(
        api.products.get,
        productId ? { productId: productId as Id<"products"> } : "skip",
    );
    const removeProduct = useMutation(api.products.remove);
    const reactivateProduct = useMutation(api.products.reactivate);
    const { colors } = useAppTheme();
    const [deleteVisible, setDeleteVisible] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [reactivating, setReactivating] = useState(false);

    if (productId === undefined) {
        return (
            <>
                <ScreenHeader title="Produto" helpKey="produto" showBack />
                <Screen>
                    <ErrorBanner message="Produto não encontrado. Volte para o estoque." />
                </Screen>
            </>
        );
    }

    if (product === undefined) {
        return <LoadingScreen />;
    }

    if (product === null) {
        return (
            <>
                <ScreenHeader title="Produto" helpKey="produto" showBack />
                <Screen>
                    <ErrorBanner message="Este produto não existe mais. Volte para o estoque." />
                </Screen>
            </>
        );
    }

    const lowStock = product.stockQty <= product.lowStockThreshold;
    const discountQuantity = product.discountQuantity ?? 0;
    const discountPriceCents = product.discountPriceCents ?? 0;
    const discountPricing = calculateLinePricing({
        quantity: discountQuantity,
        unitPriceCents: product.salePriceCents,
        tablePriceCents: product.salePriceCents,
        discountQuantity,
        discountPriceCents,
    });
    const hasDiscount =
        hasQuantityDiscount(discountQuantity, discountPriceCents) &&
        discountPricing.appliedDiscount !== null;

    const handleDelete = async () => {
        setDeleting(true);
        try {
            await removeProduct({ productId: product._id });
            setDeleteVisible(false);
            if (router.canGoBack()) router.back();
            else router.replace("/estoque");
        } catch (error) {
            Alert.alert(
                "Não foi possível desativar",
                friendlyError(error, "Tente de novo em alguns instantes."),
            );
        } finally {
            setDeleting(false);
        }
    };

    const handleReactivate = async () => {
        setReactivating(true);
        try {
            await reactivateProduct({ productId: product._id });
        } catch (error) {
            Alert.alert(
                "Não foi possível reativar",
                friendlyError(error, "Tente de novo em alguns instantes."),
            );
        } finally {
            setReactivating(false);
        }
    };

    return (
        <>
            <ScreenHeader
                title={product.name}
                subtitle={unitLabels[product.unit]}
                helpKey="produto"
                showBack
            />
            <Screen>
                <View
                    style={[
                        styles.summaryCard,
                        { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                >
                    <View style={styles.summaryTop}>
                        <View
                            style={[
                                styles.productIcon,
                                { backgroundColor: colors.surfaceStrong },
                            ]}
                        >
                            <Text style={styles.productIconText}>📦</Text>
                        </View>
                        <View style={styles.summaryTexts}>
                            <Text
                                style={[
                                    styles.summaryLabel,
                                    { color: colors.textMuted },
                                ]}
                            >
                                Quantidade em estoque
                            </Text>
                            <Text style={[styles.summaryValue, { color: colors.text }]}>
                                {formatQuantityWithUnit(product.stockQty, product.unit)}
                            </Text>
                            <Text
                                style={[styles.summaryRow, { color: colors.textMuted }]}
                            >
                                Aviso de estoque baixo: até{" "}
                                {formatQuantityWithUnit(
                                    product.lowStockThreshold,
                                    product.unit,
                                )}
                            </Text>
                            {hasDiscount ? (
                                <Text
                                    style={[styles.summaryRow, { color: colors.success }]}
                                >
                                    Desconto:{" "}
                                    {quantityDiscountLabel(
                                        discountQuantity,
                                        discountPriceCents,
                                        product.unit,
                                    )}
                                    . Economia de{" "}
                                    {formatCents(discountPricing.savingsCents)}.
                                </Text>
                            ) : null}
                        </View>
                    </View>
                </View>

                {!product.active ? (
                    <FeedbackBanner
                        tone="warning"
                        icon="⏸"
                        title="Produto desativado"
                        message="Ele não aparece nas novas vendas nem nas entradas de mercadoria. Toque em Reativar produto para voltar a usar."
                    />
                ) : null}

                {lowStock && product.active ? (
                    <FeedbackBanner
                        tone="danger"
                        icon="⚠"
                        title="Estoque baixo"
                        message={`Este produto está no limite de ${formatQuantityWithUnit(
                            product.lowStockThreshold,
                            product.unit,
                        )}. Registre uma entrada no Caixa.`}
                    />
                ) : null}

                <View style={styles.priceCards}>
                    <View
                        style={[
                            styles.priceCard,
                            { backgroundColor: colors.card, borderColor: colors.border },
                        ]}
                    >
                        <Text style={[styles.priceLabel, { color: colors.textMuted }]}>
                            Preço de compra
                        </Text>
                        <Text style={[styles.priceValue, { color: colors.text }]}>
                            {product.lastUnitCostCents > 0
                                ? formatCents(product.lastUnitCostCents)
                                : "—"}
                        </Text>
                    </View>

                    <View
                        style={[
                            styles.priceCard,
                            {
                                backgroundColor: colors.successBg,
                                borderColor: colors.success,
                            },
                        ]}
                    >
                        <Text style={[styles.priceLabel, { color: colors.success }]}>
                            Preço de venda
                        </Text>
                        <Text style={[styles.priceValue, { color: colors.success }]}>
                            {formatCents(product.salePriceCents)}
                        </Text>
                    </View>
                </View>

                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Preço, desconto e aviso
                </Text>
                <PriceAndThresholdForm product={product} />

                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Baixa ou perda
                </Text>
                <RegisterLossForm product={product} />

                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Ajustar estoque
                </Text>
                <AdjustStockForm product={product} />

                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    Histórico
                </Text>
                <HistorySection productId={product._id} unit={product.unit} />

                <BigButton
                    label={product.active ? "Desativar produto" : "Reativar produto"}
                    description={
                        product.active
                            ? "O histórico de vendas continua guardado"
                            : "Voltar a vender e receber este produto"
                    }
                    icon={product.active ? "⏸" : "↩"}
                    variant={product.active ? "danger" : "success"}
                    loading={product.active ? false : reactivating}
                    onPress={() => {
                        if (product.active) setDeleteVisible(true);
                        else void handleReactivate();
                    }}
                    style={styles.deleteButton}
                />

                {deleteVisible ? (
                    <ConfirmationBanner
                        visible
                        title="Desativar produto?"
                        message={`Tem certeza que deseja desativar "${product.name}"? Ele deixa de aparecer para novas vendas e entradas, mas o histórico continua guardado. Você pode reativar depois.`}
                        confirmLabel="Sim, desativar"
                        cancelLabel="Não, manter"
                        destructive
                        loading={deleting}
                        onConfirm={() => {
                            void handleDelete();
                        }}
                        onCancel={() => setDeleteVisible(false)}
                    />
                ) : null}
            </Screen>
        </>
    );
}

const styles = StyleSheet.create({
    summaryCard: {
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
    },
    summaryTop: {
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.lg,
    },
    productIcon: {
        width: 76,
        height: 76,
        borderRadius: theme.radius.lg,
        alignItems: "center",
        justifyContent: "center",
    },
    productIconText: {
        fontSize: 40,
        lineHeight: 46,
    },
    summaryTexts: {
        flex: 1,
        gap: 2,
    },
    summaryLabel: {
        fontSize: theme.font.small,
        fontWeight: "700",
    },
    priceCards: {
        flexDirection: "row",
        gap: theme.spacing.md,
    },
    priceCard: {
        flex: 1,
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.md,
        gap: 2,
    },
    priceLabel: {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: "700",
        textTransform: "uppercase",
    },
    priceValue: {
        fontSize: theme.font.subtitle,
        lineHeight: 27,
        fontWeight: "700",
    },
    stockRow: {
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.md,
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.md,
    },
    stockTexts: {
        flex: 1,
        gap: 1,
    },
    stockLabel: {
        fontSize: 13,
        lineHeight: 18,
        fontWeight: "700",
        textTransform: "uppercase",
    },
    stockValue: {
        fontSize: theme.font.subtitle,
        lineHeight: 27,
        fontWeight: "700",
    },
    stepper: {
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.sm,
    },
    stepperButton: {
        width: 44,
        height: 44,
        borderRadius: theme.radius.pill,
        borderWidth: 2,
        alignItems: "center",
        justifyContent: "center",
    },
    stepperSymbol: {
        fontSize: 24,
        lineHeight: 26,
        fontWeight: "700",
    },
    disabled: {
        opacity: 0.35,
    },
    pressed: {
        opacity: 0.7,
    },
    deleteButton: {
        marginTop: theme.spacing.lg,
    },
    summaryValue: {
        fontSize: theme.font.title,
        lineHeight: theme.lineHeight.title,
        fontWeight: "800",
        color: theme.colors.text,
    },
    summaryRow: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    badge: {
        alignSelf: "flex-start",
        backgroundColor: theme.colors.warningSurface,
        borderWidth: 2,
        borderColor: theme.colors.warning,
        borderRadius: theme.radius.pill,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.xs,
        marginBottom: theme.spacing.xs,
    },
    badgeText: {
        fontSize: theme.font.small,
        fontWeight: "800",
        color: theme.colors.warning,
    },
    sectionTitle: {
        fontSize: 24,
        lineHeight: 30,
        fontWeight: "800",
        color: theme.colors.text,
        marginTop: theme.spacing.sm,
    },
    card: {
        gap: theme.spacing.md,
    },
    currentStock: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
        color: theme.colors.text,
    },
    fieldGroup: {
        gap: theme.spacing.sm,
    },
    fieldLabel: {
        fontSize: theme.font.label,
        fontWeight: "700",
        color: theme.colors.text,
        lineHeight: 26,
    },
    savedText: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
        color: theme.colors.primary,
    },
    hint: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    hintDanger: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.danger,
        fontWeight: "700",
    },
    emptyBox: {
        backgroundColor: theme.colors.surface,
        borderWidth: 2,
        borderColor: theme.colors.borderLight,
        borderRadius: theme.radius.md,
        padding: theme.spacing.lg,
    },
    emptyText: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    historyList: {
        gap: theme.spacing.md,
    },
    historyItem: {
        backgroundColor: theme.colors.background,
        borderWidth: 2,
        borderColor: theme.colors.borderLight,
        borderRadius: theme.radius.md,
        padding: theme.spacing.lg,
        gap: theme.spacing.xs,
    },
    historyTop: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: theme.spacing.md,
    },
    historyLabel: {
        fontSize: theme.font.body,
        fontWeight: "700",
        color: theme.colors.text,
    },
    historyQuantity: {
        fontSize: theme.font.body,
        fontWeight: "800",
        color: theme.colors.primary,
    },
    historyDetail: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    historyDate: {
        fontSize: theme.font.small,
        color: theme.colors.textMuted,
    },
});
