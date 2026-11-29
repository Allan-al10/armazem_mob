import { useMutation, useQuery } from "convex/react";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { ConfirmationBanner } from "@/components/ConfirmationBanner";
import { ErrorBanner } from "@/components/ErrorBanner";
import { TextField } from "@/components/TextField";
import { LoadingScreen } from "@/components/LoadingScreen";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { api, type Id } from "@/lib/api";
import { formatDateBR } from "@/lib/date";
import { friendlyError } from "@/lib/errors";
import { formatCents } from "@/lib/money";
import { formatPhone, normalizeForSearch } from "@/lib/validation";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

export default function CustomerDetailScreen() {
    const { colors } = useAppTheme();
    const params = useLocalSearchParams<{ id?: string }>();
    const customerIdRaw = typeof params.id === "string" && params.id
        ? (params.id as Id<"customers">)
        : undefined;

    const customer = useQuery(api.customers.get, customerIdRaw
        ? { customerId: customerIdRaw }
        : "skip",
    );
    const sales = useQuery(api.sales.byCustomer, customerIdRaw
        ? { customerId: customerIdRaw }
        : "skip",
    );

    const deactivateCustomer = useMutation(api.customers.remove);
    const [error, setError] = useState<string | null>(null);
    const [deactivating, setDeactivating] = useState(false);
    const [search, setSearch] = useState("");

    if (!customerIdRaw) {
        return (
            <>
                <ScreenHeader title="Cliente" helpKey="clientes" showBack />
                <Screen>
                    <ErrorBanner message="Cliente não encontrado." />
                </Screen>
            </>
        );
    }

    if (customer === undefined || sales === undefined) {
        return <LoadingScreen />;
    }

    if (customer === null) {
        return (
            <>
                <ScreenHeader title="Cliente" helpKey="clientes" showBack />
                <Screen>
                    <ErrorBanner
                        message="Este cliente não existe mais ou não pertence à sua loja."
                    />
                </Screen>
            </>
        );
    }

    const completedSales = sales.filter((sale) => sale.status === "completed");
    const totalSpentCents = completedSales.reduce(
        (sum, sale) => sum + sale.totalCents,
        0,
    );
    const cardSalesCount = completedSales.filter(
        (sale) => sale.paymentMethod === "card",
    ).length;
    const creditSalesCount = completedSales.filter(
        (sale) => sale.paymentMethod === "credit_account",
    ).length;
    const inactive = customer.active === false;

    const handleDeactivate = async () => {
        setDeactivating(true);
        setError(null);
        try {
            await deactivateCustomer({ customerId: customer._id });
            router.replace("/clientes");
        } catch (err) {
            setError(
                friendlyError(err, "Não foi possível desativar o cliente. Tente de novo."),
            );
        } finally {
            setDeactivating(false);
        }
    };

    const handleOpenWhatsApp = () => {
        if (!customer.phone) return;
        void Linking.openURL(`https://wa.me/${customer.phone}`);
    };

    const handleCall = () => {
        if (!customer.phone) return;
        void Linking.openURL(`tel:${customer.phone}`);
    };

    return (
        <>
            <ScreenHeader
                title={customer.name}
                subtitle="Detalhes do cliente"
                helpKey="clientes"
                showBack
            />
            <Screen>
                <ErrorBanner message={error} />

                <View style={styles.headerCard}>
                    <Text style={styles.customerName}>{customer.name}</Text>
                    {inactive ? (
                        <View style={[styles.badge, { backgroundColor: colors.surfaceStrong }]}>
                            <Text style={[styles.badgeText, { color: colors.textMuted }]}>
                                Desativado
                            </Text>
                        </View>
                    ) : null}
                    {customer.phone ? (
                        <Pressable
                            onPress={handleCall}
                            accessibilityRole="button"
                            accessibilityLabel={`Ligar para ${customer.phone}`}
                            style={styles.contactRow}
                        >
                            <Text style={styles.contactLabel}>Telefone</Text>
                            <Text style={styles.contactValue}>{formatPhone(customer.phone)}</Text>
                        </Pressable>
                    ) : (
                        <View style={styles.contactRow}>
                            <Text style={styles.contactLabel}>Telefone</Text>
                            <Text style={styles.contactValue}>Sem telefone cadastrado</Text>
                        </View>
                    )}
                    {customer.address ? (
                        <View style={styles.contactRow}>
                            <Text style={styles.contactLabel}>Endereço</Text>
                            <Text style={styles.contactValue}>{customer.address}</Text>
                        </View>
                    ) : null}
                    {customer.phone ? (
                        <View style={styles.actionRowSmall}>
                            <BigButton
                                label="Ligar"
                                icon="📞"
                                variant="secondary"
                                onPress={handleCall}
                                style={styles.smallActionButton}
                            />
                            <BigButton
                                label="WhatsApp"
                                icon="💬"
                                variant="secondary"
                                onPress={handleOpenWhatsApp}
                                style={styles.smallActionButton}
                            />
                        </View>
                    ) : null}
                </View>

                <View style={styles.summaryRow}>
                    <BigButton
                        label={formatCents(totalSpentCents)}
                        description="Total gasto em compras"
                        variant="primary"
                        style={styles.summaryButton}
                        onPress={() => {}}
                    />
                    <BigButton
                        label={String(completedSales.length)}
                        description="Compras realizadas"
                        variant="secondary"
                        style={styles.summaryButton}
                        onPress={() => {}}
                    />
                    <BigButton
                        label={String(cardSalesCount)}
                        description="Pagamentos em cartão"
                        variant="secondary"
                        style={styles.summaryButton}
                        onPress={() => {}}
                    />
                    <BigButton
                        label={String(creditSalesCount)}
                        description="Compras fiado"
                        variant="danger"
                        style={styles.summaryButton}
                        onPress={() => {}}
                    />
                    <BigButton
                        label={inactive ? "Reativar" : "Desativar"}
                        description={inactive ? "Voltar a aparecer nas vendas" : "O histórico continua guardado"}
                        variant={inactive ? "success" : "danger"}
                        style={styles.summaryButton}
                        onPress={() => {
                            setDeactivating(true);
                            setError(null);
                            void deactivateCustomer({ customerId: customer._id }).then(() => {
                                setDeactivating(false);
                                router.replace("/clientes");
                            }).catch((err) => {
                                setDeactivating(false);
                                setError(
                                    friendlyError(err, "Não foi possível reativar o cliente."),
                                );
                            });
                        }}
                    />
                </View>

                {inactive ? (
                    <ConfirmationBanner
                        visible
                        title="Desativar cliente?"
                        message={`Tem certeza que deseja desativar "${
                            customer.name
                        }"? O nome deixa de aparecer nas novas vendas, mas o histórico de vendas continua guardado. Você pode reativar depois.`}
                        confirmLabel="Sim, desativar"
                        cancelLabel="Não, manter"
                        destructive
                        loading={deactivating}
                        onConfirm={handleDeactivate}
                        onCancel={() => setDeactivating(false)}
                    />
                ) : null}

                {completedSales.length > 0 ? (
                    <>
                        <TextField
                            label="Pesquisar compras"
                            placeholder="Número da venda, data ou valor"
                            value={search}
                            onChangeText={setSearch}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />

                        <Text style={styles.sectionTitle}>Histórico de compras</Text>
                        {(() => {
                            const query = normalizeForSearch(search);
                            const filtered = query
                                ? completedSales.filter((sale) => {
                                      const numberText = sale.number
                                          .toString()
                                          .padStart(6, "0");
                                      const dateText = formatDateBR(
                                          sale.createdAt,
                                      ).replace(/\//g, "");
                                      const valueText = formatCents(
                                          sale.totalCents,
                                      ).replace(/[^\d]/g, "");
                                      return (
                                          numberText.includes(query) ||
                                          dateText.includes(query) ||
                                          valueText.includes(query)
                                      );
                                  })
                                : completedSales;
                            return filtered.length > 0 ? (
                                filtered.map((sale) => (
                                    <View key={sale._id} style={styles.saleRow}>
                                        <View style={styles.saleInfo}>
                                            <Text style={styles.saleNumber}>
                                                Venda nº {sale.number.toString().padStart(6, "0")}
                                            </Text>
                                            <Text style={styles.saleDate}>
                                                {formatDateBR(sale.createdAt)}
                                            </Text>
                                        </View>
                                        <Text style={styles.saleTotal}>
                                            {formatCents(sale.totalCents)}
                                        </Text>
                                    </View>
                                ))
                            ) : (
                                <View style={styles.emptyBox}>
                                    <Text style={styles.emptyTitle}>
                                        Nenhuma compra encontrada
                                    </Text>
                                    <Text style={styles.emptyText}>
                                        Confira o número da venda, a data ou o valor digitado.
                                    </Text>
                                </View>
                            );
                        })()}
                    </>
                ) : (
                    <View style={styles.emptyBox}>
                        <Text style={styles.emptyTitle}>Nenhuma compra registrada</Text>
                        <Text style={styles.emptyText}>
                            Este cliente ainda não realizou compras no estabelecimento.
                        </Text>
                    </View>
                )}

                <View style={styles.actionRow}>
                    <BigButton
                        label="Voltar para Clientes"
                        icon="←"
                        variant="secondary"
                        onPress={() => router.back()}
                    />
                </View>
            </Screen>
        </>
    );
}

const styles = StyleSheet.create({
    headerCard: {
        backgroundColor: theme.colors.surface,
        borderWidth: 2,
        borderColor: theme.colors.border,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.sm,
        marginBottom: theme.spacing.lg,
    },
    customerName: {
        fontSize: theme.font.title,
        lineHeight: theme.lineHeight.title,
        fontWeight: "800",
        color: theme.colors.text,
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
    contactRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: theme.spacing.xs,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.borderLight,
    },
    contactLabel: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        fontWeight: "700",
        color: theme.colors.textMuted,
    },
    contactValue: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.text,
    },
    summaryRow: {
        flexDirection: "row",
        gap: theme.spacing.md,
        marginBottom: theme.spacing.lg,
    },
    summaryButton: {
        flex: 1,
    },
    smallActionButton: {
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
    saleRow: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingVertical: theme.spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.borderLight,
    },
    saleInfo: {
        gap: 2,
    },
    saleNumber: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
        color: theme.colors.text,
    },
    saleDate: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    saleTotal: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "800",
        color: theme.colors.primary,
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
        marginTop: theme.spacing.lg,
    },
    actionRowSmall: {
        flexDirection: "row",
        gap: theme.spacing.md,
        marginTop: theme.spacing.md,
    },
});
