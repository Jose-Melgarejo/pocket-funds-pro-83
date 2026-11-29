import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  loading: true,
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();
  // Último usuario visto. `undefined` = todavía no se resolvió la sesión inicial.
  const lastUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const apply = (session: Session | null) => {
      const nextId = session?.user?.id ?? null;
      // Si cambia la cuenta (logout, login con otro usuario o sesión vencida),
      // se borra toda la caché para que nunca se vean datos de la sesión anterior.
      if (lastUserId.current !== undefined && lastUserId.current !== nextId) {
        queryClient.clear();
      }
      lastUserId.current = nextId;
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    };

    supabase.auth.getSession().then(({ data: { session } }) => apply(session));

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => apply(session));

    return () => subscription.unsubscribe();
  }, [queryClient]);

  const signOut = async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
