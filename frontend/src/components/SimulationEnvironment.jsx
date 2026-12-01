import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

function makeAsphaltTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(size, size);
  let seed = 3917;

  for (let index = 0; index < pixels.data.length; index += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const grain = 104 + (seed % 48);
    pixels.data[index] = grain;
    pixels.data[index + 1] = grain;
    pixels.data[index + 2] = grain;
    pixels.data[index + 3] = 255;
  }

  context.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(7, 7);
  texture.anisotropy = 4;
  return texture;
}

export default function AsphaltMaterial({ color = '#666b6c', roughness = 0.96 }) {
  const texture = useMemo(makeAsphaltTexture, []);
  const pendingDisposal = useRef(null);

  useEffect(() => {
    if (pendingDisposal.current !== null) {
      window.clearTimeout(pendingDisposal.current);
      pendingDisposal.current = null;
    }
    return () => {
      pendingDisposal.current = window.setTimeout(() => {
        texture.dispose();
        pendingDisposal.current = null;
      }, 0);
    };
  }, [texture]);

  return <meshStandardMaterial map={texture} color={color} roughness={roughness} />;
}
