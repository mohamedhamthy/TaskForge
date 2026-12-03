import { create } from "zustand";

import { api } from "../services/api";

const TOKEN_KEY = "taskforge_token";

export const useAuthStore = create((set) => ({
  user: null,
  initializing: !!localStorage.getItem(TOKEN_KEY),
  loading: false,
  error: null,
  successMessage: null,
  clearError: () => set({ error: null }),
  clearSuccessMessage: () => set({ successMessage: null }),

  initialize: async () => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      set({ initializing: false });
      return;
    }

    try {
      const { data } = await api.me();
      set({ user: data.user, initializing: false, error: null });
    } catch (error) {
      if (error.status === 401) {
        localStorage.removeItem(TOKEN_KEY);
        set({
          user: null,
          initializing: false,
          error: "Your session has expired. Please sign in again.",
        });
        return;
      }
      set({ user: null, initializing: false, error: error.message });
    }
  },

  login: async (credentials) => {
    set({ loading: true, error: null, successMessage: null });

    try {
      const { data } = await api.login(credentials);
      localStorage.setItem(TOKEN_KEY, data.token);
      set({
        user: data.user,
        loading: false,
        error: null,
        successMessage: data.message || "Login Successful!",
      });
    } catch (error) {
      set({ loading: false, error: error.message });
      throw error;
    }
  },

  createAccount: async (userData) => {
    set({ loading: true, error: null });

    try {
      const { data } = await api.register(userData);
      set({ loading: false, error: null });
      return data;
    } catch (error) {
      set({ loading: false, error: error.message });
      throw error;
    }
  },

  register: async (userData) => {
    set({ loading: true, error: null });

    try {
      const { data } = await api.register(userData);
      localStorage.setItem(TOKEN_KEY, data.token);
      set({ user: data.user, loading: false, error: null });
    } catch (error) {
      set({ loading: false, error: error.message });
      throw error;
    }
  },

  changePassword: async (passwordData) => {
    const { data } = await api.changePassword(passwordData);
    localStorage.setItem(TOKEN_KEY, data.token);
    set({ user: data.user, error: null });
  },

  completeGuide: async () => {
    const { data } = await api.completeGuide();
    set({ user: data.user, error: null });
  },

  logout: async () => {
    try {
      await api.logout();
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      set({ user: null, error: null, successMessage: null });
    }
  },
}));
