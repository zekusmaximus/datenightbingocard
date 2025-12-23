import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
  Font,
} from '@react-pdf/renderer';
import type { Tables } from '@/integrations/supabase/types';

// Register fonts - using system fonts for reliability
Font.register({
  family: 'Serif',
  fonts: [
    { src: 'https://fonts.gstatic.com/s/playfairdisplay/v36/nuFvD-vYSZviVYUb_rj3ij__anPXJzDwcbmjWBN2PKdFvXDTbtPY_Q.ttf', fontWeight: 400 },
    { src: 'https://fonts.gstatic.com/s/playfairdisplay/v36/nuFvD-vYSZviVYUb_rj3ij__anPXJzDwcbmjWBN2PKd6uHDTbtPY_Q.ttf', fontWeight: 700 },
  ],
});

Font.register({
  family: 'Sans',
  fonts: [
    { src: 'https://fonts.gstatic.com/s/nunito/v26/XRXI3I6Li01BKofiOc5wtlZ2di8HDLshdTk3j77e.ttf', fontWeight: 400 },
    { src: 'https://fonts.gstatic.com/s/nunito/v26/XRXI3I6Li01BKofiOc5wtlZ2di8HDOUmdTk3j77e.ttf', fontWeight: 600 },
  ],
});

const styles = StyleSheet.create({
  page: {
    backgroundColor: '#FDF8F6',
    padding: 40,
    fontFamily: 'Sans',
  },
  coverPage: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FDF8F6',
  },
  coverTitle: {
    fontFamily: 'Serif',
    fontSize: 48,
    color: '#8B2942',
    marginBottom: 16,
    textAlign: 'center',
  },
  coverSubtitle: {
    fontFamily: 'Sans',
    fontSize: 24,
    color: '#C77B8B',
    marginBottom: 8,
  },
  coverYear: {
    fontFamily: 'Sans',
    fontSize: 18,
    color: '#9B8A8F',
    marginTop: 20,
  },
  coverHeart: {
    fontSize: 120,
    color: '#C77B8B',
    opacity: 0.3,
    marginTop: 40,
  },
  gridPage: {
    padding: 40,
    backgroundColor: '#FDF8F6',
  },
  gridTitle: {
    fontFamily: 'Serif',
    fontSize: 24,
    color: '#8B2942',
    textAlign: 'center',
    marginBottom: 20,
  },
  bingoHeader: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 8,
  },
  bingoLetter: {
    width: 80,
    textAlign: 'center',
    fontFamily: 'Serif',
    fontSize: 28,
    color: '#8B2942',
    fontWeight: 700,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    width: 400,
    alignSelf: 'center',
  },
  gridSquare: {
    width: 80,
    height: 80,
    border: '1px solid #E8D5D9',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  gridSquareCompleted: {
    backgroundColor: '#FFF5F7',
  },
  gridSquareText: {
    fontSize: 8,
    textAlign: 'center',
    color: '#4A3B40',
    padding: 4,
  },
  gridHeart: {
    position: 'absolute',
    fontSize: 40,
    color: '#C77B8B',
    opacity: 0.3,
  },
  entryPage: {
    padding: 40,
    backgroundColor: '#FDF8F6',
  },
  entryTitle: {
    fontFamily: 'Serif',
    fontSize: 28,
    color: '#8B2942',
    marginBottom: 8,
  },
  entryDate: {
    fontFamily: 'Sans',
    fontSize: 12,
    color: '#9B8A8F',
    marginBottom: 16,
  },
  entryTeaser: {
    fontFamily: 'Sans',
    fontSize: 14,
    color: '#C77B8B',
    fontStyle: 'italic',
    marginBottom: 12,
  },
  entryDescription: {
    fontFamily: 'Sans',
    fontSize: 12,
    color: '#4A3B40',
    lineHeight: 1.6,
    marginBottom: 16,
  },
  entryNotes: {
    backgroundColor: '#F5E6EA',
    padding: 16,
    borderRadius: 8,
    marginBottom: 16,
  },
  entryNotesLabel: {
    fontFamily: 'Sans',
    fontSize: 10,
    color: '#8B2942',
    marginBottom: 6,
    fontWeight: 600,
  },
  entryNotesText: {
    fontFamily: 'Sans',
    fontSize: 11,
    color: '#4A3B40',
    lineHeight: 1.5,
  },
  vibeRating: {
    flexDirection: 'row',
    marginBottom: 16,
    alignItems: 'center',
  },
  vibeLabel: {
    fontFamily: 'Sans',
    fontSize: 12,
    color: '#9B8A8F',
    marginRight: 8,
  },
  vibeHearts: {
    fontFamily: 'Sans',
    fontSize: 16,
    color: '#C77B8B',
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  photo: {
    width: 160,
    height: 160,
    objectFit: 'cover',
    borderRadius: 8,
  },
  photoSingle: {
    width: '100%',
    maxHeight: 300,
    objectFit: 'contain',
    borderRadius: 8,
  },
  divider: {
    height: 1,
    backgroundColor: '#E8D5D9',
    marginVertical: 20,
  },
  footer: {
    position: 'absolute',
    bottom: 30,
    left: 0,
    right: 0,
    textAlign: 'center',
    fontFamily: 'Sans',
    fontSize: 10,
    color: '#9B8A8F',
  },
});

