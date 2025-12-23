import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBoardStore } from '@/stores/boardStore';
import { toast } from 'sonner';

export default function MemoryBook() {
  const navigate = useNavigate();
  const { board, squares, photos } = useBoardStore();

  const completedSquares = squares
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (a.completed_at || '').localeCompare(b.completed_at || ''));

  const handleDownload = async () => {
    toast.info('PDF generation coming soon!', {
      description: 'This feature uses @react-pdf/renderer for keepsake-quality exports.',
    });
  };

  if (!board) return null;

  return (
    <div className="min-h-screen flex flex-col safe-top safe-bottom">
      <header className="flex items-center gap-3 p-4 border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <Button variant="ghost" size="icon" onClick={() => navigate('/')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <h1 className="font-display text-lg font-semibold">Memory Book Preview</h1>
      </header>

      <main className="flex-1 p-4 overflow-auto">
        {completedSquares.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-muted-foreground">Complete some dates to see them in your memory book!</p>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="text-center py-8 border-b border-border">
              <h2 className="font-display text-3xl font-bold">{board.board_title}</h2>
              <p className="text-muted-foreground mt-2">{board.person_a} & {board.person_b} • {board.year}</p>
              <p className="text-sm text-muted-foreground mt-1">{completedSquares.length} completed dates</p>
            </div>

            {completedSquares.map((square) => {
              const squarePhotos = photos.filter((p) => p.square_id === square.id);
              return (
                <div key={square.id} className="border border-border rounded-lg p-4 space-y-3">
                  <div>
                    <h3 className="font-display text-xl font-semibold">{square.title}</h3>
                    <p className="text-sm text-muted-foreground">{square.completed_at}</p>
                  </div>
                  {square.teaser && <p className="text-muted-foreground italic">{square.teaser}</p>}
                  {square.description && <p className="text-sm">{square.description}</p>}
                  {square.date_notes && (
                    <div className="bg-muted/50 rounded p-3">
                      <p className="text-sm">{square.date_notes}</p>
                    </div>
                  )}
                  {square.vibe_rating && (
                    <p className="text-sm">Vibe: {'❤️'.repeat(square.vibe_rating)}</p>
                  )}
                  {squarePhotos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {squarePhotos.map((photo) => (
                        <img key={photo.id} src={photo.url} alt="" className="rounded aspect-square object-cover" />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      <footer className="p-4 border-t border-border bg-card/50">
        <Button className="w-full" onClick={handleDownload} disabled={completedSquares.length === 0}>
          <Download className="w-4 h-4 mr-2" />
          Download PDF
        </Button>
      </footer>
    </div>
  );
}
