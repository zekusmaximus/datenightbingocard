import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { User, Session } from '@supabase/supabase-js';

interface AuthState {
  user: User | null;
  session: Session | null;
  boardId: string | null;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  setSession: (session: Session | null) => void;
  setBoardId: (boardId: string | null) => void;
  setIsLoading: (isLoading: boolean) => void;
  reset: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      session: null,
      boardId: null,
      isLoading: true,
      setUser: (user) => set({ user }),
      setSession: (session) => set({ session }),
      setBoardId: (boardId) => set({ boardId }),
      setIsLoading: (isLoading) => set({ isLoading }),
      reset: () => set({ user: null, session: null, boardId: null, isLoading: false }),
    }),
    {
      name: 'date-bingo-auth',
      partialize: (state) => ({ boardId: state.boardId }),
    }
  )
);
