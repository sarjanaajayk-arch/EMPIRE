import { useState } from 'react';
import { isSafeImageUrl } from '../../utils/matching';

interface SalonAvatarProps {
  name: string;
  imageUrl?: string;
  size?: 'sm' | 'lg';
  className?: string;
}

export function getSalonInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Circular salon badge matching the reference video style:
 * dark emerald fill, glowing emerald border, crisp monogram initials (or verified photo).
 */
export function SalonAvatar({
  name,
  imageUrl,
  size = 'sm',
  className = '',
}: SalonAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const validSrc = imageUrl && isSafeImageUrl(imageUrl) && !imgFailed ? imageUrl : null;
  const dims = size === 'lg' ? 'h-24 w-24 text-2xl' : 'h-12 w-12 text-sm';

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#00e09e]/45 bg-[#082118] font-semibold tracking-wide text-[#00e09e] shadow-[0_0_20px_rgba(0,224,158,0.12)] ${dims} ${className}`}
    >
      {validSrc ? (
        <img
          src={validSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getSalonInitials(name)}</span>
      )}
    </div>
  );
}
