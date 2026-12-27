import { useState } from 'react';
import { Scissors, User } from 'lucide-react';
import { isSafeImageUrl } from '../../utils/matching';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackType?: 'avatar' | 'salon' | 'certificate';
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackType = 'salon',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const validSrc = src && isSafeImageUrl(src) && !failed ? src : null;

  if (!validSrc) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-gradient-to-br from-[#12211b] via-[#0d1512] to-[#080c0a] text-[#00e09e]/75 ${className}`}
      >
        {fallbackType === 'avatar' ? (
          <User className="h-6 w-6" aria-hidden="true" />
        ) : (
          <Scissors className="h-6 w-6" aria-hidden="true" />
        )}
      </div>
    );
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
