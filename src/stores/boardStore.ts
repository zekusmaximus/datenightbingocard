import { create } from 'zustand';

export interface Square {
  id: string;
  board_id: string;
  position: number;
  title: string | null;
  teaser: string | null;
  description: string | null;
  tags: string[];
  status: 'empty' | 'filled' | 'completed';
  completed_at: string | null;
  date_notes: string | null;
  vibe_rating: number | null;
  updated_at: string;
}

export interface Board {
  id: string;
  couple_code: string;
  board_title: string;
  year: number;
  person_a: string;
  person_b: string;
  created_at: string;
}

export interface Photo {
  id: string;
  board_id: string;
  square_id: string;
  storage_path: string;
  mime: string;
  bytes: number;
  uploaded_at: string;
  url?: string;
}

interface BoardState {
  board: Board | null;
  squares: Square[];
  photos: Photo[];
  isLoading: boolean;
  setBoard: (board: Board | null) => void;
  setSquares: (squares: Square[]) => void;
  updateSquare: (id: string, updates: Partial<Square>) => void;
  setPhotos: (photos: Photo[]) => void;
  addPhoto: (photo: Photo) => void;
  removePhoto: (id: string) => void;
  setIsLoading: (isLoading: boolean) => void;
  getSquarePhotos: (squareId: string) => Photo[];
  getTotalStorageBytes: () => number;
  reset: () => void;
}

const MAX_STORAGE_BYTES = 250 * 1024 * 1024; // 250MB

export const useBoardStore = create<BoardState>((set, get) => ({
  board: null,
  squares: [],
  photos: [],
  isLoading: true,
  setBoard: (board) => set({ board }),
  setSquares: (squares) => set({ squares }),
  updateSquare: (id, updates) =>
    set((state) => ({
      squares: state.squares.map((s) =>
        s.id === id ? { ...s, ...updates } : s
      ),
    })),
  setPhotos: (photos) => set({ photos }),
  addPhoto: (photo) =>
    set((state) => ({ photos: [...state.photos, photo] })),
  removePhoto: (id) =>
    set((state) => ({ photos: state.photos.filter((p) => p.id !== id) })),
  setIsLoading: (isLoading) => set({ isLoading }),
  getSquarePhotos: (squareId) => get().photos.filter((p) => p.square_id === squareId),
  getTotalStorageBytes: () => get().photos.reduce((sum, p) => sum + p.bytes, 0),
  reset: () => set({ board: null, squares: [], photos: [], isLoading: false }),
}));

export { MAX_STORAGE_BYTES };
