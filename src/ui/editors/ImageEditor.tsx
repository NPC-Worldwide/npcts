import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
    Camera, Type, Crop, Undo, Redo, Save, X, Download,
    Brush, Eraser, ZoomIn, ZoomOut, RotateCw, FlipHorizontal, FlipVertical,
    Square, Circle, Minus, ArrowRight, Pipette, PaintBucket,
    Palette, Sparkles, RefreshCw, Move
} from 'lucide-react';

// Icons for tools
const CursorIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/>
    </svg>
);

const RectSelectIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="4 2"/>
    </svg>
);

const LassoIcon = () => (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c2.5 0 4.8-.9 6.6-2.4"/>
        <circle cx="18" cy="18" r="3"/>
    </svg>
);

// ----- Types -----

export type EditorTool = 'select' | 'move' | 'rect-select' | 'lasso' | 'text' | 'brush' | 'eraser' | 'crop' |
    'rectangle' | 'circle' | 'line' | 'arrow' | 'fill' | 'eyedropper';

export interface ImageAdjustments {
    exposure: number;
    contrast: number;
    highlights: number;
    shadows: number;
    whites: number;
    blacks: number;
    saturation: number;
    vibrance: number;
    warmth: number;
    tint: number;
    hue: number;
    sharpness: number;
    clarity: number;
    vignette: number;
    blur: number;
    grain: number;
}

export interface TextLayer {
    id: string;
    content: string;
    x: number;
    y: number;
    fontSize: number;
    color: string;
    fontFamily: string;
}

export interface DrawingStroke {
    id: string;
    tool: 'brush' | 'eraser';
    points: Array<{ x: number; y: number }>;
    color: string;
    size: number;
}

export interface ShapeLayer {
    id: string;
    type: 'rectangle' | 'circle' | 'line' | 'arrow';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    strokeColor: string;
    fillColor: string;
    strokeWidth: number;
    filled: boolean;
}

export interface Selection {
    type: 'rect' | 'lasso';
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    points?: Array<{ x: number; y: number }>;
}

export interface ImageEditorProps {
    imageSrc: string | null;
    onSave?: (data: { adjustments: ImageAdjustments; textLayers: TextLayer[]; dataUrl: string }) => void;
    onClose?: () => void;
    onGenerativeFill?: (selection: Selection, prompt: string, opts?: { model?: string; provider?: string }) => Promise<void>;
    fillModels?: Array<{ value: string; display_name: string; provider: string }>;
    defaultFillModel?: string;
    defaultFillProvider?: string;
    className?: string;
    showHeader?: boolean;
    title?: string;
}

// ----- Presets -----
const FILTER_PRESETS = [
    { name: 'Original', adjustments: {} },
    { name: 'Vivid', adjustments: { saturation: 130, contrast: 10, vibrance: 20 } },
    { name: 'Warm', adjustments: { warmth: 30, saturation: 110 } },
    { name: 'Cool', adjustments: { warmth: -30, tint: 10 } },
    { name: 'B&W', adjustments: { saturation: 0 } },
    { name: 'Vintage', adjustments: { warmth: 20, contrast: -10, saturation: 80, vignette: 30 } },
    { name: 'Fade', adjustments: { contrast: -20, saturation: 80, blacks: 20 } },
    { name: 'Drama', adjustments: { contrast: 30, clarity: 40, highlights: -20, shadows: 20 } },
    { name: 'Soft', adjustments: { contrast: -15, highlights: 20, clarity: -20 } },
    { name: 'Punch', adjustments: { contrast: 20, saturation: 120, vibrance: 30 } },
];

// ----- Helper Components -----

interface SliderControlProps {
    label: string;
    value: number;
    min: number;
    max: number;
    onChange: (value: number) => void;
    onCommit?: () => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
    label, value, min, max, onChange, onCommit
}) => (
    <div className="flex items-center gap-2">
        <span className="text-xs w-20 flex-shrink-0">{label}</span>
        <input
            type="range"
            min={min}
            max={max}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            onMouseUp={onCommit}
            className="flex-1 h-1 bg-gray-600 rounded appearance-none cursor-pointer accent-blue-500"
        />
        <span className="text-xs w-8 text-right font-mono">{value}</span>
    </div>
);

// ----- Tool Button -----

interface ToolButtonProps {
    active: boolean;
    onClick: () => void;
    title: string;
    children: React.ReactNode;
}

const ToolButton: React.FC<ToolButtonProps> = ({ active, onClick, title, children }) => (
    <button
        onClick={onClick}
        className={`p-2 rounded transition-colors ${active ? 'bg-blue-600 text-white' : 'hover:bg-gray-700'}`}
        title={title}
    >
        {children}
    </button>
);

// ----- Default Values -----

const defaultAdjustments: ImageAdjustments = {
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    whites: 0,
    blacks: 0,
    saturation: 100,
    vibrance: 0,
    warmth: 0,
    tint: 0,
    hue: 0,
    sharpness: 0,
    clarity: 0,
    vignette: 0,
    blur: 0,
    grain: 0
};

const generateId = () => `layer_${Math.random().toString(36).substring(2, 11)}`;

// ----- Color helpers -----

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h /= 6;
    }
    return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
    if (s === 0) {
        const v = l * 255;
        return [v, v, v];
    }
    const hue2rgb = (p: number, q: number, t: number) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return [
        hue2rgb(p, q, h + 1 / 3) * 255,
        hue2rgb(p, q, h) * 255,
        hue2rgb(p, q, h - 1 / 3) * 255,
    ];
}

function buildToneCurve(a: ImageAdjustments): Uint8Array {
    const curve = new Uint8Array(256);
    const exposure = 1 + a.exposure / 100;
    const contrast = 1 + a.contrast / 100;
    const clarity = a.clarity / 100;
    const shadows = a.shadows / 100;
    const highlights = a.highlights / 100;
    const whites = a.whites / 100;
    const blacks = a.blacks / 100;

    for (let i = 0; i < 256; i++) {
        let v = i / 255;

        // Exposure
        v *= exposure;

        // Contrast
        v = (v - 0.5) * contrast + 0.5;

        // Clarity (midtone S-curve)
        if (clarity !== 0) {
            const mid = v;
            const sCurve = mid < 0.5
                ? 2 * mid * mid
                : 1 - Math.pow(-2 * mid + 2, 2) / 2;
            v = v + clarity * (sCurve - mid);
        }

        // Shadows (brighten/darken the dark tones)
        if (shadows !== 0) {
            const factor = 1 - v;
            v += shadows * factor * factor;
        }

        // Highlights (brighten/darken the light tones)
        if (highlights !== 0) {
            const factor = v;
            v += highlights * factor * factor;
        }

        // Whites (move the white point)
        if (whites !== 0) {
            if (whites > 0) {
                v += whites * v * (1 - v);
            } else {
                v += whites * (1 - v);
            }
        }

        // Blacks (move the black point)
        if (blacks !== 0) {
            if (blacks > 0) {
                v += blacks * (1 - v);
            } else {
                v += blacks * v;
            }
        }

        v = Math.max(0, Math.min(1, v));
        curve[i] = Math.round(v * 255);
    }
    return curve;
}

function applyAdjustmentsToImageData(src: ImageData, adjustments: ImageAdjustments): ImageData {
    const { width, height } = src;
    const out = new ImageData(width, height);
    const srcData = src.data;
    const outData = out.data;
    const toneCurve = buildToneCurve(adjustments);

    const satMul = adjustments.saturation / 100;
    const vibrance = adjustments.vibrance / 100;
    const hueShift = adjustments.hue / 360;
    const warmth = adjustments.warmth / 100;
    const tint = adjustments.tint / 100;
    const grainAmp = (adjustments.grain / 100) * 32;

    for (let i = 0; i < srcData.length; i += 4) {
        const r = srcData[i];
        const g = srcData[i + 1];
        const b = srcData[i + 2];
        const a = srcData[i + 3];

        const [h, s, l] = rgbToHsl(r, g, b);

        // Tone curve on luminance
        const l2 = toneCurve[Math.round(l * 255)] / 255;

        // Saturation / vibrance
        let s2 = s * satMul;
        if (vibrance > 0) {
            s2 += vibrance * (1 - s2);
        } else {
            s2 += vibrance * s2;
        }
        s2 = Math.max(0, Math.min(1, s2));

        // Hue shift (including subtle warmth / tint shifts)
        let h2 = (h + hueShift + warmth * 0.02 - tint * 0.01 + 1) % 1;

        let [r2, g2, b2] = hslToRgb(h2, s2, l2);

        // Warmth / tint channel multipliers
        r2 *= 1 + warmth * 0.3 + tint * 0.15;
        g2 *= 1 - tint * 0.3;
        b2 *= 1 - warmth * 0.3 + tint * 0.15;

        // Grain
        if (grainAmp > 0) {
            const noise = (Math.random() - 0.5) * grainAmp;
            r2 += noise;
            g2 += noise;
            b2 += noise;
        }

        outData[i] = Math.max(0, Math.min(255, r2));
        outData[i + 1] = Math.max(0, Math.min(255, g2));
        outData[i + 2] = Math.max(0, Math.min(255, b2));
        outData[i + 3] = a;
    }

    return out;
}

