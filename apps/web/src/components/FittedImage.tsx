import { useState, type CSSProperties, type ImgHTMLAttributes } from 'react';

export function FittedImage({
  src,
  alt,
  width,
  height,
  onLoad,
  ...props
}: ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string }) {
  const [dimensions, setDimensions] = useState<{ src: string; ratio: number }>();
  const intrinsicRatio =
    typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0
      ? width / height
      : undefined;
  const ratio = intrinsicRatio ?? (dimensions?.src === src ? dimensions.ratio : 0.75);
  return (
    <span className="fitted-image" style={{ '--photo-ratio': ratio } as CSSProperties}>
      <img
        {...props}
        src={src}
        alt={alt}
        width={width}
        height={height}
        onLoad={(event) => {
          const image = event.currentTarget;
          if (intrinsicRatio === undefined && image.naturalHeight)
            setDimensions({ src, ratio: image.naturalWidth / image.naturalHeight });
          onLoad?.(event);
        }}
      />
    </span>
  );
}
