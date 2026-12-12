import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

interface SplitPaneDividerProps {
  width: number;
  minWidth: number;
  maxWidth: number;
  getContainerWidth: () => number | undefined;
  getRenderedSidebarWidth: () => number | undefined;
  onResize: (nextWidth: number, containerWidth?: number) => void;
  onReset: () => void;
}

const STEP_PX = 16;
const LARGE_STEP_PX = 48;

export function SplitPaneDivider({
  width,
  minWidth,
  maxWidth,
  getContainerWidth,
  getRenderedSidebarWidth,
  onResize,
  onReset,
}: SplitPaneDividerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const cleanupRef = useRef<(() => void) | null>(null);

  const stopDragging = useCallback(() => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
    setIsDragging(false);
  }, []);

  useEffect(() => stopDragging, [stopDragging]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey) {
      return;
    }
    event.preventDefault();
    stopDragging();

    const startX = event.clientX;
    const renderedWidth = getRenderedSidebarWidth();
    const startWidth =
      renderedWidth !== undefined && Number.isFinite(renderedWidth) && renderedWidth > 0
        ? renderedWidth
        : width;

    const prevUserSelect = document.body.style.userSelect;
    const prevCursor = document.body.style.cursor;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";

    const handleMove = (moveEvent: globalThis.PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      onResize(startWidth + delta, getContainerWidth());
    };

    const handleEnd = () => {
      stopDragging();
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    window.addEventListener("blur", handleEnd);

    cleanupRef.current = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      window.removeEventListener("blur", handleEnd);
      document.body.style.userSelect = prevUserSelect;
      document.body.style.cursor = prevCursor;
    };

    setIsDragging(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    const step = event.shiftKey ? LARGE_STEP_PX : STEP_PX;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onResize(width - step, getContainerWidth());
      return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      onResize(width + step, getContainerWidth());
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      onResize(minWidth, getContainerWidth());
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      onResize(maxWidth, getContainerWidth());
      return;
    }
    if (event.key === "Enter" || event.key === "0") {
      event.preventDefault();
      onReset();
    }
  };

  const highlighted = isDragging || isHovered || isFocused;

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Resize controls panel"
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={width}
      data-testid="workspace-divider"
      data-dragging={isDragging ? "true" : "false"}
      title="Drag to resize panels (double-click or Enter to reset)"
      onPointerDown={handlePointerDown}
      onDoubleClick={(event) => {
        if (!event.ctrlKey && !event.metaKey) {
          onReset();
        }
      }}
      onKeyDown={handleKeyDown}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      style={{ backgroundColor: "var(--bg-canvas)" }}
      className="relative hidden w-2 shrink-0 cursor-col-resize items-center justify-center select-none focus:outline-none lg:flex"
    >
      <div
        aria-hidden="true"
        style={{
          backgroundColor: highlighted ? "var(--accent)" : "var(--divider-workspace)",
        }}
        className="h-full w-0.5 transition-colors duration-150"
      />
      <div
        aria-hidden="true"
        style={{
          backgroundColor: highlighted ? "var(--accent)" : "var(--accent-indigo)",
          opacity: highlighted ? 1 : 0.45,
        }}
        className="pointer-events-none absolute h-9 w-1 rounded-full transition-opacity duration-150"
      />
    </div>
  );
}
