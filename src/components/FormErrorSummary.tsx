import { StyleSheet, Text, View } from "react-native";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

type FormErrorSummaryProps = {
    /** Erro geral retornado pelo servidor. */
    error?: string | null;
    /** Erros de validação dos campos, na ordem em que devem aparecer. */
    messages?: (string | null | undefined)[];
    /** Título exibido quando há erros de validação. */
    title?: string;
    /** Título exibido quando há um erro geral. */
    errorTitle?: string;
};

export function FormErrorSummary({
    error,
    messages = [],
    title = "Confira antes de continuar:",
    errorTitle = "Não foi possível continuar",
}: FormErrorSummaryProps) {
    const { colors } = useAppTheme();
    const items = messages.filter(
        (message): message is string =>
            typeof message === "string" && message.trim().length > 0,
    );

    if (!error && items.length === 0) return null;

    return (
        <View
            style={[
                styles.container,
                { backgroundColor: colors.dangerSurface, borderColor: colors.danger },
            ]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
        >
            <View style={styles.header}>
                <Text style={[styles.icon, { color: colors.danger }]}>⚠</Text>
                <Text style={[styles.title, { color: colors.danger }]}>
                    {error ? errorTitle : title}
                </Text>
            </View>

            {error ? (
                <Text style={[styles.message, { color: colors.danger }]}>{error}</Text>
            ) : (
                items.map((message, index) => (
                    <View key={`${index}-${message}`} style={styles.item}>
                        <Text style={[styles.bullet, { color: colors.danger }]}>•</Text>
                        <Text style={[styles.message, styles.itemMessage, { color: colors.danger }]}>
                            {message}
                        </Text>
                    </View>
                ))
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        gap: theme.spacing.sm,
        borderWidth: 2,
        borderRadius: theme.radius.md,
        padding: theme.spacing.lg,
    },
    header: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: theme.spacing.sm,
    },
    icon: {
        fontSize: theme.font.subtitle,
        lineHeight: theme.lineHeight.body,
    },
    title: {
        flex: 1,
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
    },
    item: {
        flexDirection: "row",
        alignItems: "flex-start",
        gap: theme.spacing.sm,
        paddingLeft: theme.spacing.sm,
    },
    bullet: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "700",
    },
    message: {
        fontSize: theme.font.body,
        lineHeight: theme.lineHeight.body,
        fontWeight: "600",
    },
    itemMessage: {
        flex: 1,
    },
});
