import { Stack } from "expo-router";
import { AuthFlowProvider } from "@/lib/authFlow";
import { theme } from "@/theme";

export default function AuthLayout() {
    return (
        <AuthFlowProvider>
            <Stack
                screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: theme.colors.background },
                }}
            />
        </AuthFlowProvider>
    );
}
