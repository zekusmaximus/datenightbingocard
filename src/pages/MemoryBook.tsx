import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useBoardStore } from '@/stores/boardStore';
import { toast } from 'sonner';
import { pdf } from '@react-pdf/renderer';
import { MemoryBookPDF } from '@/components/pdf/MemoryBookPDF';
import { supabase } from '@/integrations/supabase/client';

export default function MemoryBook() {
  const navigate = useNavigate();
  const { board, squares, photos } = useBoardStore();
  const [isGenerating, setIsGenerating] = useState(false);

  const completedSquares = squares
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (a.completed_at || '').localeCompare(b.completed_at || ''));

  const handleDownload = async () => {
    if (!board || completedSquares.length === 0) return;

    setIsGenerating(true);
    try {
      // Fetch actual photo URLs for the PDF
      const photoUrls: { square_id: string; url: string }[] = [];
      
      for (const photo of photos) {
        const completedSquare = completedSquares.find(s => s.id === photo.square_id);
        if (completedSquare) {
          const { data } = await supabase.storage
            .from('date_bingo_photos')
            .createSignedUrl(photo.storage_path, 3600); // 1 hour expiry
          
          if (data?.signedUrl) {
            photoUrls.push({
              square_id: photo.square_id,
              url: data.signedUrl,
            });
          }
        }
      }

      const blob = await pdf(
        <MemoryBookPDF
          board={board}
          completedSquares={completedSquares}
          photos={photoUrls}
        />
      ).toBlob();

      // Create download link
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${board.board_title.replace(/\s+/g, '-')}-Memory-Book.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast.success('Memory Book downloaded!', {
        description: 'Your keepsake PDF has been saved.',
      });
    } catch (error) {
      console.error('PDF generation error:', error);
      toast.error('Failed to generate PDF', {
        description: 'Please try again.',
      });
    } finally {
      setIsGenerating(false);
    }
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
              <h2 className="font-display text-3xl font-bold text-primary">{board.board_title}</h2>
              <p className="text-muted-foreground mt-2">{board.person_a} & {board.person_b} • {board.year}</p>
              <p className="text-sm text-muted-foreground mt-1">{completedSquares.length} completed dates</p>
            </div>

            {completedSquares.map((square) => {
              const squarePhotos = photos.filter((p) => p.square_id === square.id);
              return (
                <div key={square.id} className="border border-border rounded-lg p-4 space-y-3 bg-card">
                  <div>
                    <h3 className="font-display text-xl font-semibold text-primary">{square.title}</h3>
                    <p className="text-sm text-muted-foreground">
                      {square.completed_at && new Date(square.completed_at).toLocaleDateString('en-US', {
                        weekday: 'long',
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </p>
                  </div>
                  {square.teaser && <p className="text-muted-foreground italic">{square.teaser}</p>}
                  {square.description && <p className="text-sm">{square.description}</p>}
                  {square.date_notes && (
                    <div className="bg-muted/50 rounded-lg p-3">
                      <p className="text-xs font-medium text-primary mb-1">Notes from the Date</p>
                      <p className="text-sm">{square.date_notes}</p>
                    </div>
                  )}
                  {square.vibe_rating && (
                    <p className="text-sm">
                      <span className="text-muted-foreground">Vibe: </span>
                      <span className="text-accent">{'❤️'.repeat(square.vibe_rating)}</span>
                    </p>
                  )}
                  {squarePhotos.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {squarePhotos.map((photo) => (
                        <img 
                          key={photo.id} 
                          src={photo.url} 
                          alt="" 
                          className="rounded-lg aspect-square object-cover border border-border" 
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>

      <footer className="p-4 border-t border-border bg-card/50 backdrop-blur-sm">
        <Button 
          className="w-full" 
          onClick={handleDownload} 
          disabled={completedSquares.length === 0 || isGenerating}
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Generating PDF...
            </>
          ) : (
            <>
              <Download className="w-4 h-4 mr-2" />
              Download Memory Book
            </>
          )}
        </Button>
      </footer>
    </div>
  );
}
