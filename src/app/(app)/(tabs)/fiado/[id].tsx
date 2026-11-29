import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { BigButton } from "@/components/BigButton";
import { ConfirmationBanner } from "@/components/ConfirmationBanner";
import { ErrorBanner } from "@/components/ErrorBanner";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { LoadingScreen } from "@/components/LoadingScreen";
import { MoneyInput } from "@/components/MoneyInput";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { api, type Id } from "@/lib/api";
import {
    buildCreditReminderText,
    creditBalanceCents,
    creditDueLabel,
    creditPaymentMethodLabels,
    isCreditOpen,
} from "@/lib/credit";
import { daysUntil, formatDateBR } from "@/lib/date";
import { friendlyError } from "@/lib/errors";
import { formatCents } from "@/lib/money";
import { formatPhone } from "@/lib/validation";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

export default function CreditDetailScreen() {
    const { colors } = useAppTheme();
    const params = useLocalSearchParams<{ id?: string }>();
    const customerId = typeof params.id === "string" && params.id
        ? (params.id as Id<"customers">)
        : undefined;

    const data = useQuery(api.credits.byCustomer, customerId
        ? { customerId }
        : "skip",
    );

    const registerPayment = useMutation(api.credits.registerPayment);

    const [paymentAmountCents, setPaymentAmountCents] = useState(0);
    const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "pix">("cash");
    const [paymentError, setPaymentError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [confirmingPayment, setConfirmingPayment] = useState(false);
    const [confirmCreditId, setConfirmCreditId] = useState<Id<"credits"> | null>(null);

    if (!customerId) {
        return (
            <>
                <ScreenHeader title="Fiado" helpKey="fiado" showBack />
                <Screen>
                    <ErrorBanner message="Cliente não encontrado. Volte para Contas de Fiado." />
                </Screen>
            </>
        );
    }

    if (data === undefined) {
        return <LoadingScreen />;
    }

    if (data === null) {
        return (
            <>
                <ScreenHeader title="Fiado" helpKey="fiado" showBack />
                <Screen>
                    <ErrorBanner
                        message="Este cliente não existe mais ou não pertence à sua loja."
                    />
                </Screen>
            </>
        );
    }

    const { customer, credits, payments } = data;

    const openCredits = credits.filter((c) => isCreditOpen(c));
    const totalBalanceCents = openCredits.reduce(
        (sum, c) => sum + creditBalanceCents(c),
        0,
    );
    const urgentCount = openCredits.filter((c) => daysUntil(c.dueDate) <= 3).length;
    const overdueCount = openCredits.filter((c) => daysUntil(c.dueDate) < 0).length;
    const hasPhone = Boolean(customer.phone);

    const handleOpenWhatsApp = () => {
        if (!customer.phone) return;
        const credit = openCredits[0];
        if (!credit) return;
        const text = buildCreditReminderText({
            customerName: customer.name,
            balanceCents: totalBalanceCents,
            dueDate: credit.dueDate,
        });
        void Linking.openURL(`https://wa.me/${onlyDigits(customer.phone)}?text=${encodeURIComponent(text)}`);
    };

    const handleCall = () => {
        if (!customer.phone) return;
        void Linking.openURL(`tel:${onlyDigits(customer.phone)}`);
    };

    const validatePayment = (creditId: Id<"credits">): boolean => {
        const credit = credits.find((c) => c._id === creditId);
        if (!credit) {
            setPaymentError("Fiado não encontrado.");
            return false;
        }
        const balance = creditBalanceCents(credit);
        if (paymentAmountCents <= 0) {
            setPaymentError("Digite um valor maior que zero.");
            return false;
        }
        if (paymentAmountCents > balance) {
            setPaymentError(`O valor não pode ser maior que o saldo devedor de ${formatCents(balance)}.`);
            return false;
        }
        setPaymentError(null);
        return true;
    };

    const handleOpenPayment = (creditId: Id<"credits">) => {
        if (!validatePayment(creditId)) return;
        setConfirmCreditId(creditId);
        setConfirmingPayment(true);
    };

    const handleConfirmPayment = async () => {
        if (!confirmCreditId) return;
        setSaving(true);
        setPaymentError(null);
        try {
            await registerPayment({
                creditId: confirmCreditId,
                amountCents: paymentAmountCents,
                method: paymentMethod,
            });
            setConfirmingPayment(false);
            setConfirmCreditId(null);
            setPaymentAmountCents(0);
            setPaymentMethod("cash");
        } catch (err) {
            setPaymentError(
                friendlyError(err, "Não foi possível registrar o pagamento. Tente de novo."),
            );
        } finally {
            setSaving(false);
        }
    };

    const handleCancelPayment = () => {
        setConfirmingPayment(false);
        setConfirmCreditId(null);
        setPaymentAmountCents(0);
        setPaymentMethod("cash");
    };

    return (
        <>
            <ScreenHeader
                title={customer.name}
                subtitle="Contas de Fiado"
                helpKey="fiado"
                showBack
            />
            <Screen>
                <ErrorBanner message={paymentError} />

                <View style={styles.headerCard}>
                    <Text style={styles.customerName}>{customer.name}</Text>
                    {customer.phone ? (
                        <Text style={styles.customerPhone}>
                            Telefone: {formatPhone(customer.phone)}
                        </Text>
                    ) : null}
                    {customer.address ? (
                        <Text style={styles.customerAddress}>
                            Endereço: {customer.address}
                        </Text>
                    ) : null}
                </View>

                <View style={styles.summaryRow}>
                    <BigButton
                        label={formatCents(totalBalanceCents)}
                        description="Total em aberto"
                        variant="danger"
                        style={styles.summaryButton}
                        onPress={() => {}}
                    />
                    <BigButton
                        label={String(openCredits.length)}
                        description="Compras fiadas"
                        variant="primary"
                        style={styles.summaryButton}
                        onPress={() => {}}
                    />
                </View>

                {overdueCount > 0 ? (
                    <FeedbackBanner
                        tone="danger"
                        icon="⚠"
                        title={`${overdueCount} conta${overdueCount === 1 ? "" : "s"} atrasada${overdueCount === 1 ? "" : "s"}`}
                        message="Registre o pagamento para quitar o fiado."
                    />
                ) : urgentCount > 0 ? (
                    <FeedbackBanner
                        tone="warning"
                        icon="⏰"
                        title={`${urgentCount} conta${urgentCount === 1 ? "" : "s"} vencendo`}
                        message="Falta pouco para a data combinada de pagamento."
                    />
                ) : null}

                {openCredits.length > 0 ? (
                    <>
                        <Text style={styles.sectionTitle}>Compras em aberto</Text>
                        {openCredits.map((credit) => {
                            const balance = creditBalanceCents(credit);
                            const days = daysUntil(credit.dueDate);
                            const label = creditDueLabel(days);
                            const tone = days < 0 ? "danger" : days <= 3 ? "warning" : "ok";
                            const toneBg =
                                tone === "danger"
                                    ? colors.dangerBg
                                    : tone === "warning"
                                      ? colors.warnBg
                                      : colors.successBg;
                            const toneFg =
                                tone === "danger"
                                    ? colors.danger
                                    : tone === "warning"
                                      ? colors.warnInk
                                      : colors.success;
                            return (
                                <View key={credit._id} style={styles.creditCard}>
                                    <View style={styles.creditTop}>
                                        <View style={styles.creditInfo}>
                                            <Text style={styles.creditSaleNumber}>
                                                Venda nº {credit.saleId.toString().slice(-6)}
                                            </Text>
                                            <Text style={styles.creditTotal}>
                                                Total: {formatCents(credit.totalCents)}
                                            </Text>
                                            <Text style={styles.creditPaid}>
                                                Pago: {formatCents(credit.paidCents)}
                                            </Text>
                                        </View>
                                        <View style={styles.creditBalance}>
                                            <Text style={[styles.balanceValue, { color: toneFg }]}>
                                                Saldo: {formatCents(balance)}
                                            </Text>
                                            <Text style={[styles.badge, { backgroundColor: toneBg }]}>
                                                <Text style={[styles.badgeText, { color: toneFg }]}>
                                                    {label}
                                                </Text>
                                            </Text>
                                            <Text style={styles.creditDue}>
                                                Vence: {formatDateBR(credit.dueDate)}
                                            </Text>
                                        </View>
                                    </View>
                                    <View style={styles.creditActions}>
                                        <MoneyInput
                                            label="Valor recebido"
                                            info="Digite quanto o cliente pagou desta compra."
                                            required
                                            valueCents={paymentAmountCents}
                                            onChangeCents={setPaymentAmountCents}
                                            error={paymentError}
                                        />
                                        <View style={styles.methodRow}>
                                            <Text style={styles.methodLabel}>Forma:</Text>
                                            <Pressable
                                                onPress={() => setPaymentMethod("cash")}
                                                accessibilityRole="button"
                                                style={[
                                                    styles.methodChip,
                                                    paymentMethod === "cash"
                                                        ? styles.methodChipActive
                                                        : null,
                                                ]}
                                            >
                                                <Text style={styles.methodChipText}>
                                                    Dinheiro
                                                </Text>
                                            </Pressable>
                                            <Pressable
                                                onPress={() => setPaymentMethod("card")}
                                                accessibilityRole="button"
                                                style={[
                                                    styles.methodChip,
                                                    paymentMethod === "card"
                                                        ? styles.methodChipActive
                                                        : null,
                                                ]}
                                            >
                                                <Text style={styles.methodChipText}>
                                                    Cartão
                                                </Text>
                                            </Pressable>
                                            <Pressable
                                                onPress={() => setPaymentMethod("pix")}
                                                accessibilityRole="button"
                                                style={[
                                                    styles.methodChip,
                                                    paymentMethod === "pix"
                                                        ? styles.methodChipActive
                                                        : null,
                                                ]}
                                            >
                                                <Text style={styles.methodChipText}>
                                                    Pix
                                                </Text>
                                            </Pressable>
                                        </View>
                                        <BigButton
                                            label="Registrar pagamento"
                                            description={`Confirmar ${formatCents(paymentAmountCents)}`}
                                            icon="✓"
                                            variant="success"
                                            onPress={() => handleOpenPayment(credit._id)}
                                            loading={saving && confirmCreditId === credit._id}
                                            disabled={paymentAmountCents <= 0}
                                            style={styles.payButton}
                                        />
                                        {confirmingPayment && confirmCreditId === credit._id ? (
                                            <ConfirmationBanner
                                                visible
                                                title="Confirmar pagamento?"
                                                message={`Você vai registrar ${formatCents(
                                                    paymentAmountCents,
                                                )} recebidos de ${customer.name} (${creditPaymentMethodLabels[paymentMethod]}). Confirma?`}
                                                confirmLabel="Sim, confirmar"
                                                cancelLabel="Não, voltar"
                                                loading={saving}
                                                onConfirm={handleConfirmPayment}
                                                onCancel={handleCancelPayment}
                                            />
                                        ) : null}
                                    </View>
                                </View>
                            );
                        })}
                    </>
                ) : null}

                {payments.length > 0 ? (
                    <>
                        <Text style={styles.sectionTitle}>Pagamentos registrados</Text>
                        {payments.map((payment) => (
                            <View key={payment._id} style={styles.paymentRow}>
                                <Text style={styles.paymentValue}>
                                    {formatCents(payment.amountCents)}
                                </Text>
                                <Text style={styles.paymentMethod}>
                                    {creditPaymentMethodLabels[payment.method]}
                                </Text>
                                <Text style={styles.paymentDate}>
                                    {formatDateBR(payment.paidAt)}
                                </Text>
                            </View>
                        ))}
                    </>
                ) : null}

                {openCredits.length === 0 && payments.length === 0 ? (
                    <View style={styles.emptyBox}>
                        <Text style={styles.emptyTitle}>Sem fiados deste cliente</Text>
                        <Text style={styles.emptyText}>
                            Este cliente não tem compras fiadas em aberto.
                        </Text>
                    </View>
                ) : null}

                <View style={styles.actionRow}>
                    {hasPhone ? (
                        <>
                            <BigButton
                                label="Ligar para o cliente"
                                icon="📞"
                                variant="secondary"
                                onPress={handleCall}
                                style={styles.actionButton}
                            />
                            <BigButton
                                label="Cobrar no WhatsApp"
                                icon="💬"
                                variant="secondary"
                                onPress={handleOpenWhatsApp}
                                style={styles.actionButton}
                            />
                        </>
                    ) : (
                        <BigButton
                            label="Cliente sem telefone"
                            variant="secondary"
                            disabled
                            onPress={() => {}}
                            style={styles.actionButton}
                        />
                    )}
                </View>
            </Screen>
        </>
    );
}

function onlyDigits(value: string): string {
    return value.replace(/\D/g, "");
}

const styles = StyleSheet.create({
    headerCard: {
        backgroundColor: theme.colors.surface,
        borderWidth: 2,
        borderColor: theme.colors.border,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.xs,
        marginBottom: theme.spacing.md,
    },
    customerName: {
        fontSize: theme.font.title,
        lineHeight: theme.lineHeight.title,
        fontWeight: "800",
        color: theme.colors.text,
    },
    customerPhone: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.textMuted,
    },
    customerAddress: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.textMuted,
    },
    summaryRow: {
        flexDirection: "row",
        gap: theme.spacing.md,
        marginBottom: theme.spacing.lg,
    },
    summaryButton: {
        flex: 1,
    },
    sectionTitle: {
        fontSize: 24,
        lineHeight: 30,
        fontWeight: "800",
        color: theme.colors.text,
        marginTop: theme.spacing.sm,
        marginBottom: theme.spacing.sm,
    },
    creditCard: {
        backgroundColor: theme.colors.background,
        borderWidth: 2,
        borderColor: theme.colors.borderLight,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.md,
        marginBottom: theme.spacing.md,
    },
    creditTop: {
        flexDirection: "row",
        justifyContent: "space-between",
        gap: theme.spacing.md,
    },
    creditInfo: {
        flex: 1,
        gap: 2,
    },
    creditSaleNumber: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
        fontWeight: "700",
    },
    creditTotal: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.text,
        fontWeight: "700",
    },
    creditPaid: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    creditBalance: {
        gap: theme.spacing.xs,
    },
    balanceValue: {
        fontSize: theme.font.bodyLarge,
        lineHeight: 28,
        fontWeight: "800",
    },
    creditDue: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    badge: {
        borderRadius: theme.radius.pill,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 2,
        alignSelf: "flex-start",
    },
    badgeText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: "800",
    },
    creditActions: {
        gap: theme.spacing.md,
    },
    paymentInput: {
        minHeight: theme.touch.button,
    },
    methodRow: {
        flexDirection: "row",
        gap: theme.spacing.sm,
        marginTop: theme.spacing.xs,
    },
    methodLabel: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        fontWeight: "700",
        color: theme.colors.textMuted,
    },
    methodChip: {
        borderWidth: 2,
        borderColor: theme.colors.border,
        borderRadius: theme.radius.md,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        alignItems: "center",
    },
    methodChipActive: {
        borderColor: theme.colors.primary,
        backgroundColor: theme.colors.card,
    },
    methodChipText: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
        color: theme.colors.text,
    },
    payButton: {
        marginTop: theme.spacing.xs,
    },
    paymentRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: theme.spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.borderLight,
    },
    paymentValue: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
        color: theme.colors.text,
    },
    paymentMethod: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    paymentDate: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    emptyBox: {
        backgroundColor: theme.colors.surface,
        borderWidth: 2,
        borderColor: theme.colors.borderLight,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.xl,
        alignItems: "center",
        gap: theme.spacing.sm,
        marginTop: theme.spacing.lg,
    },
    emptyTitle: {
        fontSize: theme.font.bodyLarge,
        lineHeight: 28,
        fontWeight: "800",
        color: theme.colors.text,
    },
    emptyText: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    actionRow: {
        flexDirection: "row",
        gap: theme.spacing.md,
        marginTop: theme.spacing.lg,
    },
    actionButton: {
        flex: 1,
    },
});
