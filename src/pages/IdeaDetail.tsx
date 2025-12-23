import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { TagInput } from '@/components/TagInput';
import { VibeRating } from '@/components/VibeRating';
import { PhotoUpload } from '@/components/PhotoUpload';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useBoardStore } from '@/stores/boardStore';
import { updateSquare, completeSquare } from '@/lib/supabase-helpers';
import { toast } from 'sonner';
import { useDebouncedCallback } from '@/hooks/useDebounce';

export default function IdeaDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { board, squares, updateSquare: updateLocalSquare, getSquarePhotos } = useBoardStore();
  
  const square = squares.find((s) => s.id === id);
  const photos = square ? getSquarePhotos(square.id) : [];
  
  const [title, setTitle] = useState(square?.title || '');
  const [teaser, setTeaser] = useState(square?.teaser || '');
  const [description, setDescription] = useState(square?.description || '');
  const [tags, setTags] = useState<string[]>(square?.tags || []);
  const [dateNotes, setDateNotes] = useState(square?.date_notes || '');
  const [vibeRating, setVibeRating] = useState<number | null>(square?.vibe_rating || null);
  const [showCompleteDialog, setShowCompleteDialog] = useState(false);
  const [saving, setSaving] = useState(false);

  const isCompleted = square?.status === 'completed';

  // Autosave with debounce
  const debouncedSave = useDebouncedCallback(
    async (updates: Record<string, unknown>) => {
      if (!id) return;
      setSaving(true);
      try {
        await updateSquare(id, updates);
        updateLocalSquare(id, updates);
      } catch (error) {
        toast.error('Failed to save');
      } finally {
        setSaving(false);
      }
    },
    500
  );

  const handleTitleChange = (value: string) => {
    setTitle(value);
    debouncedSave({ title: value });
  };

  const handleTeaserChange = (value: string) => {
    setTeaser(value);
    debouncedSave({ teaser: value });
  };

  const handleDescriptionChange = (value: string) => {
    setDescription(value);
    debouncedSave({ description: value });
  };

  const handleTagsChange = (value: string[]) => {
    setTags(value);
    debouncedSave({ tags: value });
  };

  const handleNotesChange = (value: string) => {
    setDateNotes(value);
    debouncedSave({ date_notes: value });
  };

  const handleVibeChange = (value: number) => {
    setVibeRating(value);
    debouncedSave({ vibe_rating: value });
  };

  const handleComplete = async () => {
    if (!id) return;
    try {
      await completeSquare(id);
      updateLocalSquare(id, { status: 'completed', completed_at: new Date().toISOString().split('T')[0] });
      toast.success('Date marked as completed!');
    } catch (error) {
      toast.error('Failed to complete');
    }
  };

  if (!square || !board) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col safe-top safe-bottom">
      {/* Header */}
      <header className="flex items-center gap-3 p-4 border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex-1">
          <h1 className="font-display text-lg font-semibold">Date Idea</h1>
        </div>
        {saving && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
      </header>

      {/* Content */}
      <main className="flex-1 p-4 space-y-6 overflow-auto pb-24">
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">Title</label>
            <Input value={title} onChange={(e) => handleTitleChange(e.target.value)} placeholder="What's the date?" />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">Teaser</label>
            <Input value={teaser} onChange={(e) => handleTeaserChange(e.target.value)} placeholder="Short preview..." />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">Description / Itinerary</label>
            <Textarea value={description} onChange={(e) => handleDescriptionChange(e.target.value)} placeholder="Details about this date..." rows={4} />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">Tags</label>
            <TagInput tags={tags} onChange={handleTagsChange} placeholder="romantic, outdoor, dinner..." />
          </div>
        </div>

        {/* Completed section */}
        {isCompleted && (
          <div className="pt-4 border-t border-border space-y-6 animate-fade-in">
            <div className="flex items-center gap-2 text-primary">
              <Check className="w-5 h-5" />
              <span className="font-medium">Completed on {square.completed_at}</span>
            </div>

            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Notes from the Date</label>
              <Textarea value={dateNotes} onChange={(e) => handleNotesChange(e.target.value)} placeholder="How did it go? What memories did you make?" rows={4} />
            </div>

            <div>
              <label className="text-sm font-medium text-foreground mb-3 block">Vibe Rating</label>
              <VibeRating value={vibeRating} onChange={handleVibeChange} size="lg" />
            </div>

            <div>
              <label className="text-sm font-medium text-foreground mb-3 block">Photos</label>
              <PhotoUpload squareId={square.id} boardId={board.id} photos={photos} />
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      {!isCompleted && title.trim() && (
        <footer className="fixed bottom-0 left-0 right-0 p-4 border-t border-border bg-card/95 backdrop-blur-sm safe-bottom">
          <Button className="w-full" onClick={() => setShowCompleteDialog(true)}>
            <Check className="w-4 h-4 mr-2" />
            Mark as Completed
          </Button>
        </footer>
      )}

      <ConfirmDialog
        open={showCompleteDialog}
        onOpenChange={setShowCompleteDialog}
        title="Complete this date?"
        description="Once marked as completed, you can add notes, a vibe rating, and photos."
        confirmText="Complete"
        onConfirm={handleComplete}
      />
    </div>
  );
}