interface MemoryBookPDFProps {
  board: Tables<'boards'>;
  completedSquares: Tables<'squares'>[];
  photos: { square_id: string; url: string }[];
}

export function MemoryBookPDF({ board, completedSquares, photos }: MemoryBookPDFProps) {
  const getPhotosForSquare = (squareId: string) => 
    photos.filter(p => p.square_id === squareId);

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', { 
      weekday: 'long',
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
  };

  const renderHearts = (rating: number | null) => {
    if (!rating) return '';
    return '❤️'.repeat(rating);
  };

  return (
    <Document>
      {/* Cover Page */}
      <Page size="A4" style={styles.page}>
        <View style={styles.coverPage}>
          <Text style={styles.coverTitle}>{board.board_title}</Text>
          <Text style={styles.coverSubtitle}>
            {board.person_a} & {board.person_b}
          </Text>
          <Text style={styles.coverYear}>{board.year}</Text>
          <Text style={styles.coverHeart}>❤</Text>
          <Text style={{ fontSize: 14, color: '#9B8A8F', marginTop: 40 }}>
            {completedSquares.length} adventures completed
          </Text>
        </View>
      </Page>

      {/* Completed Grid Overview */}
      {completedSquares.length > 0 && (
        <Page size="A4" style={styles.gridPage}>
          <Text style={styles.gridTitle}>Our Completed Adventures</Text>
          <View style={styles.bingoHeader}>
            {['B', 'I', 'N', 'G', 'O'].map((letter) => (
              <Text key={letter} style={styles.bingoLetter}>{letter}</Text>
            ))}
          </View>
          <View style={styles.grid}>
            {Array.from({ length: 25 }).map((_, index) => {
              const square = completedSquares.find(s => s.position === index);
              const isCompleted = !!square;
              return (
                <View 
                  key={index} 
                  style={[
                    styles.gridSquare, 
                    isCompleted && styles.gridSquareCompleted
                  ]}
                >
                  {isCompleted && (
                    <>
                      <Text style={styles.gridHeart}>❤</Text>
                      <Text style={styles.gridSquareText}>
                        {square.title?.slice(0, 20) || ''}
                      </Text>
                    </>
                  )}
                </View>
              );
            })}
          </View>
        </Page>
      )}

      {/* Individual Entry Pages */}
      {completedSquares.map((square) => {
        const squarePhotos = getPhotosForSquare(square.id);
        return (
          <Page key={square.id} size="A4" style={styles.entryPage}>
            <Text style={styles.entryTitle}>{square.title}</Text>
            <Text style={styles.entryDate}>
              Completed on {formatDate(square.completed_at)}
            </Text>
            
            {square.teaser && (
              <Text style={styles.entryTeaser}>{square.teaser}</Text>
            )}
            
            {square.description && (
              <Text style={styles.entryDescription}>{square.description}</Text>
            )}
            
            {square.vibe_rating && (
              <View style={styles.vibeRating}>
                <Text style={styles.vibeLabel}>Vibe Rating:</Text>
                <Text style={styles.vibeHearts}>
                  {renderHearts(square.vibe_rating)}
                </Text>
              </View>
            )}
            
            {square.date_notes && (
              <View style={styles.entryNotes}>
                <Text style={styles.entryNotesLabel}>Notes from the Date</Text>
                <Text style={styles.entryNotesText}>{square.date_notes}</Text>
              </View>
            )}
            
            {squarePhotos.length > 0 && (
              <View style={styles.photoGrid}>
                {squarePhotos.map((photo, idx) => (
                  <Image
                    key={idx}
                    src={photo.url}
                    style={squarePhotos.length === 1 ? styles.photoSingle : styles.photo}
                  />
                ))}
              </View>
            )}
            
            <Text style={styles.footer}>
              {board.board_title} • {board.person_a} & {board.person_b}
            </Text>
          </Page>
        );
      })}
    </Document>
  );
}
