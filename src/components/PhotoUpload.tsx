import { useState, useRef } from 'react';
import { Camera, X, Loader2, AlertCircle } from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useBoardStore, MAX_STORAGE_BYTES } from '@/stores/boardStore';
import { uploadPhoto, deletePhoto } from '@/lib/supabase-helpers';
import { toast } from 'sonner';
import type { Photo } from '@/stores/boardStore';

interface PhotoUploadProps {
  squareId: string;
  boardId: string;
  photos: Photo[];
  maxPhotos?: number;
}

export function PhotoUpload({ squareId, boardId, photos, maxPhotos = 3 }: PhotoUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { addPhoto, removePhoto, getTotalStorageBytes } = useBoardStore();

  const totalBytes = getTotalStorageBytes();
  const storageUsedPercent = (totalBytes / MAX_STORAGE_BYTES) * 100;
  const canUpload = photos.length < maxPhotos && totalBytes < MAX_STORAGE_BYTES;

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check storage cap
    if (totalBytes + file.size > MAX_STORAGE_BYTES) {
      toast.error('Storage limit reached', {
        description: 'You have reached the 250MB storage limit for this board.',
      });
      return;
    }

    setUploading(true);
    try {
      // Compress image
      const options = {
        maxSizeMB: 1,
        maxWidthOrHeight: 1600,
        useWebWorker: true,
        fileType: 'image/jpeg' as const,
      };

      const compressedFile = await imageCompression(file, options);
      const photo = await uploadPhoto(boardId, squareId, compressedFile, 'image/jpeg');
      addPhoto(photo);
      toast.success('Photo uploaded!');
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Failed to upload photo');
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDelete = async (photo: Photo) => {
    setDeletingId(photo.id);
    try {
      await deletePhoto(photo.id, photo.storage_path);
      removePhoto(photo.id);
      toast.success('Photo deleted');
    } catch (error) {
      console.error('Delete error:', error);
      toast.error('Failed to delete photo');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Storage warning */}
      {storageUsedPercent > 80 && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>
            Storage {storageUsedPercent >= 100 ? 'limit reached' : 'almost full'} (
            {Math.round(storageUsedPercent)}% used)
          </span>
        </div>
      )}

      {/* Photo grid */}
      <div className="grid grid-cols-3 gap-2">
        {photos.map((photo) => (
          <div key={photo.id} className="relative aspect-square rounded-lg overflow-hidden bg-muted">
            <img
              src={photo.url}
              alt="Date memory"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => handleDelete(photo)}
              disabled={deletingId === photo.id}
              className={cn(
                'absolute top-1 right-1 p-1.5 rounded-full bg-background/80 hover:bg-background transition-colors',
                deletingId === photo.id && 'opacity-50'
              )}
            >
              {deletingId === photo.id ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <X className="w-3 h-3" />
              )}
            </button>
          </div>
        ))}

        {/* Upload button */}
        {canUpload && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className={cn(
              'aspect-square rounded-lg border-2 border-dashed border-border flex flex-col items-center justify-center gap-1 hover:border-primary hover:bg-primary/5 transition-colors',
              uploading && 'opacity-50 cursor-not-allowed'
            )}
          >
            {uploading ? (
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            ) : (
              <>
                <Camera className="w-6 h-6 text-muted-foreground" />
                <span className="text-[10px] text-muted-foreground">Add photo</span>
              </>
            )}
          </button>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        className="hidden"
      />

      {photos.length >= maxPhotos && (
        <p className="text-xs text-muted-foreground text-center">
          Maximum {maxPhotos} photos per date
        </p>
      )}
    </div>
  );
}
