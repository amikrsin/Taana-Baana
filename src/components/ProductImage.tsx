import { useState } from 'react';
import { Shirt } from 'lucide-react';
import { getProductImageUrl } from '../lib/catalog';

interface ProductImageProps {
  imageKey: string | null;
  alt: string;
  className?: string;
}

export function ProductImage({ imageKey, alt, className = 'h-16 w-16' }: ProductImageProps) {
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const url = getProductImageUrl(imageKey);

  if (!url || failedKey === imageKey) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-md border border-line bg-canvas text-muted ${className}`}
        aria-label={alt}
      >
        <Shirt className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailedKey(imageKey)}
      className={`shrink-0 rounded-md border border-line bg-canvas object-cover ${className}`}
    />
  );
}
