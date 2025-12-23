import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, RefreshCw, Download, Upload, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useBoardStore, MAX_STORAGE_BYTES } from '@/stores/boardStore';
import { updateBoard, regenerateCoupleCode, resetBoard, exportBoardData, getBoardSquares, getBoardPhotos } from '@/lib/supabase-helpers';
import { toast } from 'sonner';

export default function Settings() {
  const navigate = useNavigate();
  const { board, setBoard, setSquares, setPhotos, getTotalStorageBytes } = useBoardStore();
  
  const [personA, setPersonA] = useState(board?.person_a || '');
  const [personB, setPersonB] = useState(board?.person_b || '');
  const [boardTitle, setBoardTitle] = useState(board?.board_title || '');
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [showRegenDialog, setShowRegenDialog] = useState(false);
  const [showResetDialog, setShowResetDialog] = useState(false);

  const totalBytes = getTotalStorageBytes();
  const storagePercent = (totalBytes / MAX_STORAGE_BYTES) * 100;
  const storageMB = (totalBytes / (1024 * 1024)).toFixed(1);

  const handleSave = async () => {
    if (!board) return;
    setSaving(true);
    try {
      await updateBoard(board.id, { person_a: personA, person_b: personB, board_title: boardTitle });
      setBoard({ ...board, person_a: personA, person_b: personB, board_title: boardTitle });
      toast.success('Settings saved');
    } catch (error) {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyCode = () => {
    if (board?.couple_code) {
      navigator.clipboard.writeText(board.couple_code);
      toast.success('Couple code copied!');
    }
  };

  const handleRegenerate = async () => {
    if (!board) return;
    setRegenerating(true);
    try {
      const newCode = await regenerateCoupleCode(board.id);
      setBoard({ ...board, couple_code: newCode });
      toast.success('Couple code regenerated');
    } catch (error) {
      toast.error('Failed to regenerate');
    } finally {
      setRegenerating(false);
    }
  };

  const handleExport = async () => {
    if (!board) return;
    try {
      const data = await exportBoardData(board.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `date-bingo-backup-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Data exported');
    } catch (error) {
      toast.error('Failed to export');
    }
  };

  const handleReset = async () => {
    if (!board) return;
    try {
      await resetBoard(board.id);
      const [squares, photos] = await Promise.all([getBoardSquares(board.id), getBoardPhotos(board.id)]);
      setSquares(squares);
      setPhotos(photos);
      toast.success('Board reset');
    } catch (error) {
      toast.error('Failed to reset');
    }
  };

  if (!board) return null;

  return (
    <div className="min-h-screen flex flex-col safe-top safe-bottom">
      <header className="flex items-center gap-3 p-4 border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="font-display text-lg font-semibold">Settings</h1>
      </header>

      <main className="flex-1 p-4 space-y-8 overflow-auto">
        {/* Board Settings */}
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Board Settings</h2>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium mb-1.5 block">Board Title</label>
              <Input value={boardTitle} onChange={(e) => setBoardTitle(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium mb-1.5 block">Person A</label>
                <Input value={personA} onChange={(e) => setPersonA(e.target.value)} />
              </div>
              <div>
                <label className="text-sm font-medium mb-1.5 block">Person B</label>
                <Input value={personB} onChange={(e) => setPersonB(e.target.value)} />
              </div>
            </div>
            <p className="text-sm text-muted-foreground">Year: {board.year}</p>
            <Button onClick={handleSave} disabled={saving} className="w-full">
              {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Save Changes
            </Button>
          </div>
        </section>

        {/* Sharing */}
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Sharing</h2>
          <div className="space-y-3">
            <div>
              <label className="text-sm font-medium mb-1.5 block">Couple Code</label>
              <div className="flex gap-2">
                <Input value={board.couple_code} readOnly className="font-mono" />
                <Button variant="secondary" size="icon" onClick={handleCopyCode}>
                  <Copy className="w-4 h-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-1">Share this code with your partner to join the board</p>
            </div>
            <Button variant="outline" onClick={() => setShowRegenDialog(true)} disabled={regenerating} className="w-full">
              <RefreshCw className="w-4 h-4 mr-2" />
              Regenerate Code
            </Button>
          </div>
        </section>

        {/* Storage */}
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Storage</h2>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span>Photo Storage</span>
              <span>{storageMB} MB / 250 MB</span>
            </div>
            <Progress value={storagePercent} />
          </div>
        </section>

        {/* Data */}
        <section className="space-y-4">
          <h2 className="font-display text-lg font-semibold">Data</h2>
          <div className="space-y-3">
            <Button variant="outline" onClick={handleExport} className="w-full">
              <Download className="w-4 h-4 mr-2" />
              Export JSON Backup
            </Button>
            <Button variant="destructive" onClick={() => setShowResetDialog(true)} className="w-full">
              <Trash2 className="w-4 h-4 mr-2" />
              Reset Board
            </Button>
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={showRegenDialog}
        onOpenChange={setShowRegenDialog}
        title="Regenerate Couple Code?"
        description="The current code will stop working. Your partner will need the new code to rejoin."
        confirmText="Regenerate"
        typeToConfirm="REGENERATE"
        onConfirm={handleRegenerate}
      />

      <ConfirmDialog
        open={showResetDialog}
        onOpenChange={setShowResetDialog}
        title="Reset Board?"
        description="This will delete all date ideas, notes, and photos. This cannot be undone."
        confirmText="Reset"
        typeToConfirm="RESET"
        variant="destructive"
        onConfirm={handleReset}
      />
    </div>
  );
}
