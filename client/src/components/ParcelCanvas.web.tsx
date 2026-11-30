// Web canvas — react-native-maps cannot be imported on the web at all (see
// ParcelCanvas.tsx): its native spec files call codegenNativeComponent, which
// react-native-web does not provide, and the whole bundle crashed at load
// time. The type-only import below is erased at build time, so the native
// implementation stays out of the web bundle.
//
// So the web build draws the map itself from OpenStreetMap raster tiles: the
// tile grid is centred on the fix and the marker sits at the centre, which is
// the same "fit to the fix" framing the native MapView uses.
//
// OSM tiles require attribution (ODbL), so it stays on the canvas.
import React, { useEffect, useRef, useState } from 'react';
import { Image, LayoutChangeEvent, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { spacing, type } from '../theme/tokens';
import type { ParcelCanvasProps } from './ParcelCanvas';

const TILE_SIZE = 256;
// City/vehicle scale: one tile is roughly a kilometre across, which is what
// a parcel on a truck needs — street level, not a country overview.
const ZOOM = 15;
// Used only for the very first frame, before the canvas has measured itself,
// so the map is never blank.
const FALLBACK_SIZE = { width: 720, height: 220 };

function lonToTileX(lon: number, z: number): number {
  return ((lon + 180) / 360) * 2 ** z;
}

function latToTileY(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * 2 ** z;
}

function tileUrl(x: number, y: number): string {
  return `https://tile.openstreetmap.org/${ZOOM}/${x}/${y}.png`;
}

export function ParcelCanvas({
  latitude,
  longitude,
  label,
  pinColor,
  testID,
  markerTestID,
}: ParcelCanvasProps) {
  const { colors } = useTheme();
  const [size, setSize] = useState(FALLBACK_SIZE);
  // The canvas measures itself: react-native-web never fires onLayout for it
  // (its layout handler waits on a ResizeObserver + a deferred measure that
  // never lands), so the tile grid would be laid out for the fallback size and
  // leave a blank band across the map.
  const canvasRef = useRef<ViewInstance>(null);

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };

  // The canvas measures ITSELF.
  //
  // react-native-web's onLayout never lands here: its ResizeObserver defers
  // the callback through UIManager.measure, which in turn defers through a
  // timer, and the handler is never called in practice. The tile grid is laid
  // out from the canvas size, so without a real measurement it kept the
  // fallback width and the right third of a wide map stayed blank white.
  // Measuring the DOM node directly is the only size that is actually true on
  // the web build, and the ResizeObserver keeps it true when the box changes.
  useEffect(() => {
    const node = canvasRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.getBoundingClientRect !== 'function') return;

    const measure = () => {
      const rect = node.getBoundingClientRect();
      const width = rect.width || node.offsetWidth;
      const height = rect.height || node.offsetHeight;
      if (width <= 0 || height <= 0) return;
      setSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Fractional tile coordinates of the fix; the map is centred on it.
  const fx = lonToTileX(longitude, ZOOM);
  const fy = latToTileY(latitude, ZOOM);

  const halfW = size.width / (2 * TILE_SIZE);
  const halfH = size.height / (2 * TILE_SIZE);
  const firstX = Math.floor(fx - halfW);
  const lastX = Math.floor(fx + halfW);
  const firstY = Math.floor(fy - halfH);
  const lastY = Math.floor(fy + halfH);

  const tiles: React.ReactElement[] = [];
  for (let x = firstX; x <= lastX; x += 1) {
    for (let y = firstY; y <= lastY; y += 1) {
      tiles.push(
        <Image
          key={`${x}-${y}`}
          testID="map-tile"
          source={{ uri: tileUrl(x, y) }}
          resizeMode="stretch"
          style={[
            styles.tile,
            {
              left: (x - fx) * TILE_SIZE + size.width / 2,
              top: (y - fy) * TILE_SIZE + size.height / 2,
            },
          ]}
        />
      );
    }
  }

  return (
    <View
      ref={canvasRef}
      testID={testID}
      onLayout={onLayout}
      style={[styles.canvas, { backgroundColor: colors.surfaceContainerLow }]}
    >
      {tiles}
      <View
        testID={markerTestID}
        style={[styles.marker, { borderColor: colors.surface, backgroundColor: pinColor }]}
      />
      {label ? (
        <View style={[styles.label, { backgroundColor: colors.scrim }]}>
          <Text style={[type.labelSm, { color: colors.inverseOnSurface }]}>{label}</Text>
        </View>
      ) : null}
      <View style={[styles.coords, { backgroundColor: colors.scrim }]}>
        <Text style={[type.labelSm, { color: colors.inverseOnSurface }]}>
          {`${latitude.toFixed(4)}, ${longitude.toFixed(4)}`}
        </Text>
      </View>
      <Text style={[type.bodySm, styles.attribution, { color: colors.onSurfaceVariant }]}>
        © OpenStreetMap contributors
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: {
    flex: 1,
    overflow: 'hidden',
  },
  tile: {
    position: 'absolute',
    width: TILE_SIZE,
    height: TILE_SIZE,
  },
  marker: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 16,
    height: 16,
    marginLeft: -8,
    marginTop: -8,
    borderRadius: 8,
    borderWidth: 3,
  },
  label: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 12,
  },
  coords: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 8,
  },
  attribution: {
    position: 'absolute',
    right: 6,
    bottom: 4,
    fontSize: 10,
  },
});
