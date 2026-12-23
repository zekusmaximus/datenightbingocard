// A card, a square and a photo for the unit tests of the keepers and the memory book.
import type { Board, Photo, Square } from '@/types';

export function board(over: Partial<Board> = {}): Board {
  return {
    id: 'b27',
    couple_code: 'code',
    board_title: 'Date Bingo 2027',
    year: 2027,
    person_a: 'Ashley',
    person_b: 'Jeff',
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    previous_board_id: null,
    created_by: null,
    released_at: null,
    given_by: null,
    dedication: null,
    opened_at: null,
    archived_at: null,
    next_started_at: null,
    next_started_by: null,
    up_next_square_id: null,
    up_next_at: null,
    ...over,
  };
}

export function square(position: number, over: Partial<Square> = {}): Square {
  return {
    id: `s${position}`,
    board_id: 'b27',
    position,
    title: `Idea ${position}`,
    teaser: null,
    description: null,
    tags: [],
    status: 'filled',
    completed_at: null,
    date_notes: null,
    vibe_rating: null,
    updated_at: '2027-01-01T00:00:00Z',
    is_free: false,
    is_surprise: false,
    revealed_at: null,
    author: 'b',
    created_by: null,
    planned_for: null,
    line_a: null,
    line_b: null,
    carried_from: null,
    ...over,
  };
}

export function photo(id: string, squareId: string, uploadedAt: string, over: Partial<Photo> = {}): Photo {
  return {
    id,
    board_id: 'b27',
    square_id: squareId,
    storage_path: `b27/${id}.jpg`,
    thumb_path: `b27/${id}-thumb.jpg`,
    mime: 'image/jpeg',
    bytes: 1000,
    width: 1600,
    height: 1200,
    uploaded_at: uploadedAt,
    uploaded_by: null,
    ...over,
  };
}
