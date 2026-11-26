import { useConvexAuth } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { router, Stack } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { api } from "@/lib/api";
import {
    addNotificationResponseListener,
    getInitialNotificationTargetAsync,
} from "@/lib/push";
import type { NotificationTarget } from "@/lib/pushTypes";
import { usePushRegistration } from "@/lib/usePushRegistration";
import { useAppTheme } from "@/themeContext";

export default function AppLayout() {
    const { colors } = useAppTheme();
    const { isAuthenticated } = useConvexAuth();
    const registerActivity = useMutation(api.users.registerActivity);
    usePushRegistration();

    const lastTarget = useRef<string | null>(null);
    const lastActivityPing = useRef(0);

    // Heartbeat de atividade: mantém o contador de 365 dias fiel mesmo quando
    // a pessoa só abre o app para consultar algo.
    useEffect(() => {
        if (!isAuthenticated) return;

        const ping = () => {
            const now = Date.now();
            if (now - lastActivityPing.current < 5 * 60 * 1000) return;
            lastActivityPing.current = now;
            registerActivity({}).catch((error) => {
                console.warn("Não foi possível registrar a atividade.", error);
            });
        };

        ping();
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") ping();
        });

        return () => subscription.remove();
    }, [isAuthenticated, registerActivity]);

    const openTarget = useCallback((target: NotificationTarget | null) => {
        if (!target) return;

        const key =
            target.notificationId ??
            `${target.customerId ?? ""}|${target.url ?? ""}`;
        if (lastTarget.current === key) return;
        lastTarget.current = key;

        if (target.customerId) {
            router.push({
                pathname: "/fiado/[id]",
                params: { id: target.customerId },
            });
            return;
        }

        if (target.url === "/fiado") {
            router.navigate("/fiado");
        }
    }, []);

    useEffect(() => {
        let active = true;

        void getInitialNotificationTargetAsync().then((target) => {
            if (active) openTarget(target);
        });

        const unsubscribe = addNotificationResponseListener((target) => {
            if (active) openTarget(target);
        });

        return () => {
            active = false;
            unsubscribe();
        };
    }, [openTarget]);

    return (
        <Stack
            screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.bg },
            }}
        >
            <Stack.Screen name="(tabs)" />
        </Stack>
    );
}
