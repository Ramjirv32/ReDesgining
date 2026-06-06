import type { LayoutElement, PaletteItemKind, SectionType, ShapeType } from "../types/layout.types";
import { sectionColors } from "./colorPresets";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `el_${Math.random().toString(36).slice(2)}_${Date.now()}`;
}

interface DropContext {
  x: number;
  y: number;
  zIndex: number;
}

function base(
  name: string,
  ctx: DropContext,
  w = 120,
  h = 80,
): Omit<LayoutElement, "type"> & { id: string } {
  return {
    id: newId(),
    name,
    x: ctx.x - w / 2,
    y: ctx.y - h / 2,
    width: w,
    height: h,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    color: "#ffffff",
    borderColor: "#000000",
    borderWidth: 1,
    zIndex: ctx.zIndex,
  } as unknown as Omit<LayoutElement, "type"> & { id: string };
}

export function createElement(item: PaletteItemKind, ctx: DropContext): LayoutElement {
  switch (item.kind) {
    case "section": {
      return createSectionElement(item.sectionType, ctx);
    }
    case "stage": {
      const b = base("Stage", ctx, 320, 90);
      return {
        ...b,
        type: "stage",
        color: "#ffffff",
        borderColor: "#000000",
        borderWidth: 1,
        label: "STAGE",
        textColor: "#111827",
      };
    }
    case "shape": {
      const size = getShapeDefaultSize(item.shapeType);
      const b = base(shapeLabel(item.shapeType), ctx, size.width, size.height);
      return {
        ...b,
        type: "shape",
        shapeType: item.shapeType,
        color: "#ffffff",
        borderColor: "#000000",
        borderWidth: 1,
        sides: item.shapeType === "polygon" ? 6 : 4,
      };
    }
    case "text": {
      const b = base("Text", ctx, 160, 40);
      return {
        ...b,
        type: "text",
        color: "transparent",
        borderColor: "transparent",
        borderWidth: 0,
        text: "Double-click to edit",
        fontSize: 18,
        fontWeight: "normal",
        fontFamily: "Inter, sans-serif",
        align: "left",
        textColor: "#111827",
      };
    }
    case "image": {
      const b = base("Image", ctx, 200, 140);
      return {
        ...b,
        type: "image",
        src: "",
        objectFit: "cover",
      };
    }
    case "icon": {
      const b = base("Icon", ctx, 64, 64);
      return {
        ...b,
        type: "icon",
        color: "#ffffff",
        borderColor: "#000000",
        borderWidth: 1,
        iconName: "Users",
        iconColor: "#111827",
        label: "",
      };
    }
    case "divider": {
      const horizontal = item.orientation === "horizontal";
      const b = base("Divider", ctx, horizontal ? 200 : 2, horizontal ? 2 : 200);
      return {
        ...b,
        type: "divider",
        color: "#9ca3af",
        borderColor: "#9ca3af",
        borderWidth: 0,
        orientation: item.orientation,
      };
    }
  }
}

function createSectionElement(sectionType: SectionType, ctx: DropContext): LayoutElement {
  const sc = sectionColors[sectionType];
  const size = sectionType === "class" ? { width: 220, height: 140 } : { width: 170, height: 90 };
  const b = base(sc.label, ctx, size.width, size.height);

  return {
    ...b,
    type: "section",
    name: sc.label,
    sectionType,
    color: sc.fill,
    borderColor: sc.border,
    borderWidth: 1,
    price: sectionType === "class" ? 0 : 0,
    capacity: sectionType === "class" ? 100 : 0,
    available: sectionType === "class" ? 100 : 0,
    description: sectionType === "class" ? "Editable class box" : `${sc.label} gate`,
    icon: sectionType === "class" ? "standing" : sectionType === "entrygate" ? "entry" : "exit",
    textColor: "#111827",
    iconColor: "#111827",
    seatingType: "standing",
  };
}

function shapeLabel(s: ShapeType): string {
  return {
    rect: "Rectangle",
    square: "Square",
    circle: "Circle",
    ellipse: "Ellipse",
    triangle: "Triangle",
    polygon: "Polygon",
    line: "Line",
    semicircle: "Semi Circle",
  }[s];
}

function getShapeDefaultSize(s: ShapeType) {
  switch (s) {
    case "line":
      return { width: 180, height: 6 };
    case "rect":
      return { width: 140, height: 90 };
    case "square":
      return { width: 90, height: 90 };
    case "semicircle":
      return { width: 120, height: 60 };
    default:
      return { width: 100, height: 100 };
  }
}
