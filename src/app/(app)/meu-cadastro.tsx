import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation, useQuery } from "convex/react";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { ConfirmationBanner } from "@/components/ConfirmationBanner";
import { FeedbackBanner } from "@/components/FeedbackBanner";
import { LoadingScreen } from "@/components/LoadingScreen";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { StoreForm } from "@/components/StoreForm";
import { ACCOUNT_INACTIVE_LIMIT_DAYS, remainingInactiveDays } from "@/lib/account";
import { api } from "@/lib/api";
import { formatDateBR } from "@/lib/date";
import { friendlyError } from "@/lib/errors";
import type { StoreFormValues } from "@/lib/types";
import { formatPhone } from "@/lib/validation";
import { theme } from "@/theme";

export default function MyRegistrationScreen() {
    const { signOut } = useAuthActions();
    const store = useQuery(api.stores.getMine);
    const me = useQuery(api.users.current);
    const updateStore = useMutation(api.stores.update);
    const deactivateAccount = useMutation(api.users.deactivateAccount);
    const [saved, setSaved] = useState(false);
    const [deactivateVisible, setDeactivateVisible] = useState(false);
    const [deactivating, setDeactivating] = useState(false);

    useEffect(() => {
        if (!saved) return;
        const timer = setTimeout(() => {
            if (router.canGoBack()) router.back();
            else router.replace("/inicio");
        }, 1500);
        return () => clearTimeout(timer);
    }, [saved]);

    if (store === undefined || me === undefined) {
        return <LoadingScreen />;
    }
    if (store === null) {
        return null;
    }

    const handleUpdate = async (values: StoreFormValues) => {
        await updateStore(values);
        setSaved(true);
    };

    const handleDeactivate = async () => {
        setDeactivating(true);
        try {
            await deactivateAccount({});
            await signOut();
            router.replace("/login");
        } catch (error) {
            Alert.alert(
                "Não foi possível desativar",
                friendlyError(error, "Tente de novo em alguns instantes."),
            );
            setDeactivating(false);
            setDeactivateVisible(false);
        }
    };

    return (
        <>
            <ScreenHeader
                title="Meus Dados"
                subtitle="Dados do estabelecimento"
                helpKey="meu-cadastro"
                showBack
            />
            <Screen>
                {saved ? (
                    <FeedbackBanner
                        tone="success"
                        icon="✓"
                        title="Dados salvos!"
                        message="As notas novas já usam estas informações."
                    />
                ) : null}

                <View style={styles.accountCard}>
                    <Text style={styles.sectionTitle}>Sua conta</Text>
                    <View style={styles.accountRow}>
                        <Text style={styles.accountLabel}>Nome</Text>
                        <Text style={styles.accountValue}>{me?.name ?? "—"}</Text>
                    </View>
                    <View style={styles.accountRow}>
                        <Text style={styles.accountLabel}>E-mail</Text>
                        <Text style={styles.accountValue}>{me?.email ?? "—"}</Text>
                    </View>
                    <View style={styles.accountRow}>
                        <Text style={styles.accountLabel}>Telefone</Text>
                        <Text style={styles.accountValue}>
                            {me?.phone ? formatPhone(me.phone) : "—"}
                        </Text>
                    </View>
                    <View style={styles.accountRow}>
                        <Text style={styles.accountLabel}>Última atividade</Text>
                        <Text style={styles.accountValue}>
                            {me?.lastActiveAt
                                ? formatDateBR(me.lastActiveAt)
                                : "—"}
                        </Text>
                    </View>
                    <View style={styles.accountRow}>
                        <Text style={styles.accountLabel}>Dias sem usar</Text>
                        <Text style={styles.accountValue}>
                            {me?.inactiveDays ?? 0} dia
                            {(me?.inactiveDays ?? 0) === 1 ? "" : "s"}
                        </Text>
                    </View>
                </View>

                {(me?.inactiveDays ?? 0) >= 300 ? (
                    <FeedbackBanner
                        tone="warning"
                        icon="⏰"
                        title="Sua conta está quase inativa"
                        message={`Faltam ${remainingInactiveDays(
                            me?.inactiveDays ?? 0,
                        )} dias para a conta e os dados serem apagados. Entre no app e use normalmente para reiniciar o contador.`}
                    />
                ) : null}

                <Text style={styles.intro}>
                    Confira os dados do estabelecimento. Eles aparecem no cabeçalho das
                    notas enviadas aos clientes.
                </Text>

                <StoreForm
                    initial={store}
                    submitLabel="Salvar Alterações"
                    summaryTitle="Confira antes de salvar:"
                    onSubmit={handleUpdate}
                />

                <View style={styles.accountCard}>
                    <Text style={styles.sectionTitle}>Desativar minha conta</Text>
                    <Text style={styles.intro}>
                        Sua loja, produtos, clientes, vendas e fiados continuam
                        guardados. A conta fica desativada e volta ao normal quando
                        você entrar de novo. Se ficar {ACCOUNT_INACTIVE_LIMIT_DAYS}{" "}
                        dias sem atividade, a conta e todos os dados serão apagados
                        definitivamente.
                    </Text>
                    <BigButton
                        label="Desativar minha conta"
                        description="Seus dados ficam guardados por até 365 dias"
                        icon="⏸"
                        variant="danger"
                        onPress={() => setDeactivateVisible(true)}
                    />

                    {deactivateVisible ? (
                        <ConfirmationBanner
                            visible
                            title="Desativar sua conta?"
                            message="Você vai sair da conta agora. A loja, os produtos, os clientes e o histórico continuam guardados. Para voltar, basta entrar com o mesmo e-mail e senha ou com o Google. Depois de 365 dias sem atividade, tudo será apagado e não poderá ser recuperado."
                            confirmLabel="Sim, desativar"
                            cancelLabel="Não, manter"
                            destructive
                            loading={deactivating}
                            onConfirm={() => {
                                void handleDeactivate();
                            }}
                            onCancel={() => setDeactivateVisible(false)}
                        />
                    ) : null}
                </View>
            </Screen>
        </>
    );
}

const styles = StyleSheet.create({
    accountCard: {
        backgroundColor: theme.colors.card,
        borderWidth: 2,
        borderColor: theme.colors.border,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.md,
    },
    sectionTitle: {
        fontSize: 24,
        lineHeight: 30,
        fontWeight: "700",
        color: theme.colors.text,
    },
    accountRow: {
        gap: 2,
    },
    accountLabel: {
        fontSize: theme.font.small,
        fontWeight: "700",
        color: theme.colors.textMuted,
    },
    accountValue: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.text,
    },
    intro: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.text,
    },
});
