import { useNavigate } from 'react-router-dom';
import { useBoardStore } from '@/stores/boardStore';
import { BingoSquare } from './BingoSquare';

const BINGO_LETTERS = ['B', 'I', 'N', 'G', 'O'];

export function BingoGrid() {
  const navigate = useNavigate();
  const squares = useBoardStore((state) => state.squares);

  // Sort squares by position
  const sortedSquares = [...squares].sort((a, b) => a.position - b.position);

  return (
    <div className="w-full max-w-md mx-auto">
      {/* BINGO Header */}
      <div className="bingo-header">
        {BINGO_LETTERS.map((letter) => (
          <div key={letter} className="bingo-letter">
            {letter}
          </div>
        ))}
      </div>

      {/* 5x5 Grid */}
      <div className="bingo-grid">
        {sortedSquares.map((square) => (
          <BingoSquare
            key={square.id}
            square={square}
            onClick={() => navigate(`/idea/${square.id}`)}
          />
        ))}
      </div>
    </div>
  );
}
