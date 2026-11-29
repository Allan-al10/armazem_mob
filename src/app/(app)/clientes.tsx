import { useMutation, useQuery } from "convex/react";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { ChoiceRow } from "@/components/ChoiceRow";
import { ConfirmationBanner } from "@/components/ConfirmationBanner";
import { ErrorBanner } from "@/components/ErrorBanner";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TextField } from "@/components/TextField";
import { api, type Doc } from "@/lib/api";
import { friendlyError } from "@/lib/errors";
import { formatPhone, normalizeForSearch } from "@/lib/validation";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

const FILTER_OPTIONS = [
    { value: "active", label: "Ativos" },
    { value: "all", label: "Todos" },
] as const;

export default function CustomersScreen() {
    const { colors } = useAppTheme();
    const [showInactive, setShowInactive] = useState(false);
    const [search, setSearch] = useState("");
    const [selected, setSelected] = useState<Doc<"customers"> | null>(null);
    const [workingId, setWorkingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<string | null>(null);

    const customers = useQuery(api.customers.list, {
        includeInactive: showInactive,
    });
    const deactivateCustomer = useMutation(api.customers.remove);
    const reactivateCustomer = useMutation(api.customers.reactivate);

    const query = normalizeForSearch(search);
    const filtered = (customers ?? []).filter((customer) =>
        query ? customer.nameQuery.includes(query) : true,
    );
    const inactiveCount = (customers ?? []).filter(
        (customer) => customer.active === false,
    ).length;

    const handleDeactivate = async (customer: Doc<"customers">) => {
        setWorkingId(customer._id);
        setError(null);
        setFeedback(null);
        try {
            await deactivateCustomer({ customerId: customer._id });
            setSelected(null);
            setFeedback(`${customer.name} foi desativado. O histórico continua guardado.`);
        } catch (err) {
            setError(
                friendlyError(err, "Não foi possível desativar o cliente. Tente de novo."),
            );
        } finally {
            setWorkingId(null);
        }
    };

    const handleReactivate = async (customer: Doc<"customers">) => {
        setWorkingId(customer._id);
        setError(null);
        setFeedback(null);
        try {
            await reactivateCustomer({ customerId: customer._id });
            setFeedback(`${customer.name} foi reativado.`);
        } catch (err) {
            setError(
                friendlyError(err, "Não foi possível reativar o cliente. Tente de novo."),
            );
        } finally {
            setWorkingId(null);
        }
    };

    return (
        <>
            <ScreenHeader
                title="Clientes"
                subtitle="Desativar ou reativar cadastros"
                helpKey="clientes"
                showBack
            />
            <Screen>
                <TextField
                    label="Buscar cliente"
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Digite o nome do cliente"
                    autoCapitalize="words"
                    autoCorrect={false}
                />

                <View style={styles.filterGroup}>
                    <Text style={[styles.filterLabel, { color: colors.textMuted }]}>
                        Mostrar
                    </Text>
                    <ChoiceRow
                        options={FILTER_OPTIONS}
                        value={showInactive ? "all" : "active"}
                        onChange={(value) => {
                            setShowInactive(value === "all");
                            setFeedback(null);
                        }}
                    />
                </View>

                {feedback ? (
                    <FeedbackBanner
                        tone="success"
                        icon="✓"
                        title="Tudo certo"
                        message={feedback}
                    />
                ) : null}
                <ErrorBanner message={error} />

                {customers === undefined ? (
                    <View style={styles.loadingBox}>
                        <ActivityIndicator size="large" color={colors.primary} />
                        <Text style={[styles.loadingText, { color: colors.textMuted }]}>
                            Carregando clientes...
                        </Text>
                    </View>
                ) : customers.length === 0 ? (
                    <View
                        style={[
                            styles.emptyBox,
                            { backgroundColor: colors.card, borderColor: colors.border },
                        ]}
                    >
                        <Text style={[styles.emptyTitle, { color: colors.text }]}>
                            {showInactive
                                ? "Nenhum cliente cadastrado."
                                : "Nenhum cliente ativo."}
                        </Text>
                        <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                            {showInactive
                                ? "Os clientes aparecem aqui depois da primeira venda."
                                : "Toque em Todos para ver os clientes desativados."}
                        </Text>
                    </View>
                ) : (
                    <>
                        <Text style={[styles.summary, { color: colors.textMuted }]}>
                            {filtered.length} cliente{filtered.length === 1 ? "" : "s"}
                            {inactiveCount > 0
                                ? ` • ${inactiveCount} desativado${
                                      inactiveCount === 1 ? "" : "s"
                                  }`
                                : ""}
                        </Text>

                        {filtered.length === 0 ? (
                            <View
                                style={[
                                    styles.emptyBox,
                                    {
                                        backgroundColor: colors.card,
                                        borderColor: colors.border,
                                    },
                                ]}
                            >
                                <Text style={[styles.emptyTitle, { color: colors.text }]}>
                                    Nenhum cliente encontrado.
                                </Text>
                                <Text
                                    style={[styles.emptyText, { color: colors.textMuted }]}
                                >
                                    Confira o nome digitado na busca.
                                </Text>
                            </View>
                        ) : (
                            filtered.map((customer) => {
                                const inactive = customer.active === false;
                                const working = workingId === customer._id;
                                return (
                                    <Pressable
                                        key={customer._id}
                                        onPress={() =>
                                            router.push({
                                                pathname: "/clientes/[id]",
                                                params: { id: customer._id },
                                            })
                                        }
                                        accessibilityRole="button"
                                        accessibilityLabel={`Detalhes do cliente ${customer.name}`}
                                        style={({ pressed }: { pressed: boolean }) => [
                                            styles.card,
                                            {
                                                backgroundColor: colors.card,
                                                borderColor: colors.border,
                                                opacity: inactive ? 0.85 : 1,
                                            },
                                            pressed ? styles.pressed : null,
                                        ]}
                                    >
                                        <View style={styles.nameRow}>
                                            <Text
                                                style={[styles.name, { color: colors.text }]}
                                            >
                                                {customer.name}
                                            </Text>
                                            {inactive ? (
                                                <View
                                                    style={[
                                                        styles.badge,
                                                        {
                                                            backgroundColor:
                                                                colors.surfaceStrong,
                                                        },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.badgeText,
                                                            { color: colors.textMuted },
                                                        ]}
                                                    >
                                                        Desativado
                                                    </Text>
                                                </View>
                                            ) : null}
                                        </View>
                                        <Text
                                            style={[
                                                styles.detail,
                                                { color: colors.textMuted },
                                            ]}
                                        >
                                            {customer.phone
                                                ? formatPhone(customer.phone)
                                                : "Sem telefone cadastrado"}
                                        </Text>
                                        {customer.address ? (
                                            <Text
                                                style={[
                                                    styles.detail,
                                                    { color: colors.textMuted },
                                                ]}
                                            >
                                                {customer.address}
                                            </Text>
                                        ) : null}

                                        <BigButton
                                            label={
                                                inactive
                                                    ? "Reativar cliente"
                                                    : "Desativar cliente"
                                            }
                                            description={
                                                inactive
                                                    ? "Voltar a sugerir o nome nas vendas"
                                                    : "O histórico de vendas e fiados continua guardado"
                                            }
                                            icon={inactive ? "↩" : "⏸"}
                                            variant={inactive ? "success" : "secondary"}
                                            loading={working}
                                            onPress={() => {
                                                if (inactive) void handleReactivate(customer);
                                                else setSelected(customer);
                                            }}
                                        />

                                        {selected !== null &&
                                        selected._id === customer._id ? (
                                            <ConfirmationBanner
                                                visible
                                                title="Desativar cliente?"
                                                message={`Tem certeza que deseja desativar "${
                                                    customer.name
                                                }"? O nome deixa de aparecer nas novas vendas, mas o histórico de vendas e fiados continua guardado. Você pode reativar depois.`}
                                                confirmLabel="Sim, desativar"
                                                cancelLabel="Não, manter"
                                                destructive
                                                loading={workingId === customer._id}
                                                onConfirm={() => {
                                                    if (selected) void handleDeactivate(selected);
                                                }}
                                                onCancel={() => setSelected(null)}
                                            />
                                        ) : null}
                                    </Pressable>
                                );
                            })
                        )}
                    </>
                )}
            </Screen>
        </>
    );
}

const styles = StyleSheet.create({
    filterGroup: {
        gap: theme.spacing.sm,
    },
    filterLabel: {
        fontSize: theme.font.small,
        fontWeight: "700",
    },
    loadingBox: {
        alignItems: "center",
        gap: theme.spacing.md,
        paddingVertical: theme.spacing.xxl,
    },
    loadingText: {
        fontSize: theme.font.body,
    },
    emptyBox: {
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.xs,
    },
    emptyTitle: {
        fontSize: theme.font.body,
        fontWeight: "700",
    },
    emptyText: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
    },
    summary: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
    },
    card: {
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
    },
    nameRow: {
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: theme.spacing.sm,
    },
    name: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
    },
    badge: {
        borderRadius: theme.radius.pill,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 2,
    },
    badgeText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: "700",
    },
    detail: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
    },
    pressed: {
        opacity: 0.75,
    },
});
