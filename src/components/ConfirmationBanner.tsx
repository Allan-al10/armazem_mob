import { StyleSheet, Text, View } from "react-native";
import { BigButton } from "@/components/BigButton";
import { theme } from "@/theme";
import { useAppTheme } from "@/themeContext";

type ConfirmationBannerProps = {
    visible: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    destructive?: boolean;
    loading?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
};

export function ConfirmationBanner({
    visible,
    title,
    message,
    confirmLabel = "Sim, confirmar",
    cancelLabel = "Não, voltar",
    destructive = false,
    loading = false,
    onConfirm,
    onCancel,
}: ConfirmationBannerProps) {
    const { colors } = useAppTheme();

    if (!visible) return null;

    const borderColor = destructive ? colors.danger : colors.primary;
    const confirmVariant: "primary" | "danger" = destructive ? "danger" : "primary";

    return (
        <View style={styles.container} accessibilityLiveRegion="polite">
            <View style={[styles.card, { borderColor }]}>
                <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
                <Text style={[styles.message, { color: colors.text }]}>{message}</Text>

                <View style={styles.actions}>
                    <BigButton
                        label={confirmLabel}
                        onPress={onConfirm}
                        variant={confirmVariant}
                        loading={loading}
                    />
                    <BigButton
                        label={cancelLabel}
                        onPress={onCancel}
                        variant="ghost"
                        disabled={loading}
                    />
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        gap: theme.spacing.sm,
    },
    card: {
        backgroundColor: theme.colors.surface,
        borderWidth: 2,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        gap: theme.spacing.md,
    },
    title: {
        fontSize: theme.font.body,
        lineHeight: 28,
        fontWeight: "800",
    },
    message: {
        fontSize: theme.font.small,
        lineHeight: theme.lineHeight.small,
        color: theme.colors.textMuted,
    },
    actions: {
        gap: theme.spacing.md,
        flexDirection: "row",
    },
});
