import { createContext, useContext, useEffect, useState } from "react";
import { api, clearToken, refreshSession } from "./api";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // restore the session after a page reload
  useEffect(() => {
    refreshSession().then(setUser).finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const data = await api("/auth/login", { email, password });
    setUser(data.user);
  }

  async function logout() {
    await api("/auth/logout", undefined, "POST");
    clearToken();
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}
