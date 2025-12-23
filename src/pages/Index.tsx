import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Settings, Download, Heart, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BingoGrid } from '@/components/BingoGrid';
import { useAuthStore } from '@/stores/authStore';
import { useBoardStore } from '@/stores/boardStore';
import { signInAnonymously, createBoard, joinBoard, getUserBoard, getBoardSquares, getBoardPhotos } from '@/lib/supabase-helpers';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export default function Index() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { board, isLoading: boardLoading } = useBoardStore();
  const [coupleCode, setCoupleCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    setCreating(true);
    try {
      if (!user) await signInAnonymously();
      const newBoardId = await createBoard();
      window.location.reload();
    } catch (error) {
      toast.error('Failed to create board');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    if (!coupleCode.trim()) return;
    setJoining(true);
    try {
      if (!user) await signInAnonymously();
      const joinedBoardId = await joinBoard(coupleCode);
      window.location.reload();
    } catch (error) {
      toast.error('Invalid couple code');
    } finally {
      setJoining(false);
    }
  };

  // No board yet - show welcome
  if (!board) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 bg-background">
        <div className="text-center mb-8">
          <Heart className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="font-display text-4xl font-bold text-foreground mb-2">2026 Date Bingo</h1>
          <p className="text-muted-foreground">Create memories together, one date at a time</p>
        </div>

        <div className="w-full max-w-sm space-y-4">
          <Button onClick={handleCreate} disabled={creating} className="w-full h-12 text-lg" size="lg">
            {creating ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : null}
            Start New Board
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">or join existing</span>
            </div>
          </div>

          <div className="flex gap-2">
            <Input
              value={coupleCode}
              onChange={(e) => setCoupleCode(e.target.value)}
              placeholder="Enter couple code"
              className="flex-1"
            />
            <Button onClick={handleJoin} disabled={joining || !coupleCode.trim()} variant="secondary">
              {joining ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Join'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Show board
  return (
    <div className="min-h-screen flex flex-col safe-top safe-bottom bg-background">
      {/* Header */}
      <header className="flex items-center justify-between p-4 border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <h1 className="font-display text-xl font-semibold text-foreground">{board.board_title}</h1>
        <Button variant="ghost" size="icon" onClick={() => navigate('/settings')}>
          <Settings className="w-5 h-5" />
        </Button>
      </header>

      {/* Main content */}
      <main className="flex-1 p-4 overflow-auto">
        <div className="mb-4 text-center">
          <p className="text-sm text-muted-foreground">
            {board.person_a} & {board.person_b} • {board.year}
          </p>
        </div>
        <BingoGrid />
      </main>

      {/* Footer */}
      <footer className="p-4 border-t border-border bg-card/50 backdrop-blur-sm">
        <Button variant="secondary" className="w-full" onClick={() => navigate('/memory-book')}>
          <Download className="w-4 h-4 mr-2" />
          Download Memory Book
        </Button>
      </footer>
    </div>
  );
}
