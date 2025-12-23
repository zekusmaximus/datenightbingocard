import { useEffect } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useBoardStore } from '@/stores/boardStore';
import { getUserBoard, getBoardSquares, getBoardPhotos } from '@/lib/supabase-helpers';
import { supabase } from '@/integrations/supabase/client';
import { Loader2 } from 'lucide-react';

export function AppInitializer({ children }: { children: React.ReactNode }) {
  const { user, setUser, setSession, setBoardId, isLoading: authLoading, setIsLoading: setAuthLoading } = useAuthStore();
  const { setBoard, setSquares, setPhotos, setIsLoading: setBoardLoading } = useBoardStore();

  // Initialize auth
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });

    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        setSession(session);
        setUser(session?.user ?? null);
      })
      .catch((err) => {
        console.error('Auth session error:', err);
      })
      .finally(() => {
        setAuthLoading(false);
      });

    return () => subscription.unsubscribe();
  }, [setSession, setUser, setAuthLoading]);

  // Load board data
  useEffect(() => {
    if (!user) {
      setBoardLoading(false);
      return;
    }

    async function loadBoard() {
      setBoardLoading(true);
      try {
        const boardData = await getUserBoard();
        if (boardData) {
          setBoard(boardData);
          setBoardId(boardData.id);
          const [squares, photos] = await Promise.all([
            getBoardSquares(boardData.id),
            getBoardPhotos(boardData.id),
          ]);
          setSquares(squares);
          setPhotos(photos);
        }
      } catch (error) {
        console.error('Load error:', error);
      } finally {
        setBoardLoading(false);
      }
    }

    loadBoard();
  }, [user, setBoard, setSquares, setPhotos, setBoardLoading, setBoardId]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return <>{children}</>;
}
