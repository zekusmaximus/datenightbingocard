import { supabase } from '@/integrations/supabase/client';
import type { Board, Square, Photo } from '@/stores/boardStore';

// Anonymous sign in
export async function signInAnonymously() {
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return data;
}

// Create a new board with 25 empty squares
export async function createBoard(personA?: string, personB?: string, boardTitle?: string) {
  const { data, error } = await supabase.rpc('create_board_with_squares', {
    p_person_a: personA || 'Ashley',
    p_person_b: personB || 'Jeff',
    p_board_title: boardTitle || '2026 Date Bingo',
  });
  if (error) throw error;
  return data as string;
}

// Join a board by couple code
export async function joinBoard(coupleCode: string) {
  const { data, error } = await supabase.rpc('join_board_by_code', {
    p_couple_code: coupleCode.toLowerCase().trim(),
  });
  if (error) throw error;
  return data as string;
}

// Get user's board
export async function getUserBoard(): Promise<Board | null> {
  const { data, error } = await supabase
    .from('board_members')
    .select('board_id, boards(*)')
    .limit(1)
    .maybeSingle();
  
  if (error) throw error;
  if (!data?.boards) return null;
  
  return data.boards as unknown as Board;
}

// Get board squares
export async function getBoardSquares(boardId: string): Promise<Square[]> {
  const { data, error } = await supabase
    .from('squares')
    .select('*')
    .eq('board_id', boardId)
    .order('position');
  
  if (error) throw error;
  return data as Square[];
}

// Update a square
export async function updateSquare(id: string, updates: Partial<Square>) {
  // Auto-update status based on title
  const finalUpdates = { ...updates };
  if ('title' in updates) {
    if (!updates.title || updates.title.trim() === '') {
      finalUpdates.status = 'empty';
    } else if (finalUpdates.status !== 'completed') {
      finalUpdates.status = 'filled';
    }
  }

  const { error } = await supabase
    .from('squares')
    .update(finalUpdates)
    .eq('id', id);
  
  if (error) throw error;
}

// Mark square as completed
export async function completeSquare(id: string) {
  const { error } = await supabase
    .from('squares')
    .update({
      status: 'completed',
      completed_at: new Date().toISOString().split('T')[0],
    })
    .eq('id', id);
  
  if (error) throw error;
}

// Update board settings
export async function updateBoard(id: string, updates: Partial<Board>) {
  const { error } = await supabase
    .from('boards')
    .update(updates)
    .eq('id', id);
  
  if (error) throw error;
}

// Regenerate couple code
export async function regenerateCoupleCode(boardId: string): Promise<string> {
  const { data, error } = await supabase.rpc('regenerate_couple_code', {
    p_board_id: boardId,
  });
  if (error) throw error;
  return data as string;
}

// Get photos for a board
export async function getBoardPhotos(boardId: string): Promise<Photo[]> {
  const { data, error } = await supabase
    .from('photos')
    .select('*')
    .eq('board_id', boardId)
    .order('uploaded_at');
  
  if (error) throw error;
  
  // Get signed URLs for each photo
  const photosWithUrls = await Promise.all(
    (data as Photo[]).map(async (photo) => {
      const { data: urlData } = await supabase.storage
        .from('date_bingo_photos')
        .createSignedUrl(photo.storage_path, 3600);
      return { ...photo, url: urlData?.signedUrl };
    })
  );
  
  return photosWithUrls;
}

// Upload a photo
export async function uploadPhoto(
  boardId: string,
  squareId: string,
  file: Blob,
  mime: string
): Promise<Photo> {
  const photoId = crypto.randomUUID();
  const storagePath = `${boardId}/${squareId}/${photoId}`;
  
  // Upload to storage
  const { error: uploadError } = await supabase.storage
    .from('date_bingo_photos')
    .upload(storagePath, file, { contentType: mime });
  
  if (uploadError) throw uploadError;
  
  // Create photo record
  const { data, error } = await supabase
    .from('photos')
    .insert({
      board_id: boardId,
      square_id: squareId,
      storage_path: storagePath,
      mime,
      bytes: file.size,
    })
    .select()
    .single();
  
  if (error) throw error;
  
  // Get signed URL
  const { data: urlData } = await supabase.storage
    .from('date_bingo_photos')
    .createSignedUrl(storagePath, 3600);
  
  return { ...(data as Photo), url: urlData?.signedUrl };
}

// Delete a photo
export async function deletePhoto(id: string, storagePath: string) {
  // Delete from storage
  const { error: storageError } = await supabase.storage
    .from('date_bingo_photos')
    .remove([storagePath]);
  
  if (storageError) throw storageError;
  
  // Delete record
  const { error } = await supabase
    .from('photos')
    .delete()
    .eq('id', id);
  
  if (error) throw error;
}

// Reset board (delete all squares data but keep positions)
export async function resetBoard(boardId: string) {
  // First delete all photos
  const { data: photos } = await supabase
    .from('photos')
    .select('storage_path')
    .eq('board_id', boardId);
  
  if (photos && photos.length > 0) {
    await supabase.storage
      .from('date_bingo_photos')
      .remove(photos.map((p) => p.storage_path));
    
    await supabase.from('photos').delete().eq('board_id', boardId);
  }
  
  // Reset all squares
  const { error } = await supabase
    .from('squares')
    .update({
      title: null,
      teaser: null,
      description: null,
      tags: [],
      status: 'empty',
      completed_at: null,
      date_notes: null,
      vibe_rating: null,
    })
    .eq('board_id', boardId);
  
  if (error) throw error;
}

// Export board data as JSON
export async function exportBoardData(boardId: string) {
  const [boardResult, squaresResult, photosResult] = await Promise.all([
    supabase.from('boards').select('*').eq('id', boardId).single(),
    supabase.from('squares').select('*').eq('board_id', boardId).order('position'),
    supabase.from('photos').select('*').eq('board_id', boardId),
  ]);
  
  return {
    board: boardResult.data,
    squares: squaresResult.data,
    photos: photosResult.data,
    exportedAt: new Date().toISOString(),
  };
}
