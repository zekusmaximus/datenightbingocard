import { Heart } from 'lucide-react';
import { cn } from '@/lib/utils';

interface VibeRatingProps {
  value: number | null;
  onChange?: (value: number) => void;
  readonly?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const sizes = {
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-8 h-8',
};

export function VibeRating({ value, onChange, readonly = false, size = 'md' }: VibeRatingProps) {
  return (
    <div className="flex gap-1 items-center">
      {[1, 2, 3, 4, 5].map((rating) => (
        <button
          key={rating}
          type="button"
          disabled={readonly}
          onClick={() => onChange?.(rating)}
          className={cn(
            'transition-all duration-200',
            !readonly && 'hover:scale-110 cursor-pointer',
            readonly && 'cursor-default'
          )}
        >
          <Heart
            className={cn(
              sizes[size],
              'transition-colors duration-200',
              value && rating <= value
                ? 'text-heart fill-heart'
                : 'text-muted-foreground/30'
            )}
            strokeWidth={1.5}
          />
        </button>
      ))}
    </div>
  );
}
