import { useAuthActions } from "@convex-dev/auth/react";
import { useAction, useConvex, useQuery } from "convex/react";
import { makeRedirectUri } from "expo-auth-session";
import { router, useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { FormErrorSummary } from "@/components/FormErrorSummary";
import { Logo } from "@/components/Logo";
import { Screen } from "@/components/Screen";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TextField } from "@/components/TextField";
import { api } from "@/lib/api";
import { useAuthFlow } from "@/lib/authFlow";
import { friendlyError } from "@/lib/errors";
import { fieldHelp } from "@/lib/help";
import { isValidEmail, isValidPassword } from "@/lib/validation";
import { theme } from "@/theme";

WebBrowser.maybeCompleteAuthSession();

type FieldErrors = {
    email?: string;
    password?: string;
};

export default function LoginScreen() {
    const { signIn } = useAuthActions();
    const checkPassword = useAction(api.password.checkPassword);
    const convex = useConvex();
    const providers = useQuery(api.authConfig.providers);
    const googleEnabled = providers?.google === true;
    const { setPendingSignup } = useAuthFlow();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errors, setErrors] = useState<FieldErrors>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [backendUnresponsive, setBackendUnresponsive] = useState(false);
    const busy = loading || googleLoading;

    // Se a query de provedores não responder em 8s, considera que o servidor
    // não está disponível (ex.: `npx convex dev` não rodando) e não deixa o
    // botão do Google preso em "verificando disponibilidade" para sempre.
    useEffect(() => {
        if (providers !== undefined) return;
        const id = setTimeout(() => setBackendUnresponsive(true), 8000);
        return () => clearTimeout(id);
    }, [providers]);

    // Ao voltar para a entrada, descarta credenciais pendentes de um cadastro
    // que não foi concluído.
    useFocusEffect(
        useCallback(() => {
            setPendingSignup(null);
        }, [setPendingSignup]),
    );

    const handleSubmit = async () => {
        if (busy) return;

        const normalizedEmail = email.trim().toLowerCase();
        const nextErrors: FieldErrors = {};
        if (!isValidEmail(normalizedEmail)) {
            nextErrors.email = "Digite um e-mail válido. Exemplo: nome@email.com.";
        }
        if (!password) {
            nextErrors.password = "Digite sua senha.";
        }

        setErrors(nextErrors);
        setFormError(null);
        if (Object.keys(nextErrors).length > 0) return;

        setLoading(true);
        let accountHasGoogle = false;
        try {
            const status = await convex.query(api.users.accountStatus, {
                email: normalizedEmail,
            });
            accountHasGoogle = status.hasGoogle;

            if (!status.exists) {
                if (!isValidPassword(password)) {
                    setErrors({
                        password: "A senha precisa ter pelo menos 8 caracteres.",
                    });
                    return;
                }

                // A conta ainda não existe: guarda as credenciais em memória e
                // segue para a etapa que pede nome e telefone.
                setPendingSignup({ email: normalizedEmail, password });
                router.push("/signup");
                return;
            }

            if (!status.hasPassword) {
                setFormError(
                    status.hasGoogle
                        ? "Esta conta foi criada com Google. Toque em Continuar com Google para entrar."
                        : "Não foi possível entrar com esta conta. Tente de novo.",
                );
                return;
            }

            // Confere a senha antes do `auth:signIn`. Assim uma senha errada
            // vira uma mensagem clara na tela, sem o erro interno "Server
            // Error" que o Convex Auth registra no console.
            const passwordStatus = await checkPassword({
                email: normalizedEmail,
                password,
            });
            if (passwordStatus === "invalid") {
                setFormError("E-mail ou senha incorretos. Confira e tente de novo.");
                return;
            }
            if (passwordStatus === "not-found") {
                setFormError("Conta não encontrada. Confira o e-mail e tente de novo.");
                return;
            }
            if (passwordStatus === "rate-limited") {
                setFormError(
                    "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.",
                );
                return;
            }

            await signIn("password", {
                email: normalizedEmail,
                password,
                flow: "signIn",
            });
        } catch (error) {
            const message = friendlyError(
                error,
                "Não foi possível entrar. Confira o e-mail e a senha.",
            );
            setFormError(
                accountHasGoogle
                    ? `${message} Se você usa Google, toque em Continuar com Google.`
                    : message,
            );
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSignIn = async () => {
        if (!googleEnabled || busy) return;

        setFormError(null);
        setGoogleLoading(true);
        try {
            // Usa uma rota que existe também no web. O callback do Convex Auth
            // devolve o `code` para essa URL; o ConvexAuthProvider consome o
            // código e o gate de autenticação leva o usuário para o app.
            const redirectTo = makeRedirectUri({ path: "login" });
            const { redirect } = await signIn("google", { redirectTo });

            // No navegador o próprio Convex Auth já redireciona a página.
            if (Platform.OS === "web") return;

            if (!redirect) {
                setFormError("Não foi possível abrir o login do Google. Tente de novo.");
                return;
            }

            const result = await WebBrowser.openAuthSessionAsync(
                redirect.toString(),
                redirectTo,
            );

            if (result.type !== "success") {
                if (result.type === "cancel" || result.type === "dismiss") {
                    setFormError("Login com Google cancelado.");
                }
                return;
            }

            const code = new URL(result.url).searchParams.get("code");
            if (!code) {
                setFormError(
                    "Não foi possível concluir o login com Google. Se você já tem conta com e-mail e senha, entre com sua senha.",
                );
                return;
            }

            await signIn("google", { code });
        } catch (error) {
            setFormError(
                friendlyError(
                    error,
                    "Não foi possível entrar com Google. Tente de novo.",
                ),
            );
        } finally {
            setGoogleLoading(false);
        }
    };

    const googleDescription =
        backendUnresponsive
            ? "Não foi possível verificar os métodos de login. Confira se o backend está rodando e tente novamente."
            : providers === undefined
              ? "Verificando disponibilidade..."
              : !googleEnabled
                ? "Login com Google indisponível no momento."
                : undefined;

    return (
        <>
            <ScreenHeader
                title="Estoque Fácil"
                subtitle="Entre ou crie sua conta"
                helpKey="login"
            />
            <Screen>
                <View style={styles.hero}>
                    <Logo size={96} />
                    <Text style={styles.heroTitle}>Bem-vindo!</Text>
                    <Text style={styles.heroText}>
                        Digite seu e-mail e senha. Se ainda não tiver conta, o app continua o
                        cadastro com você.
                    </Text>
                </View>

                <TextField
                    label="E-mail"
                    info={fieldHelp.email}
                    required
                    value={email}
                    onChangeText={(text) => {
                        setEmail(text);
                        setErrors((current) => ({ ...current, email: undefined }));
                        setFormError(null);
                    }}
                    error={errors.email}
                    placeholder="nome@email.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    textContentType="emailAddress"
                    maxLength={120}
                    editable={!busy}
                />

                <TextField
                    label="Senha"
                    info={fieldHelp.password}
                    required
                    value={password}
                    onChangeText={(text) => {
                        setPassword(text);
                        setErrors((current) => ({ ...current, password: undefined }));
                        setFormError(null);
                    }}
                    error={errors.password}
                    placeholder="Digite sua senha"
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    returnKeyType="done"
                    editable={!busy}
                    onSubmitEditing={() => {
                        void handleSubmit();
                    }}
                />

                <FormErrorSummary
                    error={formError}
                    messages={[errors.email, errors.password]}
                    title="Confira antes de continuar:"
                    errorTitle="Não foi possível continuar"
                />

                <BigButton
                    label="Continuar"
                    icon="→"
                    onPress={handleSubmit}
                    loading={loading}
                    disabled={googleLoading}
                />

                <View style={styles.dividerRow}>
                    <View style={styles.dividerLine} />
                    <Text style={styles.dividerText}>ou</Text>
                    <View style={styles.dividerLine} />
                </View>

                <BigButton
                    label="Continuar com Google"
                    icon="G"
                    onPress={handleGoogleSignIn}
                    variant="secondary"
                    loading={googleLoading}
                    disabled={!googleEnabled || loading}
                    description={googleDescription}
                    accessibilityHint="Abre a tela de login da sua conta Google"
                />

                <Text style={styles.flowHint}>
                    Primeira vez? Informe e-mail e senha e o app pede os dados restantes em
                    seguida.
                </Text>

                <Text style={styles.privacy}>
                    Seus dados ficam só na sua conta e não são compartilhados com outras lojas.
                </Text>
            </Screen>
        </>
    );
}

const styles = StyleSheet.create({
    hero: {
        alignItems: "center",
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.md,
    },
    heroTitle: {
        fontSize: theme.font.subtitle,
        lineHeight: 27,
        fontWeight: "700",
        color: theme.colors.text,
        textAlign: "center",
    },
    heroText: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        color: theme.colors.textMuted,
        textAlign: "center",
        maxWidth: 340,
    },
    dividerRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.md,
    },
    dividerLine: {
        flex: 1,
        height: 1,
        backgroundColor: theme.colors.borderLight,
    },
    dividerText: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
        fontWeight: "600",
    },
    flowHint: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
        textAlign: "center",
    },
    privacy: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
        textAlign: "center",
    },
});
