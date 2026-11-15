import { useAuthActions } from "@convex-dev/auth/react";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { FormErrorSummary } from "@/components/FormErrorSummary";
import { LoadingScreen } from "@/components/LoadingScreen";
import { Logo } from "@/components/Logo";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { StepIndicator } from "@/components/StepIndicator";
import { TextField } from "@/components/TextField";
import { useAuthFlow } from "@/lib/authFlow";
import { friendlyError } from "@/lib/errors";
import { fieldHelp } from "@/lib/help";
import {
    formatPhone,
    isValidPassword,
    isValidPhone,
    normalizeSpaces,
    onlyDigits,
} from "@/lib/validation";
import { theme } from "@/theme";

type FieldErrors = {
    name?: string;
    phone?: string;
};

export default function SignupScreen() {
    const { signIn } = useAuthActions();
    const { pendingSignup, setPendingSignup } = useAuthFlow();
    const [name, setName] = useState("");
    const [phone, setPhone] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!pendingSignup) {
            router.replace("/login");
        }
    }, [pendingSignup]);

    const clearError = (key: keyof FieldErrors) => {
        setErrors((current) => ({ ...current, [key]: undefined }));
        setFormError(null);
    };

    const goBack = () => {
        setPendingSignup(null);
        router.replace("/login");
    };

    const handleSubmit = async () => {
        if (!pendingSignup || loading) return;

        const nextErrors: FieldErrors = {};
        if (!normalizeSpaces(name)) {
            nextErrors.name = "Digite seu nome completo.";
        }
        if (!isValidPhone(phone)) {
            nextErrors.phone = "Digite um telefone com DDD. Exemplo: (11) 91234-5678.";
        }

        setErrors(nextErrors);
        setFormError(null);
        if (Object.keys(nextErrors).length > 0) return;

        if (!isValidPassword(pendingSignup.password)) {
            setFormError(
                "A senha precisa ter pelo menos 8 caracteres. Volte e ajuste a senha.",
            );
            return;
        }

        setLoading(true);
        try {
            await signIn("password", {
                email: pendingSignup.email,
                password: pendingSignup.password,
                flow: "signUp",
                name: normalizeSpaces(name),
                phone: onlyDigits(phone),
            });
        } catch (error) {
            setFormError(
                friendlyError(
                    error,
                    "Não foi possível criar a conta. Confira os dados e tente de novo.",
                ),
            );
        } finally {
            setLoading(false);
        }
    };

    if (!pendingSignup) {
        return <LoadingScreen message="Voltando para a entrada..." />;
    }

    return (
        <>
            <ScreenHeader
                title="Complete seu cadastro"
                subtitle="Só faltam seus dados"
                helpKey="signup"
                showBack
                onBack={goBack}
            />
            <Screen>
                <View style={styles.brand}>
                    <Logo size={72} />
                    <Text style={styles.brandName}>Estoque Fácil</Text>
                </View>

                <StepIndicator current={1} total={2} label="Seus dados" />

                <View style={styles.accountBox}>
                    <Text style={styles.accountLabel}>Conta que será criada</Text>
                    <Text style={styles.accountEmail}>{pendingSignup.email}</Text>
                    <Text style={styles.accountHint}>
                        A senha já foi definida no passo anterior.
                    </Text>
                </View>

                <Text style={styles.intro}>
                    Agora só precisamos do seu nome e telefone. Depois você cadastra os dados
                    do estabelecimento.
                </Text>

                <TextField
                    label="Nome completo"
                    info={fieldHelp.name}
                    required
                    value={name}
                    onChangeText={(text) => {
                        setName(text);
                        clearError("name");
                    }}
                    error={errors.name}
                    placeholder="Ex.: Maria Souza"
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoComplete="name"
                    textContentType="name"
                    maxLength={80}
                    editable={!loading}
                />

                <TextField
                    label="Telefone"
                    info={fieldHelp.phone}
                    required
                    value={phone}
                    onChangeText={(text) => {
                        setPhone(formatPhone(text));
                        clearError("phone");
                    }}
                    error={errors.phone}
                    placeholder="(11) 91234-5678"
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    maxLength={15}
                    editable={!loading}
                    returnKeyType="done"
                    onSubmitEditing={() => {
                        void handleSubmit();
                    }}
                />

                <FormErrorSummary
                    error={formError}
                    messages={[errors.name, errors.phone]}
                    title="Confira antes de continuar:"
                    errorTitle="Não foi possível criar a conta"
                />

                <BigButton
                    label="Criar conta e continuar"
                    icon="→"
                    onPress={handleSubmit}
                    loading={loading}
                />

                <Text style={styles.privacy}>
                    Ao continuar, você concorda que os dados do seu negócio e dos seus clientes
                    sejam guardados apenas na sua conta. Nada é compartilhado com outras lojas.
                </Text>

                <BigButton
                    label="Voltar e trocar e-mail ou senha"
                    onPress={goBack}
                    variant="secondary"
                />
            </Screen>
        </>
    );
}

const styles = StyleSheet.create({
    brand: {
        alignItems: "center",
        gap: theme.spacing.xs,
    },
    brandName: {
        fontSize: theme.font.title,
        lineHeight: theme.lineHeight.title,
        fontWeight: "700",
        color: theme.colors.primaryInk,
    },
    accountBox: {
        backgroundColor: theme.colors.card,
        borderWidth: 2,
        borderColor: theme.colors.border,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.xs,
    },
    accountLabel: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
        fontWeight: "700",
        textTransform: "uppercase",
    },
    accountEmail: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.text,
        fontWeight: "700",
    },
    accountHint: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    intro: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.text,
    },
    privacy: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
        textAlign: "center",
    },
});
