import { useEffect, useRef, useState } from "react";
import type Konva from "konva";
import { Layer, Rect, Stage } from "react-konva";
import { useLayoutStore } from "../store/layoutStore";
import { createElement } from "../lib/elementDefaults";
import { elementBounds, normalizeRect, rectsIntersect } from "../lib/canvasUtils";
import type { PaletteItemKind } from "../types/layout.types";
import { CanvasElement } from "./CanvasElement";
import { ContextMenu } from "./ContextMenu";
import { GridLayer } from "./GridLayer";
import { Transformer } from "./Transformer";

interface Props {
  width: number;
  height: number;
  stageRef: React.RefObject<Konva.Stage | null>;
  readOnly?: boolean;
  viewState?: {
    zoom: number;
    panX: number;
    panY: number;
  };
}

interface SelectionRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function Canvas({ width, height, stageRef, readOnly, viewState }: Props) {
  const layout = useLayoutStore((s) => s.layout);
  const selectedIds = useLayoutStore((s) => s.selectedIds);
  const activeTool = useLayoutStore((s) => s.activeTool);
  const addElement = useLayoutStore((s) => s.addElement);
  const boxSelect = useLayoutStore((s) => s.boxSelect);
  const clearSelection = useLayoutStore((s) => s.clearSelection);
  const setDragging = useLayoutStore((s) => s.setDragging);
  const setPan = useLayoutStore((s) => s.setPan);
  const setZoom = useLayoutStore((s) => s.setZoom);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [spaceDown, setSpaceDown] = useState(false);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; id: string } | null>(null);

  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (e.code === "Space") {
        setSpaceDown(true);
      }
    }

    function up(e: KeyboardEvent) {
      if (e.code === "Space") {
        setSpaceDown(false);
      }
    }

    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  function handleWheel(e: Konva.KonvaEventObject<WheelEvent>) {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) {
      return;
    }

    const scaleBy = 1.05;
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    if (!pointer) {
      return;
    }

    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };
    const direction = e.evt.deltaY > 0 ? -1 : 1;
    const newScale = Math.max(
      0.1,
      Math.min(5, direction > 0 ? oldScale * scaleBy : oldScale / scaleBy),
    );

    setZoom(newScale);
    setPan(pointer.x - mousePointTo.x * newScale, pointer.y - mousePointTo.y * newScale);
  }

  function toCanvasCoords(clientX: number, clientY: number) {
    const stage = stageRef.current;
    if (!stage) {
      return null;
    }

    const rect = stage.container().getBoundingClientRect();
    return {
      x: (clientX - rect.left - stage.x()) / stage.scaleX(),
      y: (clientY - rect.top - stage.y()) / stage.scaleY(),
    };
  }

  function placeItem(item: PaletteItemKind, x: number, y: number) {
    const z = layout.elements.reduce((m, element) => Math.max(m, element.zIndex), 0) + 1;
    addElement(createElement(item, { x, y, zIndex: z }));
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false, null);
    const raw = e.dataTransfer.getData("application/x-layout-item");
    if (!raw) {
      return;
    }

    let item: PaletteItemKind;
    try {
      item = JSON.parse(raw);
    } catch {
      return;
    }

    const point = toCanvasCoords(e.clientX, e.clientY);
    if (!point) {
      return;
    }

    placeItem(item, point.x, point.y);
  }

  function onMouseDown(e: Konva.KonvaEventObject<MouseEvent>) {
    if (readOnly || e.evt.button === 2) {
      return;
    }

    const stage = stageRef.current;
    if (!stage) {
      return;
    }

    const clickedOnEmpty = e.target === stage;
    if (!clickedOnEmpty) {
      return;
    }

    const pos = stage.getPointerPosition();
    if (!pos) {
      return;
    }

    const point = {
      x: (pos.x - stage.x()) / stage.scaleX(),
      y: (pos.y - stage.y()) / stage.scaleY(),
    };

    if (activeTool) {
      placeItem(activeTool, point.x, point.y);
      return;
    }

    if (spaceDown || e.evt.button === 1) {
      return;
    }

    setSelectionRect({ x1: point.x, y1: point.y, x2: point.x, y2: point.y });
    clearSelection();
  }

  function onMouseMove() {
    const stage = stageRef.current;
    if (!stage || !selectionRect) {
      return;
    }

    const pos = stage.getPointerPosition();
    if (!pos) {
      return;
    }

    const point = {
      x: (pos.x - stage.x()) / stage.scaleX(),
      y: (pos.y - stage.y()) / stage.scaleY(),
    };

    setSelectionRect((rect) => (rect ? { ...rect, x2: point.x, y2: point.y } : rect));
  }

  function onMouseUp() {
    if (!selectionRect) {
      return;
    }

    const rect = normalizeRect(
      { x: selectionRect.x1, y: selectionRect.y1 },
      { x: selectionRect.x2, y: selectionRect.y2 },
    );
    if (rect.width < 3 && rect.height < 3) {
      setSelectionRect(null);
      return;
    }

    const ids = layout.elements
      .filter((el) => rectsIntersect(elementBounds(el), rect))
      .map((el) => el.id);
    boxSelect(ids);
    setSelectionRect(null);
  }

  function onStageDragEnd(e: Konva.KonvaEventObject<DragEvent>) {
    const stage = stageRef.current;
    if (!stage || e.target !== stage) {
      return;
    }

    setPan(stage.x(), stage.y());
  }

  const sortedElements = [...layout.elements].sort((a, b) => a.zIndex - b.zIndex);
  const canvasW = 4000;
  const canvasH = 3000;
  const zoom = viewState?.zoom ?? layout.zoom;
  const panX = viewState?.panX ?? layout.panX;
  const panY = viewState?.panY ?? layout.panY;

  return (
    <div
      ref={containerRef}
      className="relative flex-1 overflow-hidden bg-muted/40"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={onDrop}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Stage
        ref={stageRef}
        width={width}
        height={height}
        x={panX}
        y={panY}
        scaleX={zoom}
        scaleY={zoom}
        draggable={spaceDown && !readOnly}
        onDragEnd={onStageDragEnd}
        onWheel={handleWheel}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onClick={(e) => {
          if (e.target === stageRef.current && !activeTool) {
            clearSelection();
          }
        }}
        style={{
          cursor: readOnly ? "default" : spaceDown ? "grab" : activeTool ? "copy" : "default",
          background: "#f8fafc",
        }}
      >
        <Layer listening={false}>
          <Rect
            x={0}
            y={0}
            width={canvasW}
            height={canvasH}
            fill={layout.background}
            shadowBlur={20}
            shadowColor="rgba(0,0,0,0.08)"
          />
          {layout.showGrid && <GridLayer width={canvasW} height={canvasH} size={layout.gridSize} />}
        </Layer>

        <Layer>
          {sortedElements.map((el) => (
            <CanvasElement
              key={el.id}
              el={el}
              readOnly={readOnly}
              onContextMenu={(evt, id) => {
                if (readOnly) {
                  return;
                }

                evt.evt.preventDefault();
                setCtxMenu({ x: evt.evt.clientX, y: evt.evt.clientY, id });
                useLayoutStore.getState().selectElement(id);
              }}
            />
          ))}

          {!readOnly && <Transformer selectedIds={selectedIds} stageRef={stageRef} />}

          {selectionRect && (
            <Rect
              x={Math.min(selectionRect.x1, selectionRect.x2)}
              y={Math.min(selectionRect.y1, selectionRect.y2)}
              width={Math.abs(selectionRect.x2 - selectionRect.x1)}
              height={Math.abs(selectionRect.y2 - selectionRect.y1)}
              fill="rgba(59,130,246,0.1)"
              stroke="#3b82f6"
              strokeWidth={1}
              listening={false}
            />
          )}
        </Layer>
      </Stage>

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          targetId={ctxMenu.id}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}
