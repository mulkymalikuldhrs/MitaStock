/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { buildGeneratedProductThumbnail, resolveProductThumbnailUrl } from '../core/productMedia';
import { Product } from '../types';

interface ProductThumbnailProps {
  product: Pick<Product, 'name' | 'unit' | 'categoryId' | 'imageUrl'>;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'stage';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ProductThumbnailProps['size']>, string> = {
  xs: 'w-8 h-8 rounded-lg',
  sm: 'w-11 h-11 rounded-xl',
  md: 'w-14 h-14 rounded-xl',
  lg: 'w-20 h-20 rounded-2xl',
  xl: 'w-28 h-28 rounded-2xl',
  stage: 'w-full aspect-[4/3] rounded-2xl',
};

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  product,
  size = 'sm',
  className = '',
}) => {
  const initialSrc = resolveProductThumbnailUrl(product);
  const [src, setSrc] = useState<string>(initialSrc);

  useEffect(() => {
    setSrc(resolveProductThumbnailUrl(product));
  }, [product.imageUrl, product.name, product.unit, product.categoryId]);

  const handleImgError = () => {
    const fallback = buildGeneratedProductThumbnail(product);
    if (src !== fallback) {
      setSrc(fallback);
    }
  };

  if (size === 'stage') {
    return (
      <div className={`${SIZE_CLASSES.stage} skeuo-product-stage p-3 flex items-center justify-center ${className}`}>
        {/* Cast floor shadow right beneath the physical product */}
        <div className="skeuo-contact-shadow" aria-hidden="true" />
        {/* 3D Merch Showcase Frame */}
        <div className="relative z-10 w-full h-full flex items-center justify-center">
          <img
            src={src}
            alt={product.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={handleImgError}
            className="max-h-full max-w-[88%] object-contain rounded-xl drop-shadow-[0_10px_14px_rgba(15,23,42,0.28)] transition-transform duration-200 group-hover:scale-[1.04]"
          />
        </div>
        {/* Subtle acrylic studio top-left specular catch */}
        <div
          className="pointer-events-none absolute inset-0 rounded-2xl"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 38%)',
          }}
          aria-hidden="true"
        />
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} shrink-0 overflow-hidden skeuo-bezel p-0.5 flex items-center justify-center ${className}`}
    >
      <img
        src={src}
        alt={product.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={handleImgError}
        className="w-full h-full object-cover object-center rounded-[10px]"
      />
    </div>
  );
};
