import {
    createContext,
    useContext,
    useMemo,
    useState,
    type ReactNode,
} from "react";

export type PendingSignup = {
    email: string;
    password: string;
};

type AuthFlowContextValue = {
    pendingSignup: PendingSignup | null;
    setPendingSignup: (pending: PendingSignup | null) => void;
};

const AuthFlowContext = createContext<AuthFlowContextValue | null>(null);

/**
 * Guarda em memória as credenciais que acabaram de ser digitadas na tela
 * única de entrada. A senha não é colocada na URL nem no armazenamento.
 */
export function AuthFlowProvider({ children }: { children: ReactNode }) {
    const [pendingSignup, setPendingSignup] = useState<PendingSignup | null>(null);
    const value = useMemo(
        () => ({ pendingSignup, setPendingSignup }),
        [pendingSignup],
    );

    return <AuthFlowContext.Provider value={value}>{children}</AuthFlowContext.Provider>;
}

export function useAuthFlow(): AuthFlowContextValue {
    const context = useContext(AuthFlowContext);
    if (!context) {
        throw new Error("useAuthFlow precisa estar dentro de AuthFlowProvider.");
    }
    return context;
}