// ----- Main Component -----

export const ImageEditor: React.FC<ImageEditorProps> = ({
    imageSrc,
    onSave,
    onClose,
    onGenerativeFill,
    fillModels = [],
    defaultFillModel,
    defaultFillProvider,
    className = '',
    showHeader = true,
    title = 'Image Editor'
}) => {
    // Tool state
    const [activeTool, setActiveTool] = useState<EditorTool>('select');

    // Adjustments
    const [adjustments, setAdjustments] = useState<ImageAdjustments>(defaultAdjustments);
    const adjustmentsRef = useRef(adjustments);
    useEffect(() => { adjustmentsRef.current = adjustments; }, [adjustments]);

    // Layers
    const [textLayers, setTextLayers] = useState<TextLayer[]>([]);
    const [editingTextId, setEditingTextId] = useState<string | null>(null);
    const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
    const [draggingTextId, setDraggingTextId] = useState<string | null>(null);
    const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const [shapes, setShapes] = useState<ShapeLayer[]>([]);
    const [drawingShape, setDrawingShape] = useState<ShapeLayer | null>(null);

    // Drawing
    const [strokes, setStrokes] = useState<DrawingStroke[]>([]);
    // Pixel data for shapes/text that have been flattened to the canvas
    // (e.g. when the eraser passed over them). Survives the stroke-render
    // clear-and-redraw cycle. Stored as a PNG data URL so it round-trips
    // through history without holding a big ImageData in React state.
    const [bakedLayer, setBakedLayer] = useState<string | null>(null);
    const bakedImgRef = useRef<HTMLImageElement | null>(null);
    const [currentStroke, setCurrentStroke] = useState<DrawingStroke | null>(null);
    const [brushSize, setBrushSize] = useState(8);
    const [brushColor, setBrushColor] = useState('#ffffff');
    const [strokeColor, setStrokeColor] = useState('#ffffff');
    const [fillColor, setFillColor] = useState('#3b82f6');
    const [fillShapes, setFillShapes] = useState(false);

    // Selection
    const [selection, setSelection] = useState<Selection | null>(null);
    const [isDrawingSelection, setIsDrawingSelection] = useState(false);
    const [selectionPoints, setSelectionPoints] = useState<Array<{ x: number; y: number }>>([]);

    // Transform
    const [rotation, setRotation] = useState(0);
    const [flipH, setFlipH] = useState(false);
    const [flipV, setFlipV] = useState(false);
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [isPanning, setIsPanning] = useState(false);
    const [isSpacePressed, setIsSpacePressed] = useState(false);
    const panStartRef = useRef<{ pointerId: number; x: number; y: number; panX: number; panY: number } | null>(null);

    // History
    const [history, setHistory] = useState<Array<{
        adjustments: ImageAdjustments;
        textLayers: TextLayer[];
        strokes: DrawingStroke[];
        shapes: ShapeLayer[];
    }>>([]);
    const [historyIndex, setHistoryIndex] = useState(-1);

    // Refs
    const containerRef = useRef<HTMLDivElement>(null);
    const imageRef = useRef<HTMLImageElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const exportCanvasRef = useRef<HTMLCanvasElement>(null);
    const baseCanvasRef = useRef<HTMLCanvasElement>(null);
    const sourceDataRef = useRef<ImageData | null>(null);
    const displaySizeRef = useRef<{ width: number; height: number; naturalWidth: number; naturalHeight: number } | null>(null);
    const pointerSurfaceRef = useRef<HTMLDivElement>(null);
    const activePointerIdRef = useRef<number | null>(null);

    // Generative fill prompt
    const [fillPrompt, setFillPrompt] = useState('');
    const [fillModel, setFillModel] = useState<string>(defaultFillModel || '');
    const [fillProvider, setFillProvider] = useState<string>(defaultFillProvider || '');
    const [isFilling, setIsFilling] = useState(false);
    useEffect(() => {
        if (!fillModel && fillModels.length > 0) {
            // Default to the first non-diffusers option (cloud inpaint),
            // falling back to the first available model.
            const cloud = fillModels.find(m => m.provider !== 'diffusers');
            const pick = cloud || fillModels[0];
            setFillModel(pick.value);
            setFillProvider(pick.provider);
        }
    }, [fillModels, fillModel]);

    // Active panel
    const [activePanel, setActivePanel] = useState<'adjustments' | 'filters' | 'hsl'>('adjustments');

    // Keep canvas internal size in sync with its rendered CSS size so that
    // mouse coords equal canvas-internal coords 1:1 (no scaling needed) and
    // the canvas never falls back to its 300×150 default.
    const [canvasSizeTick, setCanvasSizeTick] = useState(0);
    const [displaySize, setDisplaySize] = useState({ width: 0, height: 0 });
    useEffect(() => {
        const isTyping = () => {
            const el = document.activeElement;
            return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (isTyping()) return;
            if (e.code === 'Space') {
                e.preventDefault();
                setIsSpacePressed(true);
            }
            if (e.key === '+' || e.key === '=') {
                e.preventDefault();
                setZoom(z => Math.min(8, Math.round((z + 0.25) * 100) / 100));
            } else if (e.key === '-' || e.key === '_') {
                e.preventDefault();
                setZoom(z => Math.max(0.25, Math.round((z - 0.25) * 100) / 100));
            } else if (e.key === '0') {
                e.preventDefault();
                setZoom(1);
                setPan({ x: 0, y: 0 });
            }
        };
        const onKeyUp = (e: KeyboardEvent) => {
            if (e.code === 'Space') setIsSpacePressed(false);
        };
        const resetSpace = () => setIsSpacePressed(false);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('blur', resetSpace);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            window.removeEventListener('blur', resetSpace);
        };
    }, []);
    useEffect(() => {
        const surface = pointerSurfaceRef.current;
        const container = containerRef.current;
        if (!surface || !container) return;
        const sync = () => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const r = surface.getBoundingClientRect();
            const w = Math.round(r.width);
            const h = Math.round(r.height);
            if (w > 0 && h > 0 && (canvas.width !== w || canvas.height !== h)) {
                canvas.width = w;
                canvas.height = h;
                setCanvasSizeTick(t => t + 1);
            }
        };
        sync();
        const ro = new ResizeObserver(sync);
        ro.observe(surface);
        return () => ro.disconnect();
    }, [imageSrc, displaySize]);

    // Keep a live HTMLImageElement for the baked layer so we can blit it
    // onto the canvas on every render without decoding a new image each time.
    useEffect(() => {
        if (!bakedLayer) { bakedImgRef.current = null; return; }
        const img = new Image();
        img.onload = () => {
            bakedImgRef.current = img;
            // Force a re-render so the newly-decoded image gets composited.
            setCanvasSizeTick(t => t + 1);
        };
        img.src = bakedLayer;
    }, [bakedLayer]);

    // ----- Adjusted base-image rendering -----

    const [imageLoadTick, setImageLoadTick] = useState(0);

    const drawAdjusted = useCallback(() => {
        const src = sourceDataRef.current;
        const base = baseCanvasRef.current;
        if (!src || !base) return;
        const ctx = base.getContext('2d');
        if (!ctx) return;
        base.width = src.width;
        base.height = src.height;
        const out = applyAdjustmentsToImageData(src, adjustmentsRef.current);
        ctx.putImageData(out, 0, 0);
    }, []);

    const prepareDisplay = useCallback(() => {
        const img = imageRef.current;
        const container = containerRef.current;
        const base = baseCanvasRef.current;
        if (!img || !container || !base) return;
        const natW = img.naturalWidth;
        const natH = img.naturalHeight;
        if (!natW || !natH) return;

        const rect = container.getBoundingClientRect();
        // Keep the fitted photo centered in the actual workspace with equal
        // breathing room on every side. Pan/zoom are view-only transforms.
        const style = window.getComputedStyle(container);
        const horizontalPadding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        const verticalPadding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
        const availableW = Math.max(1, rect.width - horizontalPadding);
        const availableH = Math.max(1, rect.height - verticalPadding);
        const scale = Math.min(1, availableW / natW, availableH / natH);
        const w = Math.max(1, Math.round(natW * scale));
        const h = Math.max(1, Math.round(natH * scale));
        setDisplaySize(prev => prev.width === w && prev.height === h ? prev : { width: w, height: h });

        if (base.width !== w || base.height !== h || !sourceDataRef.current) {
            base.width = w;
            base.height = h;
            displaySizeRef.current = { width: w, height: h, naturalWidth: natW, naturalHeight: natH };

            const srcCanvas = document.createElement('canvas');
            srcCanvas.width = w;
            srcCanvas.height = h;
            const ctx = srcCanvas.getContext('2d');
            if (!ctx) return;
            ctx.filter = `blur(${adjustmentsRef.current.blur}px)`;
            ctx.drawImage(img, 0, 0, w, h);
            sourceDataRef.current = ctx.getImageData(0, 0, w, h);
            drawAdjusted();
        }
    }, [drawAdjusted]);

    // Reset cached source data when the image changes
    useEffect(() => {
        sourceDataRef.current = null;
        displaySizeRef.current = null;
        setImageLoadTick(t => t + 1);
    }, [imageSrc]);

    // Re-prepare when the image finishes loading
    useEffect(() => {
        prepareDisplay();
    }, [imageLoadTick, prepareDisplay]);

    // Re-prepare when the container resizes
    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const ro = new ResizeObserver(prepareDisplay);
        ro.observe(container);
        return () => ro.disconnect();
    }, [prepareDisplay]);

    // Re-render the adjusted image whenever adjustments change
    useEffect(() => {
        drawAdjusted();
    }, [adjustments, drawAdjusted]);

    // Redraw canvas when strokes change (or canvas was resized)
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // The overlay is for editing layers only. bakedLayer contains the
        // original image, so drawing it here would composite the source image
        // on top of itself. The base canvas already renders the source once.

        // Draw all completed strokes
        strokes.forEach(stroke => {
            if (stroke.points.length < 2) return;
            ctx.beginPath();
            ctx.strokeStyle = stroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : stroke.color;
            ctx.lineWidth = stroke.size;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';

            ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
            stroke.points.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
            ctx.stroke();
        });

        // Draw current stroke
        if (currentStroke && currentStroke.points.length > 1) {
            ctx.beginPath();
            ctx.strokeStyle = currentStroke.tool === 'eraser' ? 'rgba(0,0,0,1)' : currentStroke.color;
            ctx.lineWidth = currentStroke.size;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalCompositeOperation = currentStroke.tool === 'eraser' ? 'destination-out' : 'source-over';

            ctx.moveTo(currentStroke.points[0].x, currentStroke.points[0].y);
            currentStroke.points.slice(1).forEach(p => ctx.lineTo(p.x, p.y));
            ctx.stroke();
        }

        ctx.globalCompositeOperation = 'source-over';
    }, [strokes, currentStroke, canvasSizeTick]);

    // Push to history
    const pushHistory = useCallback(() => {
        const newEntry = {
            adjustments: { ...adjustments },
            textLayers: [...textLayers],
            strokes: [...strokes],
            shapes: [...shapes]
        };
        setHistory(prev => [...prev.slice(0, historyIndex + 1), newEntry]);
        setHistoryIndex(prev => prev + 1);
    }, [adjustments, textLayers, strokes, shapes, historyIndex]);

    // Undo/Redo
    const canUndo = historyIndex > 0;
    const canRedo = historyIndex < history.length - 1;

    const undo = useCallback(() => {
        if (canUndo) {
            const prev = history[historyIndex - 1];
            setAdjustments(prev.adjustments);
            setTextLayers(prev.textLayers);
            setStrokes(prev.strokes);
            setShapes(prev.shapes);
            setHistoryIndex(i => i - 1);
        }
    }, [canUndo, history, historyIndex]);

    const redo = useCallback(() => {
        if (canRedo) {
            const next = history[historyIndex + 1];
            setAdjustments(next.adjustments);
            setTextLayers(next.textLayers);
            setStrokes(next.strokes);
            setShapes(next.shapes);
            setHistoryIndex(i => i + 1);
        }
    }, [canRedo, history, historyIndex]);

    // Handle adjustment change
    const handleAdjustmentChange = (key: keyof ImageAdjustments, value: number) => {
        setAdjustments(prev => ({ ...prev, [key]: value }));
    };

    // Apply preset
    const applyPreset = (preset: typeof FILTER_PRESETS[0]) => {
        setAdjustments({ ...defaultAdjustments, ...preset.adjustments });
        pushHistory();
    };

    // Calculate CSS transform from adjustments
    const calculateImageStyle = useCallback((): React.CSSProperties => ({
        transform: `rotate(${rotation}deg) scaleX(${flipH ? -1 : 1}) scaleY(${flipV ? -1 : 1})`,
        maxWidth: '100%',
        maxHeight: '100%',
        objectFit: 'contain' as const,
        display: 'block'
    }), [rotation, flipH, flipV]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        const onWheel = (e: WheelEvent) => {
            // Pinch gestures arrive as ctrl-wheel in Chromium. Also support a
            // normal vertical wheel over the photo for an explicit zoom action.
            const zoomGesture = e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX);
            if (zoomGesture) {
                e.preventDefault();
                const delta = Math.max(-0.25, Math.min(0.25, -e.deltaY * 0.0015));
                setZoom(z => Math.max(0.25, Math.min(8, Math.round((z + delta) * 100) / 100)));
            } else if (e.shiftKey) {
                setPan(p => ({ ...p, x: p.x - (e.deltaX || e.deltaY) }));
            } else {
                setPan(p => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
            }
        };
        // React's wheel listener can be passive; this one must cancel browser
        // zoom/scroll while the pointer is over the editing stage.
        container.addEventListener('wheel', onWheel, { passive: false });
        return () => container.removeEventListener('wheel', onWheel);
    }, [imageSrc]);

    // Get coordinates relative to image
    const getImageCoords = (e: React.PointerEvent) => {
        const surface = pointerSurfaceRef.current;
        if (!surface) return null;
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const surfaceRect = surface.getBoundingClientRect();
        const baseRect = baseCanvasRef.current?.getBoundingClientRect() || surfaceRect;
        const scaleX = Math.max(baseRect.width, 1) / canvas.width;
        const scaleY = Math.max(baseRect.height, 1) / canvas.height;
        // Inverse of the shared pan/zoom view transform. Map into the actual
        // image box so brush, shape, text, and selection coordinates remain
        // correct at every zoom level and when the image is not centered.
        const x = (e.clientX - baseRect.left) / scaleX;
        const y = (e.clientY - baseRect.top) / scaleY;
        return { x, y, imageWidth: canvas.width, imageHeight: canvas.height };
    };

    const releasePointer = (e: React.PointerEvent) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        if (panStartRef.current?.pointerId === e.pointerId) {
            panStartRef.current = null;
            setIsPanning(false);
        }
        const target = e.currentTarget as HTMLElement;
        if (target.hasPointerCapture(e.pointerId)) {
            target.releasePointerCapture(e.pointerId);
        }
        activePointerIdRef.current = null;
    };

    const beginPan = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!e.isPrimary) return;
        if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        activePointerIdRef.current = e.pointerId;
        panStartRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
        setIsPanning(true);
    };

    const handleWorkspacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        // Pan from anywhere on the stage, including the empty area around it.
        if (activeTool === 'move' || isSpacePressed || e.button === 1) beginPan(e);
    };

    // Pointer handlers keep mouse, pen, and touch on the same interaction
    // path. Capture means a stroke continues outside the canvas and cannot
    // become a native image/thumbnail drag or a text selection.
    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!e.isPrimary) return;
        const wantsPan = activeTool === 'move' || isSpacePressed || e.button === 1;
        if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
        e.preventDefault();
        e.stopPropagation();
        if (wantsPan) {
            beginPan(e);
            return;
        }
        e.currentTarget.focus({ preventScroll: true });
        e.currentTarget.setPointerCapture(e.pointerId);
        activePointerIdRef.current = e.pointerId;
        handlePointerDownOnSurface(e);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        const start = panStartRef.current;
        if (start?.pointerId === e.pointerId) {
            setPan({ x: start.panX + e.clientX - start.x, y: start.panY + e.clientY - start.y });
            return;
        }
        handlePointerMoveOnSurface(e);
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        e.preventDefault();
        finishPointerInteraction();
        releasePointer(e);
    };

    const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        finishPointerInteraction();
        releasePointer(e);
    };

    const handlePointerDownOnSurface = (e: React.PointerEvent) => {
        const coords = getImageCoords(e);
        if (!coords) return;

        const { x, y, imageWidth, imageHeight } = coords;
        const xPercent = (x / imageWidth) * 100;
        const yPercent = (y / imageHeight) * 100;

        // Clicking empty canvas deselects any selected text
        setSelectedTextId(null);

        // Text tool
        if (activeTool === 'text') {
            const newText: TextLayer = {
                id: generateId(),
                content: 'Text',
                x,
                y,
                fontSize: 24,
                color: brushColor,
                fontFamily: 'Arial'
            };
            setTextLayers(prev => [...prev, newText]);
            setEditingTextId(newText.id);
            setSelectedTextId(newText.id);
            pushHistory();
            return;
        }

        // Brush/Eraser
        if (activeTool === 'brush' || activeTool === 'eraser') {
            setCurrentStroke({
                id: generateId(),
                tool: activeTool,
                points: [{ x, y }],
                color: brushColor,
                size: brushSize
            });
            return;
        }

        // Shape tools
        if (['rectangle', 'circle', 'line', 'arrow'].includes(activeTool)) {
            setDrawingShape({
                id: generateId(),
                type: activeTool as ShapeLayer['type'],
                x1: x,
                y1: y,
                x2: x,
                y2: y,
                strokeColor,
                fillColor,
                strokeWidth: brushSize,
                filled: fillShapes
            });
            return;
        }

        // Eyedropper
        if (activeTool === 'eyedropper') {
            const canvas = document.createElement('canvas');
            const img = imageRef.current;
            if (img) {
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0);
                    const base = baseCanvasRef.current;
                    const displayWidth = base ? base.width : img.naturalWidth;
                    const displayHeight = base ? base.height : img.naturalHeight;
                    const scaleX = img.naturalWidth / displayWidth;
                    const scaleY = img.naturalHeight / displayHeight;
                    const pixel = ctx.getImageData(x * scaleX, y * scaleY, 1, 1).data;
                    const hex = '#' + [pixel[0], pixel[1], pixel[2]].map(c => c.toString(16).padStart(2, '0')).join('');
                    setBrushColor(hex);
                    setStrokeColor(hex);
                }
            }
            return;
        }

        // Selection tools
        if (activeTool === 'rect-select') {
            setIsDrawingSelection(true);
            setSelection({ type: 'rect', x1: xPercent, y1: yPercent, x2: xPercent, y2: yPercent });
        } else if (activeTool === 'lasso') {
            setIsDrawingSelection(true);
            setSelectionPoints([{ x: xPercent, y: yPercent }]);
        }
    };

    const handlePointerMoveOnSurface = (e: React.PointerEvent) => {
        const coords = getImageCoords(e);
        if (!coords) return;

        const { x, y, imageWidth, imageHeight } = coords;
        const xPercent = (x / imageWidth) * 100;
        const yPercent = (y / imageHeight) * 100;

        // Text drag
        if (draggingTextId) {
            const id = draggingTextId;
            const off = dragOffsetRef.current;
            setTextLayers(prev => prev.map(t => t.id === id ? { ...t, x: x - off.x, y: y - off.y } : t));
            return;
        }

        // Drawing
        if (currentStroke) {
            setCurrentStroke(prev => prev ? {
                ...prev,
                points: [...prev.points, { x, y }]
            } : null);
            return;
        }

        // Shape drawing
        if (drawingShape) {
            setDrawingShape(prev => prev ? { ...prev, x2: x, y2: y } : null);
            return;
        }

        // Selection
        if (isDrawingSelection) {
            if (activeTool === 'rect-select' && selection?.type === 'rect') {
                setSelection(prev => prev ? { ...prev, x2: xPercent, y2: yPercent } : null);
            } else if (activeTool === 'lasso') {
                setSelectionPoints(prev => [...prev, { x: xPercent, y: yPercent }]);
            }
        }
    };

    const finishPointerInteraction = () => {
        // Finish text drag
        if (draggingTextId) {
            setDraggingTextId(null);
            pushHistory();
        }
        // Finish stroke. For eraser: rasterize any shapes/text the stroke
        // passed over onto the canvas as pixels, drop them from their
        // state arrays, and then append the eraser stroke so the render
        // effect cuts through the now-flattened pixels. This gives partial
        // erase instead of deleting whole shapes.
        if (currentStroke && currentStroke.points.length > 1) {
            if (currentStroke.tool === 'eraser') {
                const pts = currentStroke.points;
                const r = currentStroke.size / 2;
                const hitsText = (text: TextLayer) => {
                    const w = Math.max(text.fontSize * 0.6 * Math.max(text.content.length, 1), text.fontSize);
                    const h = text.fontSize * 1.3;
                    const x1 = text.x - r, y1 = text.y - r;
                    const x2 = text.x + w + r, y2 = text.y + h + r;
                    return pts.some(p => p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2);
                };
                const hitsShape = (s: ShapeLayer) => {
                    const minX = Math.min(s.x1, s.x2) - r;
                    const maxX = Math.max(s.x1, s.x2) + r;
                    const minY = Math.min(s.y1, s.y2) - r;
                    const maxY = Math.max(s.y1, s.y2) + r;
                    return pts.some(p => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
                };
                const textsHit = textLayers.filter(hitsText);
                const shapesHit = shapes.filter(hitsShape);
                if (textsHit.length || shapesHit.length) {
                    const canvas = canvasRef.current;
                    if (canvas && canvas.width > 0 && canvas.height > 0) {
                        // Draw onto a temp canvas that already contains the
                        // existing baked layer, then export as the new baked
                        // layer. The stroke-render effect will composite it.
                        const tmp = document.createElement('canvas');
                        tmp.width = canvas.width;
                        tmp.height = canvas.height;
                        const ctx = tmp.getContext('2d');
                        if (ctx) {
                            if (bakedImgRef.current) ctx.drawImage(bakedImgRef.current, 0, 0);
                            ctx.globalCompositeOperation = 'source-over';
                            shapesHit.forEach(s => {
                                ctx.strokeStyle = s.strokeColor;
                                ctx.fillStyle = s.fillColor;
                                ctx.lineWidth = s.strokeWidth;
                                const minX = Math.min(s.x1, s.x2);
                                const minY = Math.min(s.y1, s.y2);
                                const w = Math.abs(s.x2 - s.x1);
                                const h = Math.abs(s.y2 - s.y1);
                                if (s.type === 'rectangle') {
                                    if (s.filled) ctx.fillRect(minX, minY, w, h);
                                    ctx.strokeRect(minX, minY, w, h);
                                } else if (s.type === 'circle') {
                                    const cx = (s.x1 + s.x2) / 2;
                                    const cy = (s.y1 + s.y2) / 2;
                                    ctx.beginPath();
                                    ctx.ellipse(cx, cy, w / 2, h / 2, 0, 0, Math.PI * 2);
                                    if (s.filled) ctx.fill();
                                    ctx.stroke();
                                } else if (s.type === 'line' || s.type === 'arrow') {
                                    ctx.beginPath();
                                    ctx.moveTo(s.x1, s.y1);
                                    ctx.lineTo(s.x2, s.y2);
                                    ctx.stroke();
                                    if (s.type === 'arrow') {
                                        const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
                                        const head = Math.max(8, s.strokeWidth * 3);
                                        ctx.beginPath();
                                        ctx.moveTo(s.x2, s.y2);
                                        ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 6), s.y2 - head * Math.sin(angle - Math.PI / 6));
                                        ctx.moveTo(s.x2, s.y2);
                                        ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 6), s.y2 - head * Math.sin(angle + Math.PI / 6));
                                        ctx.stroke();
                                    }
                                }
                            });
                            textsHit.forEach(t => {
                                ctx.fillStyle = t.color;
                                ctx.font = `${t.fontSize}px ${t.fontFamily}`;
                                ctx.textBaseline = 'top';
                                ctx.fillText(t.content, t.x, t.y);
                            });
                            setBakedLayer(tmp.toDataURL('image/png'));
                        }
                    }
                    const shapeIds = new Set(shapesHit.map(s => s.id));
                    const textIds = new Set(textsHit.map(t => t.id));
                    if (shapeIds.size) setShapes(prev => prev.filter(s => !shapeIds.has(s.id)));
                    if (textIds.size) setTextLayers(prev => prev.filter(t => !textIds.has(t.id)));
                }
            }
            setStrokes(prev => [...prev, currentStroke]);
            pushHistory();
        }
        setCurrentStroke(null);

        // Finish shape
        if (drawingShape) {
            setShapes(prev => [...prev, drawingShape]);
            pushHistory();
        }
        setDrawingShape(null);

        // Finish selection
        if (isDrawingSelection) {
            setIsDrawingSelection(false);
            if (activeTool === 'lasso' && selectionPoints.length > 2) {
                setSelection({ type: 'lasso', points: selectionPoints });
            }
        }
    };

    // Export image
    const exportImage = useCallback(() => {
        const img = imageRef.current;
        if (!img) return null;

        const exportCanvas = exportCanvasRef.current;
        if (!exportCanvas) return null;
        exportCanvas.width = img.naturalWidth;
        exportCanvas.height = img.naturalHeight;
        const ctx = exportCanvas.getContext('2d');
        if (!ctx) return null;

        const displayW = displaySizeRef.current?.width || img.naturalWidth;
        const displayH = displaySizeRef.current?.height || img.naturalHeight;
        const scaleX = img.naturalWidth / displayW;
        const scaleY = img.naturalHeight / displayH;

        // Build adjusted base image at full resolution
        const adjustedCanvas = document.createElement('canvas');
        adjustedCanvas.width = img.naturalWidth;
        adjustedCanvas.height = img.naturalHeight;
        const srcCtx = adjustedCanvas.getContext('2d');
        if (srcCtx) {
            srcCtx.filter = `blur(${adjustments.blur}px)`;
            srcCtx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight);
            srcCtx.filter = 'none';
            const srcData = srcCtx.getImageData(0, 0, img.naturalWidth, img.naturalHeight);
            const outData = applyAdjustmentsToImageData(srcData, adjustments);
            srcCtx.putImageData(outData, 0, 0);
        }

        // Draw base image with rotation / flip
        ctx.save();
        ctx.translate(exportCanvas.width / 2, exportCanvas.height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
        ctx.drawImage(adjustedCanvas, -img.naturalWidth / 2, -img.naturalHeight / 2);
        ctx.restore();

        // Draw shapes
        shapes.forEach(shape => {
            ctx.strokeStyle = shape.strokeColor;
            ctx.fillStyle = shape.fillColor;
            ctx.lineWidth = shape.strokeWidth * scaleX;

            const x1 = shape.x1 * scaleX;
            const y1 = shape.y1 * scaleY;
            const x2 = shape.x2 * scaleX;
            const y2 = shape.y2 * scaleY;

            ctx.beginPath();
            if (shape.type === 'rectangle') {
                if (shape.filled) ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
                ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
            } else if (shape.type === 'circle') {
                const rx = Math.abs(x2 - x1) / 2;
                const ry = Math.abs(y2 - y1) / 2;
                const cx = (x1 + x2) / 2;
                const cy = (y1 + y2) / 2;
                ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
                if (shape.filled) ctx.fill();
                ctx.stroke();
            } else if (shape.type === 'line' || shape.type === 'arrow') {
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.stroke();
                if (shape.type === 'arrow') {
                    const angle = Math.atan2(y2 - y1, x2 - x1);
                    const headLen = 20 * scaleX;
                    ctx.moveTo(x2, y2);
                    ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
                    ctx.moveTo(x2, y2);
                    ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
                    ctx.stroke();
                }
            }
        });

        // Draw strokes
        strokes.forEach(stroke => {
            if (stroke.points.length < 2) return;
            ctx.beginPath();
            ctx.strokeStyle = stroke.color;
            ctx.lineWidth = stroke.size * scaleX;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';

            ctx.moveTo(stroke.points[0].x * scaleX, stroke.points[0].y * scaleY);
            stroke.points.slice(1).forEach(p => ctx.lineTo(p.x * scaleX, p.y * scaleY));
            ctx.stroke();
        });

        ctx.globalCompositeOperation = 'source-over';

        // Draw text
        textLayers.forEach(text => {
            ctx.font = `${text.fontSize * scaleX}px ${text.fontFamily}`;
            ctx.fillStyle = text.color;
            ctx.fillText(text.content, text.x * scaleX, text.y * scaleY);
        });

        // Add vignette
        if (adjustments.vignette > 0) {
            const gradient = ctx.createRadialGradient(
                exportCanvas.width / 2, exportCanvas.height / 2, 0,
                exportCanvas.width / 2, exportCanvas.height / 2, Math.max(exportCanvas.width, exportCanvas.height) / 2
            );
            gradient.addColorStop(0.5, 'rgba(0,0,0,0)');
            gradient.addColorStop(1, `rgba(0,0,0,${adjustments.vignette / 100})`);
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
        }

        return exportCanvas.toDataURL('image/png');
    }, [adjustments, rotation, flipH, flipV, shapes, strokes, textLayers]);

    // Handle save
    const handleSave = () => {
        const dataUrl = exportImage();
        if (dataUrl) {
            onSave?.({ adjustments, textLayers, dataUrl });
        }
    };

    // Download image
    const downloadImage = () => {
        const dataUrl = exportImage();
        if (dataUrl) {
            const link = document.createElement('a');
            link.download = 'edited-image.png';
            link.href = dataUrl;
            link.click();
        }
    };

    // Reset adjustments
    const resetAdjustments = () => {
        setAdjustments(defaultAdjustments);
        setRotation(0);
        setFlipH(false);
        setFlipV(false);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        pushHistory();
    };

    if (!imageSrc) {
        return (
            <div className={`flex items-center justify-center h-full bg-gray-900 ${className}`}>
                <div className="text-center text-gray-500">
                    <Camera size={48} className="mx-auto mb-4" />
                    <p>No image selected</p>
                </div>
            </div>
        );
    }

    return (
        <div className={`flex flex-col h-full min-h-0 overflow-hidden bg-gray-900 text-white ${className}`}>
            {/* Off-screen export target. It must be mounted for Save/Export. */}
            <canvas ref={exportCanvasRef} style={{ display: 'none' }} aria-hidden="true" />
            {/* Header */}
            {showHeader && (
                <div className="flex items-center justify-between px-4 py-2 border-b border-gray-700 bg-gray-800">
                    <h3 className="font-semibold flex items-center gap-2">
                        <Camera size={18} /> {title}
                    </h3>
                    <div className="flex items-center gap-2">
                        <button onClick={undo} disabled={!canUndo} className="p-2 rounded hover:bg-gray-700 disabled:opacity-50" title="Undo">
                            <Undo size={18} />
                        </button>
                        <button onClick={redo} disabled={!canRedo} className="p-2 rounded hover:bg-gray-700 disabled:opacity-50" title="Redo">
                            <Redo size={18} />
                        </button>
                        <div className="border-l border-gray-600 h-6 mx-2" />
                        <button onClick={() => setRotation(r => (r + 90) % 360)} className="p-2 rounded hover:bg-gray-700" title="Rotate 90°">
                            <RotateCw size={18} />
                        </button>
                        <button onClick={() => setFlipH(f => !f)} className={`p-2 rounded hover:bg-gray-700 ${flipH ? 'bg-blue-600' : ''}`} title="Flip Horizontal">
                            <FlipHorizontal size={18} />
                        </button>
                        <button onClick={() => setFlipV(f => !f)} className={`p-2 rounded hover:bg-gray-700 ${flipV ? 'bg-blue-600' : ''}`} title="Flip Vertical">
                            <FlipVertical size={18} />
                        </button>
                        <div className="border-l border-gray-600 h-6 mx-2" />
                        <button onClick={() => setZoom(z => Math.max(0.25, Math.round((z - 0.25) * 100) / 100))} className="p-2 rounded hover:bg-gray-700" title="Zoom out (-)">
                            <ZoomOut size={18} />
                        </button>
                        <button onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="px-1 text-xs tabular-nums min-w-12 hover:bg-gray-700 rounded" title="Fit image / reset pan (0)">
                            {Math.round(zoom * 100)}%
                        </button>
                        <button onClick={() => setZoom(z => Math.min(8, Math.round((z + 0.25) * 100) / 100))} className="p-2 rounded hover:bg-gray-700" title="Zoom in (+)">
                            <ZoomIn size={18} />
                        </button>
                        <div className="border-l border-gray-600 h-6 mx-2" />
                        <button onClick={downloadImage} className="px-3 py-1 bg-gray-700 rounded text-sm hover:bg-gray-600 flex items-center gap-1">
                            <Download size={14} /> Export
                        </button>
                        {onSave && (
                            <button onClick={handleSave} className="px-3 py-1 bg-blue-600 rounded text-sm hover:bg-blue-700 flex items-center gap-1">
                                <Save size={14} /> Save
                            </button>
                        )}
                        {onClose && (
                            <button onClick={onClose} className="p-2 rounded hover:bg-gray-700">
                                <X size={18} />
                            </button>
                        )}
                    </div>
                </div>
            )}

            <div className="flex-1 flex min-h-0 overflow-hidden">
                {/* Toolbar */}
                <div className="w-14 border-r border-gray-700 flex flex-col items-center py-2 gap-1 bg-gray-800 overflow-y-auto">
                    <ToolButton active={activeTool === 'select'} onClick={() => setActiveTool('select')} title="Select">
                        <CursorIcon />
                    </ToolButton>
                    <ToolButton active={activeTool === 'move'} onClick={() => setActiveTool('move')} title="Pan canvas (Space-drag or middle-drag)">
                        <Move size={20} />
                    </ToolButton>

                    <div className="border-t border-gray-600 w-full my-1" />

                    <ToolButton active={activeTool === 'rect-select'} onClick={() => setActiveTool('rect-select')} title="Rectangle Select">
                        <RectSelectIcon />
                    </ToolButton>
                    <ToolButton active={activeTool === 'lasso'} onClick={() => setActiveTool('lasso')} title="Lasso Select">
                        <LassoIcon />
                    </ToolButton>

                    <div className="border-t border-gray-600 w-full my-1" />

                    <ToolButton active={activeTool === 'brush'} onClick={() => setActiveTool('brush')} title="Brush">
                        <Brush size={20} />
                    </ToolButton>
                    <ToolButton active={activeTool === 'eraser'} onClick={() => setActiveTool('eraser')} title="Eraser">
                        <Eraser size={20} />
                    </ToolButton>
                    <ToolButton active={activeTool === 'eyedropper'} onClick={() => setActiveTool('eyedropper')} title="Eyedropper">
                        <Pipette size={20} />
                    </ToolButton>

                    <div className="border-t border-gray-600 w-full my-1" />

                    <ToolButton active={activeTool === 'rectangle'} onClick={() => setActiveTool('rectangle')} title="Rectangle">
                        <Square size={20} />
                    </ToolButton>
                    <ToolButton active={activeTool === 'circle'} onClick={() => setActiveTool('circle')} title="Circle">
                        <Circle size={20} />
                    </ToolButton>
                    <ToolButton active={activeTool === 'line'} onClick={() => setActiveTool('line')} title="Line">
                        <Minus size={20} />
                    </ToolButton>
                    <ToolButton active={activeTool === 'arrow'} onClick={() => setActiveTool('arrow')} title="Arrow">
                        <ArrowRight size={20} />
                    </ToolButton>

                    <div className="border-t border-gray-600 w-full my-1" />

                    <ToolButton active={activeTool === 'text'} onClick={() => setActiveTool('text')} title="Text Tool">
                        <Type size={20} />
                    </ToolButton>
                    <ToolButton active={activeTool === 'crop'} onClick={() => setActiveTool('crop')} title="Crop">
                        <Crop size={20} />
                    </ToolButton>
                </div>

                {/* Tool Options Bar */}
                {(activeTool === 'brush' || activeTool === 'eraser' || ['rectangle', 'circle', 'line', 'arrow'].includes(activeTool)) && (
                    <div className="absolute top-[52px] left-14 right-72 h-10 bg-gray-800 border-b border-gray-700 flex items-center gap-4 px-4 z-10">
                        <div className="flex items-center gap-2">
                            <span className="text-xs">Size:</span>
                            <input
                                type="range"
                                min={1}
                                max={50}
                                value={brushSize}
                                onChange={(e) => setBrushSize(Number(e.target.value))}
                                className="w-24"
                            />
                            <span className="text-xs w-6">{brushSize}</span>
                        </div>
                        {activeTool !== 'eraser' && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs">Color:</span>
                                <input
                                    type="color"
                                    value={activeTool === 'brush' ? brushColor : strokeColor}
                                    onChange={(e) => activeTool === 'brush' ? setBrushColor(e.target.value) : setStrokeColor(e.target.value)}
                                    className="w-8 h-6 rounded cursor-pointer"
                                />
                            </div>
                        )}
                        {['rectangle', 'circle'].includes(activeTool) && (
                            <>
                                <div className="flex items-center gap-2">
                                    <span className="text-xs">Fill:</span>
                                    <input type="checkbox" checked={fillShapes} onChange={(e) => setFillShapes(e.target.checked)} />
                                    {fillShapes && (
                                        <input
                                            type="color"
                                            value={fillColor}
                                            onChange={(e) => setFillColor(e.target.value)}
                                            className="w-8 h-6 rounded cursor-pointer"
                                        />
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                )}

                {/* Text properties popover — floats just above the selected text */}

                {/* Canvas Area */}
                <div
                    ref={containerRef}
                    className="flex-1 min-w-0 min-h-0 flex items-center justify-center p-4 overflow-hidden relative bg-gray-800/50"
                    onDragStart={(e) => e.preventDefault()}
                    onPointerDown={handleWorkspacePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerCancel}
                    onLostPointerCapture={handlePointerCancel}
                    onContextMenu={(e) => {
                        if (activePointerIdRef.current !== null) e.preventDefault();
                    }}
                    style={{
                        padding: 24,
                        cursor: activeTool === 'move' || isSpacePressed ? (isPanning ? 'grabbing' : 'grab') :
                            activeTool === 'text' ? 'text' :
                            activeTool === 'lasso' ? 'crosshair' :
                            activeTool === 'brush' || activeTool === 'eraser' ? 'crosshair' :
                            activeTool === 'eyedropper' ? 'crosshair' :
                            ['rectangle', 'circle', 'line', 'arrow'].includes(activeTool) ? 'crosshair' :
                            'default'
                    }}
                >
                    <div
                        className="relative shrink-0"
                        data-testid="image-canvas-stage"
                        style={{
                            width: displaySize.width || undefined,
                            height: displaySize.height || undefined,
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                            transformOrigin: 'center center',
                        }}
                    >
                        <img
                            ref={imageRef}
                            src={imageSrc}
                            alt="Editing source"
                            aria-hidden="true"
                            // Vixynt's Tailwind scan does not include npcts,
                            // so `hidden` would not actually hide this image.
                            style={{ display: 'none' }}
                            draggable={false}
                            onDragStart={(e) => e.preventDefault()}
                            onLoad={() => {
                                setCanvasSizeTick(t => t + 1);
                                setImageLoadTick(t => t + 1);
                            }}
                        />
                        <canvas
                            ref={baseCanvasRef}
                            className="block w-full h-full select-none"
                            draggable={false}
                            onDragStart={(e) => e.preventDefault()}
                            style={{ ...calculateImageStyle(), pointerEvents: 'none' }}
                        />

                        {/* Drawing Canvas */}
                        <div
                            ref={pointerSurfaceRef}
                            role="application"
                            aria-label="Image editing canvas"
                            tabIndex={0}
                            className="absolute inset-0 z-[5] outline-none"
                            style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitUserDrag: 'none' } as React.CSSProperties}
                            onPointerDown={handlePointerDown}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerUp}
                            onPointerCancel={handlePointerCancel}
                            onLostPointerCapture={handlePointerCancel}
                            onDragStart={(e) => e.preventDefault()}
                        >
                        {isPanning && <div className="absolute inset-0 z-20" />}
                        <canvas
                            ref={canvasRef}
                            className="absolute top-0 left-0 pointer-events-none"
                            draggable={false}
                            style={{ width: '100%', height: '100%' }}
                        />
                        </div>

                        {/* Shapes */}
                        <svg className="absolute inset-0 pointer-events-none" style={{ width: '100%', height: '100%' }}>
                            {[...shapes, drawingShape].filter(Boolean).map(shape => {
                                if (!shape) return null;
                                const img = imageRef.current;
                                if (!img) return null;
                                const { x1, y1, x2, y2 } = shape;

                                if (shape.type === 'rectangle') {
                                    return (
                                        <rect
                                            key={shape.id}
                                            x={Math.min(x1, x2)}
                                            y={Math.min(y1, y2)}
                                            width={Math.abs(x2 - x1)}
                                            height={Math.abs(y2 - y1)}
                                            stroke={shape.strokeColor}
                                            strokeWidth={shape.strokeWidth}
                                            fill={shape.filled ? shape.fillColor : 'none'}
                                        />
                                    );
                                }
                                if (shape.type === 'circle') {
                                    return (
                                        <ellipse
                                            key={shape.id}
                                            cx={(x1 + x2) / 2}
                                            cy={(y1 + y2) / 2}
                                            rx={Math.abs(x2 - x1) / 2}
                                            ry={Math.abs(y2 - y1) / 2}
                                            stroke={shape.strokeColor}
                                            strokeWidth={shape.strokeWidth}
                                            fill={shape.filled ? shape.fillColor : 'none'}
                                        />
                                    );
                                }
                                if (shape.type === 'line') {
                                    return (
                                        <line
                                            key={shape.id}
                                            x1={x1} y1={y1} x2={x2} y2={y2}
                                            stroke={shape.strokeColor}
                                            strokeWidth={shape.strokeWidth}
                                        />
                                    );
                                }
                                if (shape.type === 'arrow') {
                                    const angle = Math.atan2(y2 - y1, x2 - x1);
                                    const headLen = 15;
                                    return (
                                        <g key={shape.id}>
                                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={shape.strokeColor} strokeWidth={shape.strokeWidth} />
                                            <line
                                                x1={x2} y1={y2}
                                                x2={x2 - headLen * Math.cos(angle - Math.PI / 6)}
                                                y2={y2 - headLen * Math.sin(angle - Math.PI / 6)}
                                                stroke={shape.strokeColor} strokeWidth={shape.strokeWidth}
                                            />
                                            <line
                                                x1={x2} y1={y2}
                                                x2={x2 - headLen * Math.cos(angle + Math.PI / 6)}
                                                y2={y2 - headLen * Math.sin(angle + Math.PI / 6)}
                                                stroke={shape.strokeColor} strokeWidth={shape.strokeWidth}
                                            />
                                        </g>
                                    );
                                }
                                return null;
                            })}
                        </svg>

                        {/* Selection Overlays */}
                        {selection?.type === 'rect' && (
                            <div
                                className="absolute border-2 border-dashed border-blue-400 pointer-events-none"
                                style={{
                                    left: `${Math.min(selection.x1 || 0, selection.x2 || 0)}%`,
                                    top: `${Math.min(selection.y1 || 0, selection.y2 || 0)}%`,
                                    width: `${Math.abs((selection.x2 || 0) - (selection.x1 || 0))}%`,
                                    height: `${Math.abs((selection.y2 || 0) - (selection.y1 || 0))}%`
                                }}
                            />
                        )}

                        {selection?.type === 'lasso' && selection.points && (
                            <svg className="absolute inset-0 pointer-events-none w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                                <polygon
                                    points={selection.points.map(p => `${p.x},${p.y}`).join(' ')}
                                    fill="rgba(59, 130, 246, 0.1)"
                                    stroke="rgb(59, 130, 246)"
                                    strokeWidth="0.5"
                                    strokeDasharray="1,1"
                                    vectorEffect="non-scaling-stroke"
                                />
                            </svg>
                        )}

                        {/* Text Layers */}
                        {textLayers.map(text => {
                            const isSelected = selectedTextId === text.id || editingTextId === text.id;
                            return (
                            <div
                                key={text.id}
                                className={`absolute select-none ${activeTool === 'text' ? 'cursor-text' : 'cursor-move'}`}
                                style={{
                                    left: text.x,
                                    top: text.y,
                                    fontSize: text.fontSize,
                                    color: text.color,
                                    fontFamily: text.fontFamily,
                                    zIndex: 10,
                                    padding: '2px 4px',
                                    outline: isSelected ? '1px dashed rgba(96,165,250,0.8)' : 'none',
                                    outlineOffset: '2px',
                                }}
                                onPointerDown={(e) => {
                                    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.currentTarget.setPointerCapture(e.pointerId);
                                    activePointerIdRef.current = e.pointerId;
                                    setSelectedTextId(text.id);
                                    if (editingTextId === text.id) return;
                                    const coords = getImageCoords(e);
                                    if (coords) {
                                        dragOffsetRef.current = { x: coords.x - text.x, y: coords.y - text.y };
                                    }
                                    setDraggingTextId(text.id);
                                }}
                                onPointerMove={handlePointerMove}
                                onPointerUp={handlePointerUp}
                                onPointerCancel={handlePointerCancel}
                                onLostPointerCapture={handlePointerCancel}
                                onDoubleClick={(e) => { e.stopPropagation(); setEditingTextId(text.id); }}
                            >
                                {isSelected && (
                                    <>
                                        <button
                                            onPointerDown={(e) => { e.stopPropagation(); }}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setTextLayers(prev => prev.filter(t => t.id !== text.id));
                                                setSelectedTextId(null);
                                                setEditingTextId(null);
                                                pushHistory();
                                            }}
                                            className="absolute -top-3 -left-3 w-5 h-5 rounded-full bg-red-500 hover:bg-red-400 text-white flex items-center justify-center shadow"
                                            title="Delete text"
                                            style={{ zIndex: 11 }}
                                        >
                                            <X size={12} />
                                        </button>
                                        {/* Floating properties popover — above the text, compact */}
                                        <div
                                            onPointerDown={(e) => e.stopPropagation()}
                                            className="absolute flex items-center gap-2 px-2 py-1 rounded-md bg-gray-900/95 border border-gray-700 shadow-lg text-xs whitespace-nowrap"
                                            style={{ bottom: 'calc(100% + 10px)', left: 0, zIndex: 12 }}
                                        >
                                            <select
                                                value={text.fontFamily}
                                                onChange={(e) => setTextLayers(prev => prev.map(x => x.id === text.id ? { ...x, fontFamily: e.target.value } : x))}
                                                onBlur={pushHistory}
                                                className="bg-gray-800 border border-gray-700 rounded px-1 py-0.5 text-xs"
                                            >
                                                {['Arial','Helvetica','Georgia','Times New Roman','Courier New','Verdana','Impact','Comic Sans MS','Trebuchet MS','Palatino'].map(f => (
                                                    <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
                                                ))}
                                            </select>
                                            <input
                                                type="number"
                                                min={6}
                                                max={512}
                                                value={text.fontSize}
                                                onChange={(e) => setTextLayers(prev => prev.map(x => x.id === text.id ? { ...x, fontSize: Math.max(6, Math.min(512, parseInt(e.target.value) || text.fontSize)) } : x))}
                                                onBlur={pushHistory}
                                                className="w-12 bg-gray-800 border border-gray-700 rounded px-1 py-0.5 text-xs"
                                                title="Size"
                                            />
                                            <input
                                                type="color"
                                                value={text.color}
                                                onChange={(e) => setTextLayers(prev => prev.map(x => x.id === text.id ? { ...x, color: e.target.value } : x))}
                                                onBlur={pushHistory}
                                                className="w-6 h-6 rounded cursor-pointer"
                                                title="Color"
                                            />
                                            <button
                                                onClick={() => setEditingTextId(text.id)}
                                                className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500"
                                                title="Edit text"
                                            >Edit</button>
                                        </div>
                                    </>
                                )}
                                {editingTextId === text.id ? (
                                    <input
                                        type="text"
                                        value={text.content}
                                        onChange={(e) => setTextLayers(prev =>
                                            prev.map(t => t.id === text.id ? { ...t, content: e.target.value } : t)
                                        )}
                                        onBlur={() => { setEditingTextId(null); pushHistory(); }}
                                        onKeyDown={(e) => { if (e.key === 'Enter') { setEditingTextId(null); pushHistory(); } }}
                                        autoFocus
                                        className="bg-transparent border-none outline-none px-0"
                                        style={{
                                            fontSize: text.fontSize,
                                            color: text.color,
                                            fontFamily: text.fontFamily
                                        }}
                                    />
                                ) : (
                                    <span className="px-0">{text.content}</span>
                                )}
                            </div>
                        );
                        })}

                        {/* Vignette Effect */}
                        {adjustments.vignette > 0 && (
                            <div
                                className="absolute inset-0 pointer-events-none"
                                style={{
                                    boxShadow: `inset 0 0 ${adjustments.vignette * 2.5}px ${adjustments.vignette * 1.5}px rgba(0,0,0,0.9)`
                                }}
                            />
                        )}

                        {/* Generative fill in-progress overlay */}
                        {isFilling && (
                            <div className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center text-white gap-2 pointer-events-none">
                                <RefreshCw size={40} className="animate-spin text-blue-300" />
                                <div className="text-sm font-medium">Generating fill…</div>
                                <div className="text-[10px] text-gray-300">Inpainting selected region with {fillProvider}</div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right Panel */}
                <div className="w-72 border-l border-gray-700 bg-gray-800 flex flex-col overflow-hidden">
                    {/* Panel Tabs */}
                    <div className="flex border-b border-gray-700">
                        <button
                            onClick={() => setActivePanel('adjustments')}
                            className={`flex-1 px-3 py-2 text-sm ${activePanel === 'adjustments' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-700/50'}`}
                        >
                            Adjust
                        </button>
                        <button
                            onClick={() => setActivePanel('filters')}
                            className={`flex-1 px-3 py-2 text-sm ${activePanel === 'filters' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-700/50'}`}
                        >
                            Filters
                        </button>
                        <button
                            onClick={() => setActivePanel('hsl')}
                            className={`flex-1 px-3 py-2 text-sm ${activePanel === 'hsl' ? 'bg-gray-700 text-white' : 'text-gray-400 hover:bg-gray-700/50'}`}
                        >
                            HSL
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3 space-y-4">
                        {activePanel === 'adjustments' && (
                            <>
                                <details open>
                                    <summary className="font-semibold text-sm cursor-pointer mb-2">Light</summary>
                                    <div className="space-y-2">
                                        <SliderControl label="Exposure" value={adjustments.exposure} min={-100} max={100} onChange={(v) => handleAdjustmentChange('exposure', v)} onCommit={pushHistory} />
                                        <SliderControl label="Contrast" value={adjustments.contrast} min={-100} max={100} onChange={(v) => handleAdjustmentChange('contrast', v)} onCommit={pushHistory} />
                                        <SliderControl label="Highlights" value={adjustments.highlights} min={-100} max={100} onChange={(v) => handleAdjustmentChange('highlights', v)} onCommit={pushHistory} />
                                        <SliderControl label="Shadows" value={adjustments.shadows} min={-100} max={100} onChange={(v) => handleAdjustmentChange('shadows', v)} onCommit={pushHistory} />
                                        <SliderControl label="Whites" value={adjustments.whites} min={-100} max={100} onChange={(v) => handleAdjustmentChange('whites', v)} onCommit={pushHistory} />
                                        <SliderControl label="Blacks" value={adjustments.blacks} min={-100} max={100} onChange={(v) => handleAdjustmentChange('blacks', v)} onCommit={pushHistory} />
                                    </div>
                                </details>

                                <details open>
                                    <summary className="font-semibold text-sm cursor-pointer mb-2">Color</summary>
                                    <div className="space-y-2">
                                        <SliderControl label="Saturation" value={adjustments.saturation} min={0} max={200} onChange={(v) => handleAdjustmentChange('saturation', v)} onCommit={pushHistory} />
                                        <SliderControl label="Vibrance" value={adjustments.vibrance} min={-100} max={100} onChange={(v) => handleAdjustmentChange('vibrance', v)} onCommit={pushHistory} />
                                        <SliderControl label="Warmth" value={adjustments.warmth} min={-100} max={100} onChange={(v) => handleAdjustmentChange('warmth', v)} onCommit={pushHistory} />
                                        <SliderControl label="Tint" value={adjustments.tint} min={-100} max={100} onChange={(v) => handleAdjustmentChange('tint', v)} onCommit={pushHistory} />
                                    </div>
                                </details>

                                <details open>
                                    <summary className="font-semibold text-sm cursor-pointer mb-2">Effects</summary>
                                    <div className="space-y-2">
                                        <SliderControl label="Clarity" value={adjustments.clarity} min={-100} max={100} onChange={(v) => handleAdjustmentChange('clarity', v)} onCommit={pushHistory} />
                                        <SliderControl label="Sharpness" value={adjustments.sharpness} min={0} max={100} onChange={(v) => handleAdjustmentChange('sharpness', v)} onCommit={pushHistory} />
                                        <SliderControl label="Vignette" value={adjustments.vignette} min={0} max={100} onChange={(v) => handleAdjustmentChange('vignette', v)} onCommit={pushHistory} />
                                        <SliderControl label="Grain" value={adjustments.grain} min={0} max={100} onChange={(v) => handleAdjustmentChange('grain', v)} onCommit={pushHistory} />
                                        <SliderControl label="Blur" value={adjustments.blur} min={0} max={20} onChange={(v) => handleAdjustmentChange('blur', v)} onCommit={pushHistory} />
                                    </div>
                                </details>
                            </>
                        )}

                        {activePanel === 'filters' && (
                            <div className="grid grid-cols-2 gap-2">
                                {FILTER_PRESETS.map(preset => (
                                    <button
                                        key={preset.name}
                                        onClick={() => applyPreset(preset)}
                                        className="p-2 bg-gray-700 rounded text-xs hover:bg-gray-600 transition-colors"
                                    >
                                        {preset.name}
                                    </button>
                                ))}
                            </div>
                        )}

                        {activePanel === 'hsl' && (
                            <div className="space-y-2">
                                <SliderControl label="Hue" value={adjustments.hue} min={-180} max={180} onChange={(v) => handleAdjustmentChange('hue', v)} onCommit={pushHistory} />
                                <SliderControl label="Saturation" value={adjustments.saturation} min={0} max={200} onChange={(v) => handleAdjustmentChange('saturation', v)} onCommit={pushHistory} />
                                <SliderControl label="Lightness" value={adjustments.exposure} min={-100} max={100} onChange={(v) => handleAdjustmentChange('exposure', v)} onCommit={pushHistory} />
                            </div>
                        )}

                        {/* Selection Actions — panel stays mounted while
                            onGenerativeFill is available so the model picker
                            doesn't vanish between selections. */}
                        {onGenerativeFill && (
                            <div className="border-t border-gray-700 pt-4 space-y-2">
                                <h5 className="font-semibold text-sm flex items-center gap-2">
                                    <Sparkles size={14} /> Generative Fill
                                </h5>
                                {fillModels.length > 0 && (
                                    <div className="space-y-1">
                                        <label className="text-[10px] uppercase text-gray-400">Model</label>
                                        <select
                                            value={fillModel}
                                            onChange={(e) => {
                                                const picked = fillModels.find(m => m.value === e.target.value);
                                                if (picked) {
                                                    setFillModel(picked.value);
                                                    setFillProvider(picked.provider);
                                                }
                                            }}
                                            className="w-full bg-gray-700 rounded px-2 py-1 text-xs"
                                        >
                                            {fillModels.map(m => (
                                                <option key={`${m.provider}-${m.value}`} value={m.value}>
                                                    {m.display_name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                <input
                                    type="text"
                                    value={fillPrompt}
                                    onChange={(e) => setFillPrompt(e.target.value)}
                                    placeholder="Describe what to generate..."
                                    className="w-full bg-gray-700 rounded px-2 py-1 text-sm"
                                />
                                <div className="flex gap-2">
                                    <button
                                        onClick={async () => {
                                            if (!selection || !fillPrompt || isFilling) return;
                                            setIsFilling(true);
                                            try {
                                                await onGenerativeFill(selection, fillPrompt, { model: fillModel, provider: fillProvider });
                                            } finally {
                                                setIsFilling(false);
                                            }
                                        }}
                                        disabled={!selection || !fillPrompt || isFilling}
                                        className="flex-1 bg-blue-600 rounded py-1 text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5"
                                        title={!selection ? 'Make a selection first (rect-select or lasso)' : ''}
                                    >
                                        {isFilling ? (
                                            <>
                                                <RefreshCw size={12} className="animate-spin" />
                                                Generating…
                                            </>
                                        ) : 'Generate'}
                                    </button>
                                    <button
                                        onClick={() => setSelection(null)}
                                        disabled={!selection || isFilling}
                                        className="flex-1 bg-gray-700 rounded py-1 text-sm hover:bg-gray-600 disabled:opacity-50"
                                    >
                                        Clear
                                    </button>
                                </div>
                                {!selection && (
                                    <div className="text-[10px] text-amber-400/80">
                                        Pick the rect-select or lasso tool and draw a region to fill.
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Reset Button */}
                        <button
                            onClick={resetAdjustments}
                            className="w-full bg-gray-700 rounded py-2 text-sm hover:bg-gray-600 flex items-center justify-center gap-2"
                        >
                            <RefreshCw size={14} /> Reset All
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
