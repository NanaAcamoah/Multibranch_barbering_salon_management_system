import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export type BranchCoordinates = { latitude: number; longitude: number };
export type BranchMapView = BranchCoordinates & { zoom: number };

type Point = { x: number; y: number };

const tileSize = 256;
const streetZoom = 18;
const maxZoom = 19;
const maxLatitude = 85.05112878;
const tileServer = "https://tile.openstreetmap.org";
export const equatorialCircumferenceMeters = 40_075_000;
const formatMetres = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 0 });

// OpenStreetMap tiles use Web Mercator world pixels at the current zoom.
function project({ latitude, longitude }: BranchCoordinates, worldSize: number): Point {
  const radians = (Math.max(-maxLatitude, Math.min(maxLatitude, latitude)) * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * worldSize,
    y: ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * worldSize,
  };
}

function unproject({ x, y }: Point, worldSize: number): BranchCoordinates {
  const boundedY = Math.max(0, Math.min(worldSize, y));
  const wrappedX = ((x % worldSize) + worldSize) % worldSize;
  return {
    latitude: (Math.atan(Math.sinh(Math.PI * (1 - (2 * boundedY) / worldSize))) * 180) / Math.PI,
    longitude: (wrappedX / worldSize) * 360 - 180,
  };
}

function diameterPixels(radiusMeters: number, latitude: number, worldSize: number) {
  const radians = (Math.max(-maxLatitude, Math.min(maxLatitude, latitude)) * Math.PI) / 180;
  return (2 * radiusMeters * worldSize) / (equatorialCircumferenceMeters * Math.cos(radians));
}

const panOffsets: Record<string, Point> = {
  ArrowLeft: { x: -64, y: 0 },
  ArrowRight: { x: 64, y: 0 },
  ArrowUp: { x: 0, y: -64 },
  ArrowDown: { x: 0, y: 64 },
};

