import { createContext, useContext, useEffect, useState } from "react";
import { api } from "../api";

const AuthContext = createContext(null);

// Login and register only return a few fields. Load the full profile
// (skills, bio, UPI ID...) so the profile page never starts out empty.
async function loadFullUser(fallback) {
  try {
    const me = await api.get("/auth/me");
    return me.user;
  } catch {
    return fallback;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/auth/me")
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password, role) {
    const data = await api.post("/auth/login", { email, password, role });
    const full = await loadFullUser(data.user);
    setUser(full);
    return full;
  }

  async function register(form) {
    const data = await api.post("/auth/register", form);
    const full = await loadFullUser(data.user);
    setUser(full);
    return full;
  }

  async function logout() {
    await api.post("/auth/logout");
    setUser(null);
  }

  function updateUser(newUser) {
    setUser(newUser);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}