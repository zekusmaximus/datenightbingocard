import { Heart } from 'lucide-react';
import { cn } from '@/lib/utils';

interface HeartStampProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  animated?: boolean;
}

const sizes = {
  sm: 'w-8 h-8',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

export function HeartStamp({ className, size = 'lg', animated = true }: HeartStampProps) {
  return (
    <div
      className={cn(
        'absolute inset-0 flex items-center justify-center pointer-events-none',
        animated && 'heart-stamp',
        className
      )}
    >
      <Heart
        className={cn(
          sizes[size],
          'text-heart fill-heart opacity-30'
        )}
        strokeWidth={1.5}
      />
    </div>
  );
}