export function BranchLocationMap({
  initialView,
  selected,
  phoneLocation,
  checkInRadiusMeters,
  disabled,
  onSelect,
}: {
  initialView: BranchMapView;
  selected?: BranchCoordinates;
  phoneLocation?: GeolocationCoordinates;
  checkInRadiusMeters: number;
  disabled: boolean;
  onSelect: (coordinates: BranchCoordinates) => void;
}) {
  const [view, setView] = useState(initialView);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [mapMessage, setMapMessage] = useState("");
  const surface = useRef<HTMLButtonElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const dragStart = useRef<Point | null>(null);
  const dragged = useRef(false);
  const tilesAcross = 2 ** view.zoom;
  const worldSize = tilesAcross * tileSize;
  const center = project(view, worldSize);
  const left = center.x - size.width / 2;
  const top = center.y - size.height / 2;
  const pin = selected && mapMarker(selected, checkInRadiusMeters);
  const phone = phoneLocation && mapMarker(phoneLocation, phoneLocation.accuracy);

  useEffect(() => {
    const element = surface.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function mapMarker(coordinates: BranchCoordinates, radiusMeters: number) {
    const point = project(coordinates, worldSize);
    const distanceFromCenter = point.x - center.x;
    const wrappedX = point.x - Math.round(distanceFromCenter / worldSize) * worldSize;
    const diameter = diameterPixels(radiusMeters, coordinates.latitude, worldSize);
    return { left: wrappedX - left, top: point.y - top, width: diameter, height: diameter };
  }

  function move(point: Point, zoom = view.zoom) {
    setMapMessage("");
    setView({ ...unproject(point, worldSize), zoom });
  }

  function selectPoint(point: Point) {
    const tileX = Math.floor(point.x / tileSize);
    const tileY = Math.floor(point.y / tileSize);
    const tile = layer.current?.querySelector<HTMLImageElement>(`[data-tile="${tileX},${tileY}"]`);
    if (!tile?.naturalWidth) {
      setMapMessage(
        tile && !tile.complete
          ? "The map is loading. Try again in a moment."
          : "This part of the map couldn’t load. Pan or zoom to retry, or enter coordinates below.",
      );
      return;
    }

    if (view.zoom < streetZoom) {
      move(point, Math.min(streetZoom, view.zoom + 3));
      return;
    }

    setMapMessage("");
    onSelect(unproject(point, worldSize));
  }

  function handleArrowKey(event: KeyboardEvent<HTMLButtonElement>) {
    const offset = panOffsets[event.key];
    if (!offset) return;
    event.preventDefault();
    move({ x: center.x + offset.x, y: center.y + offset.y });
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    dragStart.current = { x: event.clientX, y: event.clientY };
    dragged.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updateDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!dragStart.current || !event.isPrimary) return;
    const x = event.clientX - dragStart.current.x;
    const y = event.clientY - dragStart.current.y;
    dragged.current ||= Math.hypot(x, y) > 6;
    if (dragged.current && layer.current) {
      layer.current.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    const start = dragStart.current;
    if (!start || !event.isPrimary) return;
    if (dragged.current && event.type === "pointerup") {
      move({ x: center.x + start.x - event.clientX, y: center.y + start.y - event.clientY });
    }
    dragStart.current = null;
    if (layer.current) layer.current.style.transform = "";
  }

  const tiles = [];
  if (size.width && size.height) {
    for (
      let y = Math.max(0, Math.floor(top / tileSize));
      y < Math.min(tilesAcross, Math.ceil((top + size.height) / tileSize));
      y++
    ) {
      for (
        let x = Math.floor(left / tileSize);
        x < Math.ceil((left + size.width) / tileSize);
        x++
      ) {
        const wrappedX = ((x % tilesAcross) + tilesAcross) % tilesAcross;
        tiles.push(
          // The browser requests and caches the original tile with the site's referrer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${view.zoom}/${x}/${y}`}
            data-tile={`${x},${y}`}
            src={`${tileServer}/${view.zoom}/${wrappedX}/${y}.png`}
            alt=""
            width={tileSize}
            height={tileSize}
            draggable={false}
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute max-w-none"
            style={{ left: x * tileSize - left, top: y * tileSize - top }}
          />,
        );
      }
    }
  }

  return (
    <div className="grid gap-2">
      <p id="branch-map-help" className="text-muted-foreground text-sm">
        {view.zoom < streetZoom
          ? "Tap the area around the shop to zoom in."
          : "Tap the shop entrance to set the branch location."}
        <span className="sr-only">
          Use arrow keys to move the map and Enter to choose the center.
        </span>
      </p>
      <div className="border-border relative rounded-md border">
        <button
          ref={surface}
          type="button"
          aria-label="Branch location map"
          aria-describedby="branch-map-help branch-map-legend"
          disabled={disabled}
          className="bg-muted focus-visible:ring-ring relative block h-64 w-full cursor-crosshair touch-none overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:cursor-grabbing"
          onKeyDown={handleArrowKey}
          onPointerDown={startDrag}
          onPointerMove={updateDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onClick={(event) => {
            if (event.detail === 0) {
              selectPoint(center);
            } else if (!dragged.current) {
              const bounds = event.currentTarget.getBoundingClientRect();
              selectPoint({
                x: left + event.clientX - bounds.left,
                y: top + event.clientY - bounds.top,
              });
            }
          }}
        >
          <span ref={layer} aria-hidden="true" className="pointer-events-none absolute inset-0">
            {tiles}
            {pin && (
              <span
                className="border-primary bg-primary/10 absolute -translate-1/2 rounded-full border-2"
                style={pin}
              />
            )}
            {phone && (
              <span
                className="border-status-info-fg bg-status-info-fg/15 absolute -translate-1/2 rounded-full border border-dashed"
                style={phone}
              />
            )}
            {pin && (
              <span
                className="bg-primary ring-background absolute size-4 -translate-x-1/2 -translate-y-[120%] rotate-45 rounded-tl-full rounded-tr-full rounded-bl-full ring-2"
                style={{ left: pin.left, top: pin.top }}
              />
            )}
            {phone && (
              <span
                className="bg-status-info-fg ring-background absolute size-3 -translate-1/2 rounded-full ring-2"
                style={{ left: phone.left, top: phone.top }}
              />
            )}
          </span>
          <span
            aria-hidden="true"
            className="bg-background text-foreground pointer-events-none absolute top-1/2 left-1/2 hidden size-5 -translate-1/2 place-items-center rounded-full in-focus-visible:grid"
          >
            +
          </span>
        </button>
        <a
          className="bg-background text-foreground absolute right-0 bottom-0 rounded-tl-md px-1.5 py-0.5 text-xs underline"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      </div>
      <ul id="branch-map-legend" className="text-muted-foreground grid gap-1 text-sm empty:hidden">
        {pin && (
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="border-primary size-3 shrink-0 rounded-full border-2"
            />
            Shop pin and {checkInRadiusMeters}-metre check-in area
          </li>
        )}
        {phoneLocation && (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="bg-status-info-fg size-3 shrink-0 rounded-full" />
            Your location and estimated accuracy of {formatMetres.format(
              phoneLocation.accuracy,
            )}{" "}
            metres
          </li>
        )}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={disabled || view.zoom === 3}
          onClick={() => move(center, view.zoom - 1)}
        >
          Zoom out
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={disabled || view.zoom === maxZoom}
          onClick={() => move(center, view.zoom + 1)}
        >
          Zoom in
        </Button>
      </div>
      {mapMessage && (
        <p role="status" className="text-muted-foreground text-sm">
          {mapMessage}
        </p>
      )}
    </div>
  );
}
