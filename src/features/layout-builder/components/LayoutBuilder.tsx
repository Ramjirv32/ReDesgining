import { useEffect, useRef, useState } from "react";
import { ClientOnly } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { LeftSidebar } from "./LeftSidebar";
import { RightSidebar } from "./RightSidebar";
import { LayersPanel } from "./LayersPanel";
import { Toolbar } from "./Toolbar";
import { Canvas } from "./Canvas";
import { PreviewModal } from "./PreviewModal";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { useCanvasExport } from "../hooks/useCanvasExport";
import { useLayoutStore } from "../store/layoutStore";
import { saveLayout } from "../functions/saveLayout";
import type { LayoutDocument } from "../types/layout.types";

interface Props {
  initialLayout?: LayoutDocument;
  initialId?: string;
}

export function LayoutBuilder({ initialLayout, initialId }: Props) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [layoutId, setLayoutId] = useState<string | undefined>(initialId);
  const loadLayoutAction = useLayoutStore((s) => s.loadLayout);
  const pushHistory = useLayoutStore((s) => s.pushHistory);
  const layout = useLayoutStore((s) => s.layout);
  const { stageRef, exportPNG, exportSVG } = useCanvasExport();
  const save = useServerFn(saveLayout);

  useKeyboardShortcuts();

  useEffect(() => {
    if (initialLayout) loadLayoutAction(initialLayout);
    else pushHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function resize() {
      const r = wrapRef.current?.getBoundingClientRect();
      if (r) setSize({ w: r.width, h: r.height });
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await save({
        data: {
          id: layoutId,
          name: layout.name,
          layoutJson: layout as unknown,
        },
      });
      setLayoutId(res.id);
      toast.success("Layout saved");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background">
      <Toolbar
        onPreview={() => setShowPreview(true)}
        onSave={handleSave}
        onExportPNG={exportPNG}
        onExportSVG={exportSVG}
        saving={saving}
      />
      <div className="flex flex-1 overflow-hidden">
        <LeftSidebar />
        <div ref={wrapRef} className="flex flex-1 flex-col overflow-hidden">
          <ClientOnly fallback={<div className="flex-1 bg-muted/40" />}>
            <Canvas width={size.w} height={size.h - 192} stageRef={stageRef} />
          </ClientOnly>
          <LayersPanel />
        </div>
        <RightSidebar />
      </div>
      <PreviewModal open={showPreview} onClose={() => setShowPreview(false)} />
    </div>
  );
}
