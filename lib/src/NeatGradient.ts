import { buildColorFunctions, buildNoise, buildVertUniforms, buildFragUniforms, fragmentShaderSource, vertexShaderSource } from "./shaders";
import { generatePlaneGeometry, generateSphereGeometry, generateTorusGeometry, generateCylinderGeometry, generateRibbonGeometry, OrthographicCamera, updateCamera, Matrix4 } from "./math";
import { verifyLicenseKey } from "./license";
import { NEAT_VERSION } from "./version";
import { generatePattern, paintPattern, Pattern } from "./pattern";
import { buildPatternData, buildPatternBakeFrag, PATTERN_BAKE_VERT, AUX_WIDTH, SHAPE_TEXELS } from "./patternData";

function _logBranding() {
    console.info(
        `%c🌈 Neat Gradients v${NEAT_VERSION}%c\n\nLicensed under MIT + The Commons Clause.\nFree for personal and commercial use.\nSelling this software or its derivatives is strictly prohibited.\nGet a license key to remove the watermark and this message: https://neat.corabase.dev`,
        "font-weight: bold; font-size: 14px; color: #FF5772;", "color: inherit;"
    );
}

const PLANE_WIDTH = 50;
const PLANE_HEIGHT = 80;


const COLORS_COUNT = 6;




export interface WebGLState {
    gl: WebGLRenderingContext | WebGL2RenderingContext;
    program: WebGLProgram;
    buffers: {
        position: WebGLBuffer;
        normal: WebGLBuffer;
        uv: WebGLBuffer;
        index: WebGLBuffer;
        wireframeIndex: WebGLBuffer;
    };
    locations: {
        attributes: Record<string, number>;
        uniforms: Record<string, WebGLUniformLocation | null>;
    };
    camera: OrthographicCamera;
    indexCount: number;
    wireframeIndexCount: number;
    indexType: number;
}

/** A program whose compile and link have been issued but not read back. See `_startProgram`. */
interface PendingProgram {
    program: WebGLProgram;
    vertex: WebGLShader;
    fragment: WebGLShader;
    vertexSource: string;
    fragmentSource: string;
}

/**
 * The gradient's attribute slots, bound before every link. Every shader variant
 * shares them, so the vertex array built once stays valid across recompiles, and
 * vertex state can be set up before the first program has finished linking.
 */
const GRADIENT_ATTRIBUTES = ["position", "normal", "uv"];


import { NeatConfig, NeatColor, NeatController } from "./types";

// Property descriptor table for data-driven getter/setter generation.
// [publicName, privateField, getFactor, setFactor, mode]
// mode: 'u' = uniform, 't' = texture, 'g' = geometry
type PropDesc = [string, string, number, number, 'u' | 't' | 'g'];

const PROP_DESCRIPTORS: PropDesc[] = [
    // Category A: scaled uniforms (getFactor != 1 means get = _field * getFactor, set = _field = v * setFactor)
    ['speed', '_speed', 20, 1/20, 'u'],
    ['horizontalPressure', '_horizontalPressure', 4, 1/4, 'u'],
    ['verticalPressure', '_verticalPressure', 4, 1/4, 'u'],
    ['waveFrequencyX', '_waveFrequencyX', 1/0.04, 0.04, 'u'],
    ['waveFrequencyY', '_waveFrequencyY', 1/0.04, 0.04, 'u'],
    ['waveAmplitude', '_waveAmplitude', 1/0.75, 0.75, 'u'],
    ['secondaryWaveFrequencyX', '_secondaryWaveFrequencyX', 1/0.04, 0.04, 'u'],
    ['secondaryWaveFrequencyY', '_secondaryWaveFrequencyY', 1/0.04, 0.04, 'u'],
    ['secondaryWaveAmplitude', '_secondaryWaveAmplitude', 10, 1/10, 'u'],
    ['highlights', '_highlights', 100, 1/100, 'u'],
    ['shadows', '_shadows', 100, 1/100, 'u'],
    ['colorSaturation', '_saturation', 10, 1/10, 'u'],
    ['colorBlending', '_colorBlending', 10, 1/10, 'u'],
    ['yOffsetWaveMultiplier', '_yOffsetWaveMultiplier', 1000, 1/1000, 'u'],
    ['yOffsetColorMultiplier', '_yOffsetColorMultiplier', 1000, 1/1000, 'u'],
    ['yOffsetFlowMultiplier', '_yOffsetFlowMultiplier', 1000, 1/1000, 'u'],

    // Category B+C: simple uniforms (factor = 1)
    ['colorBrightness', '_brightness', 1, 1, 'u'],
    ['grainIntensity', '_grainIntensity', 1, 1, 'u'],
    ['grainSparsity', '_grainSparsity', 1, 1, 'u'],
    ['grainSpeed', '_grainSpeed', 1, 1, 'u'],
    ['wireframe', '_wireframe', 1, 1, 'u'],
    ['backgroundAlpha', '_backgroundAlpha', 1, 1, 'u'],
    ['flowDistortionA', '_flowDistortionA', 1, 1, 'u'],
    ['flowDistortionB', '_flowDistortionB', 1, 1, 'u'],
    ['flowScale', '_flowScale', 1, 1, 'u'],
    ['flowEase', '_flowEase', 1, 1, 'u'],
    ['flowEnabled', '_flowEnabled', 1, 1, 'u'],
    ['textureEase', '_textureEase', 1, 1, 'u'],
    ['silhouetteFade', '_silhouetteFade', 1, 1, 'u'],
    ['cylinderFade', '_cylinderFade', 1, 1, 'u'],
    ['ribbonFade', '_ribbonFade', 1, 1, 'u'],
    ['flatShading', '_flatShading', 1, 1, 'u'],
    ['domainWarpEnabled', '_domainWarpEnabled', 1, 1, 'u'],
    ['domainWarpIntensity', '_domainWarpIntensity', 1, 1, 'u'],
    ['domainWarpScale', '_domainWarpScale', 1, 1, 'u'],
    ['vignetteIntensity', '_vignetteIntensity', 1, 1, 'u'],
    ['vignetteRadius', '_vignetteRadius', 1, 1, 'u'],
    ['fresnelEnabled', '_fresnelEnabled', 1, 1, 'u'],
    ['fresnelPower', '_fresnelPower', 1, 1, 'u'],
    ['fresnelIntensity', '_fresnelIntensity', 1, 1, 'u'],
    ['iridescenceEnabled', '_iridescenceEnabled', 1, 1, 'u'],
    ['iridescenceIntensity', '_iridescenceIntensity', 1, 1, 'u'],
    ['iridescenceSpeed', '_iridescenceSpeed', 1, 1, 'u'],
    ['secondaryWaveEnabled', '_secondaryWaveEnabled', 1, 1, 'u'],
    ['secondaryWaveSpeed', '_secondaryWaveSpeed', 1, 1, 'u'],
    ['secondaryWaveAngle', '_secondaryWaveAngle', 1, 1, 'u'],
    ['prismEdgeEnabled', '_prismEdgeEnabled', 1, 1, 'u'],
    ['prismEdgeIntensity', '_prismEdgeIntensity', 1, 1, 'u'],
    ['prismEdgeThinness', '_prismEdgeThinness', 1, 1, 'u'],
    ['prismEdgeSpread', '_prismEdgeSpread', 1, 1, 'u'],
    ['prismEdgeSpeed', '_prismEdgeSpeed', 1, 1, 'u'],
    ['prismEdgeRipple', '_prismEdgeRipple', 1, 1, 'u'],
    ['bloomIntensity', '_bloomIntensity', 1, 1, 'u'],
    ['bloomThreshold', '_bloomThreshold', 1, 1, 'u'],
    ['chromaticAberration', '_chromaticAberration', 1, 1, 'u'],
    ['shapeRotationX', '_shapeRotationX', 1, 1, 'u'],
    ['shapeRotationY', '_shapeRotationY', 1, 1, 'u'],
    ['shapeRotationZ', '_shapeRotationZ', 1, 1, 'u'],
    ['shapeAutoRotateSpeedX', '_shapeAutoRotateSpeedX', 1, 1, 'u'],
    ['shapeAutoRotateSpeedY', '_shapeAutoRotateSpeedY', 1, 1, 'u'],
    ['cameraX', '_cameraX', 1, 1, 'u'],
    ['cameraY', '_cameraY', 1, 1, 'u'],
    ['cameraZ', '_cameraZ', 1, 1, 'u'],
    ['cameraRotationX', '_cameraRotationX', 1, 1, 'u'],
    ['cameraRotationY', '_cameraRotationY', 1, 1, 'u'],
    ['cameraRotationZ', '_cameraRotationZ', 1, 1, 'u'],

    // Category D: texture uniforms (also set _textureNeedsUpdate when texture is enabled)
    ['textureVoidLikelihood', '_textureVoidLikelihood', 1, 1, 't'],
    ['textureVoidWidthMin', '_textureVoidWidthMin', 1, 1, 't'],
    ['textureVoidWidthMax', '_textureVoidWidthMax', 1, 1, 't'],
    ['textureBandDensity', '_textureBandDensity', 1, 1, 't'],
    ['textureColorBlending', '_textureColorBlending', 1, 1, 't'],
    ['textureSeed', '_textureSeed', 1, 1, 't'],
    ['transparentTextureVoid', '_transparentTextureVoid', 1, 1, 't'],
    ['proceduralBackgroundColor', '_proceduralBackgroundColor', 1, 1, 't'],
    ['textureShapeTriangles', '_textureShapeTriangles', 1, 1, 't'],
    ['textureShapeCircles', '_textureShapeCircles', 1, 1, 't'],
    ['textureShapeBars', '_textureShapeBars', 1, 1, 't'],
    ['textureShapeSquiggles', '_textureShapeSquiggles', 1, 1, 't'],

    // Category E: geometry (setter calls _updateGeometry)
    ['sphereRadius', '_sphereRadius', 1, 1, 'g'],
    ['torusRadius', '_torusRadius', 1, 1, 'g'],
    ['torusTube', '_torusTube', 1, 1, 'g'],
    ['cylinderRadius', '_cylinderRadius', 1, 1, 'g'],
    ['cylinderHeight', '_cylinderHeight', 1, 1, 'g'],
    ['planeBend', '_planeBend', 1, 1, 'g'],
    ['planeTwist', '_planeTwist', 1, 1, 'g'],
];

// Declaration merging: expose dynamically-defined properties to TypeScript
export interface NeatGradient {
    speed: number;
    horizontalPressure: number;
    verticalPressure: number;
    waveFrequencyX: number;
    waveFrequencyY: number;
    waveAmplitude: number;
    secondaryWaveEnabled: boolean;
    secondaryWaveFrequencyX: number;
    secondaryWaveFrequencyY: number;
    secondaryWaveAmplitude: number;
    secondaryWaveSpeed: number;
    secondaryWaveAngle: number;
    highlights: number;
    shadows: number;
    colorSaturation: number;
    colorBlending: number;
    yOffsetWaveMultiplier: number;
    yOffsetColorMultiplier: number;
    yOffsetFlowMultiplier: number;
    colorBrightness: number;
    grainIntensity: number;
    grainSparsity: number;
    grainSpeed: number;
    wireframe: boolean;
    backgroundAlpha: number;
    flowDistortionA: number;
    flowDistortionB: number;
    flowScale: number;
    flowEase: number;
    flowEnabled: boolean;
    textureEase: number;
    silhouetteFade: number;
    cylinderFade: number;
    ribbonFade: number;
    flatShading: boolean;
    domainWarpEnabled: boolean;
    domainWarpIntensity: number;
    domainWarpScale: number;
    vignetteIntensity: number;
    vignetteRadius: number;
    fresnelEnabled: boolean;
    fresnelPower: number;
    fresnelIntensity: number;
    iridescenceEnabled: boolean;
    iridescenceIntensity: number;
    iridescenceSpeed: number;
    prismEdgeEnabled: boolean;
    prismEdgeIntensity: number;
    prismEdgeThinness: number;
    prismEdgeSpread: number;
    prismEdgeSpeed: number;
    prismEdgeRipple: number;
    bloomIntensity: number;
    bloomThreshold: number;
    chromaticAberration: number;
    shapeRotationX: number;
    shapeRotationY: number;
    shapeRotationZ: number;
    shapeAutoRotateSpeedX: number;
    shapeAutoRotateSpeedY: number;
    cameraX: number;
    cameraY: number;
    cameraZ: number;
    cameraRotationX: number;
    cameraRotationY: number;
    cameraRotationZ: number;
    textureVoidLikelihood: number;
    textureVoidWidthMin: number;
    textureVoidWidthMax: number;
    textureBandDensity: number;
    textureColorBlending: number;
    textureSeed: number;
    transparentTextureVoid: boolean;
    proceduralBackgroundColor: string;
    textureShapeTriangles: number;
    textureShapeCircles: number;
    textureShapeBars: number;
    textureShapeSquiggles: number;
    sphereRadius: number;
    torusRadius: number;
    torusTube: number;
    cylinderRadius: number;
    cylinderHeight: number;
    planeBend: number;
    planeTwist: number;
}

export class NeatGradient implements NeatController {

    private _ref: HTMLCanvasElement;
    private _licensed: boolean = false;
    private _antialias: boolean = false;

    private _speed: number = -1;

    private _horizontalPressure: number = -1;
    private _verticalPressure: number = -1;

    private _waveFrequencyX: number = -1;
    private _waveFrequencyY: number = -1;
    private _waveAmplitude: number = -1;

    private _secondaryWaveEnabled: boolean = false;
    private _secondaryWaveFrequencyX: number = 0.12;
    private _secondaryWaveFrequencyY: number = 0.12;
    private _secondaryWaveAmplitude: number = 0.5;
    private _secondaryWaveSpeed: number = 0.6;
    private _secondaryWaveAngle: number = 1.0;

    private _shadows: number = -1;
    private _highlights: number = -1;
    private _saturation: number = -1;
    private _brightness: number = -1;

    private _grainScale: number = -1;
    private _grainIntensity: number = -1;
    private _grainSparsity: number = -1;
    private _grainSpeed: number = -1;

    private _colorBlending: number = -1;
    private _resolution: number = 1;

    private _colors: NeatColor[] = [];
    private _wireframe: boolean = false;

    private _backgroundColor: string = "#FFFFFF";
    private _backgroundColorRgb: [number, number, number] = [1, 1, 1];
    private _backgroundAlpha: number = 1.0;

    // Flow field properties
    private _flowDistortionA: number = 0;
    private _flowDistortionB: number = 0;
    private _flowScale: number = 1.0;
    private _flowEase: number = 0.0;
    private _flowEnabled: boolean = true;

    private glState!: WebGLState;

    // Texture generation properties
    private _enableProceduralTexture: boolean = false;
    private _textureVoidLikelihood: number = 0.45;
    private _textureVoidWidthMin: number = 200;
    private _textureVoidWidthMax: number = 486;
    private _textureBandDensity: number = 2.15;
    private _textureColorBlending: number = 0.01;
    private _textureSeed: number = 333;
    private _textureEase: number = 0.5;
    private _transparentTextureVoid: boolean = false;

    // New effects
    private _domainWarpEnabled: boolean = false;
    private _domainWarpIntensity: number = 0.5;
    private _domainWarpScale: number = 1.0;

    private _vignetteIntensity: number = 0.5;
    private _vignetteRadius: number = 0.8;

    private _fresnelEnabled: boolean = false;
    private _fresnelPower: number = 2.0;
    private _fresnelIntensity: number = 0.5;
    private _fresnelColor: string = "#FFFFFF";
    private _fresnelColorRgb: [number, number, number] = [1, 1, 1];

    private _iridescenceEnabled: boolean = false;
    private _iridescenceIntensity: number = 0.5;
    private _iridescenceSpeed: number = 1.0;

    private _prismEdgeEnabled: boolean = false;
    private _prismEdgeIntensity: number = 0.5;
    private _prismEdgeThinness: number = 3.0;
    private _prismEdgeSpread: number = 1.0;
    private _prismEdgeSpeed: number = 0.5;
    private _prismEdgeRipple: number = 1.0;

    private _bloomIntensity: number = 0;
    private _bloomThreshold: number = 0.7;
    private _chromaticAberration: number = 0;
    private _silhouetteFade: number = 0.25;
    private _cylinderFade: number = 0.08;
    private _ribbonFade: number = 0.05;
    private _flatShading: boolean = true;

    // 3D Shapes config
    private _shapeType: 'plane' | 'sphere' | 'torus' | 'cylinder' | 'ribbon' = 'plane';
    private _shapeRotationX: number = 0;
    private _shapeRotationY: number = 0;
    private _shapeRotationZ: number = 0;
    private _shapeAutoRotateSpeedX: number = 0;
    private _shapeAutoRotateSpeedY: number = 0;
    private _sphereRadius: number = 15;
    private _torusRadius: number = 15;
    private _torusTube: number = 5;
    private _cylinderRadius: number = 10;
    private _cylinderHeight: number = 40;
    private _planeBend: number = 0;
    private _planeTwist: number = 0;

    // Camera settings
    private _cameraLock: boolean = false;
    private _cameraX: number = 0;
    private _cameraY: number = 0;
    private _cameraZ: number = 0;
    private _cameraRotationX: number = 0;
    private _cameraRotationY: number = 0;
    private _cameraRotationZ: number = 0;
    private _cameraZoom: number = 1.0;

    private _proceduralTexture: WebGLTexture | null = null;
    private _proceduralBackgroundColor: string = "#000000";

    private _textureMode: 'bitmap' | 'baked' = 'bitmap';
    /** Resolved mode. Falls back to bitmap when the context cannot bake. */
    private _activeTextureMode: 'bitmap' | 'baked' = 'bitmap';
    private _isWebGL2: boolean = false;
    private _derivativesSupported: boolean = false;
    private _bakeWarned: boolean = false;
    private _bakeEdgeSoftness: number = 1.0;
    private _bakeSeamBlend: boolean = true;
    /** 0 = derive from the canvas; otherwise an explicit square resolution. */
    private _textureBakeResolution: number = 0;
    private _shapeTexture: WebGLTexture | null = null;
    private _auxTexture: WebGLTexture | null = null;
    // Bake pipeline, created lazily and reused for every regeneration.
    private _bakeProgram: WebGLProgram | null = null;
    private _bakeQuad: WebGLBuffer | null = null;
    private _bakeFbo: WebGLFramebuffer | null = null;
    private _bakeVao: WebGLVertexArrayObject | null = null;
    private _bakeUniforms: Record<string, WebGLUniformLocation | null> = {};

    private _textureShapeTriangles: number = 20;
    private _textureShapeCircles: number = 15;
    private _textureShapeBars: number = 15;
    private _textureShapeSquiggles: number = 10;

    private requestRef: number = -1;
    private sizeObserver: ResizeObserver;
    private _currentCursor: string = '';

    /** False until the programs issued in the constructor have linked and been wired up. */
    private _initialized: boolean = false;
    private _destroyed: boolean = false;
    /** KHR_parallel_shader_compile, when the context has it. See `_linked`. */
    private _parallelCompile: KHR_parallel_shader_compile | null = null;
    /** The gradient program while it links: the first one, and a variant after a feature toggle. */
    private _pendingGradient: PendingProgram | null = null;
    /** The bake program while it links. */
    private _pendingBake: PendingProgram | null = null;
    private _cachedColorRgb: [number, number, number][] = [];

    private _yOffset: number = 0;
    private _yOffsetWaveMultiplier: number = 0.004;
    private _yOffsetColorMultiplier: number = 0.004;
    private _yOffsetFlowMultiplier: number = 0.004;

    // Cached offscreen canvases for procedural texture generation
    private _sourceCanvas: HTMLCanvasElement | null = null;
    private _sourceCtx: CanvasRenderingContext2D | null = null;
    private _maskedCanvas: HTMLCanvasElement | null = null;
    private _maskedCtx: CanvasRenderingContext2D | null = null;

    // Performance optimizations
    private _resizeTimeoutId: number | null = null;
    private _colorsChanged: boolean = true;
    private _textureDirty: boolean = true;
    private _modelViewMatrix: Matrix4 = new Matrix4();
    private _isVisible: boolean = true;

    // The dirty flags below double as the wake-up mechanism for the render loop:
    // when `speed` is 0 nothing advances between frames, so the loop parks itself
    // and any property change schedules exactly one more frame. Every setter in
    // the class (including the generated ones) already raises one of these, so
    // routing them through accessors covers the whole API.
    private __uniformsDirty: boolean = true;
    private __yOffsetDirty: boolean = false;
    private __textureNeedsUpdate: boolean = false;
    /** True while the loop is stopped because the next frame would be identical. */
    private _parked: boolean = false;
    private _renderFrame: (() => void) | null = null;

    private get _uniformsDirty(): boolean {
        return this.__uniformsDirty;
    }

    private set _uniformsDirty(value: boolean) {
        this.__uniformsDirty = value;
        if (value) this._wake();
    }

    private get _yOffsetDirty(): boolean {
        return this.__yOffsetDirty;
    }

    private set _yOffsetDirty(value: boolean) {
        this.__yOffsetDirty = value;
        if (value) this._wake();
    }

    private get _textureNeedsUpdate(): boolean {
        return this.__textureNeedsUpdate;
    }

    private set _textureNeedsUpdate(value: boolean) {
        this.__textureNeedsUpdate = value;
        if (value) this._wake();
    }

    /** Segment count the current vertex buffers were built with. */
    private _segmentsInUse: number = 0;

    /** Feature set the current program was compiled for (see _shaderFeatureKey). */
    private _shaderKey: string = "";

    /** Drawing buffer size relative to the canvas' CSS size. */
    private _renderScale: number = 1;
    /** Last CSS size seen by the resize observer, so renderScale can be re-applied. */
    private _cssWidth: number = 0;
    private _cssHeight: number = 0;
    private _applySize: ((cssWidth: number, cssHeight: number) => void) | null = null;

    private get _meshBase(): number {
        return (this._shapeType === 'plane' || this._shapeType === 'ribbon') ? 240 : 120;
    }

    /**
     * Segment count for the displacement mesh.
     *
     * The grid used to be a flat 240×240 (≈58k vertices) whatever the canvas, so a
     * 320px card paid exactly what a 4K hero did — and the vertex shader is the
     * expensive half of this renderer, running Perlin noise, the flow field and the
     * colour mix per vertex. One segment per ~6 canvas pixels is visually identical
     * (it is what a 1440px-wide canvas was already getting) and costs a phone about
     * a fifteenth of the vertices. `resolution` still scales it, so the control keeps
     * working in both directions.
     *
     * The floor of 24 applies to the canvas-derived count only, so a small canvas
     * is not coarsened past it. It never raises an explicit low `resolution`: that is
     * how a deliberately faceted look is asked for (0.05 gives 12 segments), and
     * flooring it at 24 silently re-drew every such config with twice the facets.
     */
    private _segmentsFor(base: number, width: number, height: number): number {
        const resolution = this._resolution || 1;
        const target = Math.round(base * resolution);
        const longest = Math.max(width, height);
        if (!longest) return target;
        return Math.min(target, Math.max(24, Math.round((longest / 6) * resolution)));
    }

    /** Schedule a frame if the loop parked itself. No-op while it is running. */
    private _wake() {
        if (!this._parked || !this._isVisible || !this._renderFrame) return;
        this._parked = false;
        this.requestRef = requestAnimationFrame(this._renderFrame);
    }
    private _visibilityObserver: IntersectionObserver | null = null;
    private _visibilityHandler: (() => void) | null = null;

    // Watermark overlay (rendered inside the canvas via a separate WebGL pass)
    private _watermarkProgram: WebGLProgram | null = null;
    private _watermarkTexture: WebGLTexture | null = null;
    private _watermarkBuffer: WebGLBuffer | null = null;
    private _watermarkTexCoordBuffer: WebGLBuffer | null = null;
    private _watermarkWidth: number = 0;
    private _watermarkHeight: number = 0;
    private _watermarkMargin: number = 4;
    // Cached GL locations & reusable buffer to avoid per-frame allocations
    private _wmLocPos: number = -1;
    private _wmLocTc: number = -1;
    private _wmLocTex: WebGLUniformLocation | null = null;
    /** Whether the watermark program has linked and its uniform been resolved. */
    private _wmLinked: boolean = false;
    private _wmPosData: Float32Array = new Float32Array(8);
    private _wmClickHandler: ((e: MouseEvent) => void) | null = null;
    private _wmMoveHandler: ((e: MouseEvent) => void) | null = null;
    private _wmMoveRafPending: boolean = false;
    private _wmCachedRect: DOMRect | null = null;
    private _wmRectCacheTime: number = 0;
    // VAOs for fast state switching (WebGL2 only)
    private _gradientVAO: WebGLVertexArrayObject | null = null;
    private _watermarkVAO: WebGLVertexArrayObject | null = null;

    constructor(config: NeatConfig & { ref: HTMLCanvasElement, resolution?: number, seed?: number, preserveDrawingBuffer?: boolean, antialias?: boolean }) {

        const {
            ref,
            speed = 4,
            horizontalPressure = 3,
            verticalPressure = 3,
            waveFrequencyX = 5,
            waveFrequencyY = 5,
            waveAmplitude = 3,
            secondaryWaveEnabled = false,
            secondaryWaveFrequencyX = 3,
            secondaryWaveFrequencyY = 3,
            secondaryWaveAmplitude = 5,
            secondaryWaveSpeed = 0.6,
            secondaryWaveAngle = 1.0,
            colors,
            highlights = 4,
            shadows = 4,
            colorSaturation = 0,
            colorBrightness = 1,
            colorBlending = 5,
            grainScale = 2,
            grainIntensity = 0.55,
            grainSparsity = 0.0,
            grainSpeed = 0.1,
            wireframe = false,
            backgroundColor = "#FFFFFF",
            backgroundAlpha = 1.0,
            resolution = 1,
            seed,
            yOffset = 0,
            yOffsetWaveMultiplier = 4,
            yOffsetColorMultiplier = 4,
            yOffsetFlowMultiplier = 4,
            // Flow field parameters
            flowDistortionA = 0,
            flowDistortionB = 0,
            flowScale = 1.0,
            flowEase = 0.0,
            flowEnabled = true,

            // Texture generation
            enableProceduralTexture = false,
            textureMode = 'bitmap',
            textureBakeResolution = 0,
            bakeEdgeSoftness = 1.0,
            textureVoidLikelihood = 0.45,
            textureVoidWidthMin = 200,
            textureVoidWidthMax = 486,
            textureBandDensity = 2.15,
            textureColorBlending = 0.01,
            textureSeed = 333,
            textureEase = 0.5,
            proceduralBackgroundColor = "#000000",
            transparentTextureVoid = false,
            textureShapeTriangles = 20,
            textureShapeCircles = 15,
            textureShapeBars = 15,
            textureShapeSquiggles = 10,

            domainWarpEnabled = false,
            domainWarpIntensity = 0.5,
            domainWarpScale = 1.0,
            vignetteIntensity = 0.0,
            vignetteRadius = 0.8,
            fresnelEnabled = false,
            fresnelPower = 2.0,
            fresnelIntensity = 0.5,
            fresnelColor = "#FFFFFF",
            iridescenceEnabled = false,
            iridescenceIntensity = 0.5,
            iridescenceSpeed = 1.0,
            prismEdgeEnabled = false,
            prismEdgeIntensity = 0.5,
            prismEdgeThinness = 3.0,
            prismEdgeSpread = 1.0,
            prismEdgeSpeed = 0.5,
            prismEdgeRipple = 1.0,
            bloomIntensity = 0.0,
            bloomThreshold = 0.7,
            chromaticAberration = 0.0,
            silhouetteFade = 0.25,
            cylinderFade = 0.08,
            ribbonFade = 0.05,
            flatShading = true,

            // Camera configuration
            cameraLock = false,
            cameraX = 0,
            cameraY = 0,
            cameraZ = 0,
            cameraRotationX = 0,
            cameraRotationY = 0,
            cameraRotationZ = 0,
            cameraZoom = 1.0,

            // 3D shapes default
            shapeType = 'plane',
            shapeRotationX = 0,
            shapeRotationY = 0,
            shapeRotationZ = 0,
            shapeAutoRotateSpeedX = 0,
            shapeAutoRotateSpeedY = 0,
            sphereRadius = 15,
            torusRadius = 15,
            torusTube = 5,
            cylinderRadius = 10,
            cylinderHeight = 40,
            planeBend = 0,
            planeTwist = 0,
            licenseKey,
            preserveDrawingBuffer = false,
            antialias = false,
            renderScale = 1,
        } = config;


        this._ref = ref;
        this._antialias = antialias;
        this._renderScale = Math.min(Math.max(renderScale, 0.1), 3);

        this.destroy = this.destroy.bind(this);
        this._initScene = this._initScene.bind(this);

        this.speed = speed;
        this.horizontalPressure = horizontalPressure;
        this.verticalPressure = verticalPressure;
        this.waveFrequencyX = waveFrequencyX;
        this.waveFrequencyY = waveFrequencyY;
        this.waveAmplitude = waveAmplitude;
        this.secondaryWaveEnabled = secondaryWaveEnabled;
        this.secondaryWaveFrequencyX = secondaryWaveFrequencyX;
        this.secondaryWaveFrequencyY = secondaryWaveFrequencyY;
        this.secondaryWaveAmplitude = secondaryWaveAmplitude;
        this.secondaryWaveSpeed = secondaryWaveSpeed;
        this.secondaryWaveAngle = secondaryWaveAngle;
        this.colorBlending = colorBlending;
        this._resolution = resolution;
        this.grainScale = grainScale;
        this.grainIntensity = grainIntensity;
        this.grainSparsity = grainSparsity;
        this.grainSpeed = grainSpeed;
        this.colors = colors;
        this.shadows = shadows;
        this.highlights = highlights;
        this.colorSaturation = colorSaturation;
        this.colorBrightness = colorBrightness;
        this.wireframe = wireframe;
        this.backgroundColor = backgroundColor;
        this.backgroundAlpha = backgroundAlpha;
        this.yOffset = yOffset;
        this.yOffsetWaveMultiplier = yOffsetWaveMultiplier;
        this.yOffsetColorMultiplier = yOffsetColorMultiplier;
        this.yOffsetFlowMultiplier = yOffsetFlowMultiplier;

        // Flow field
        this.flowDistortionA = flowDistortionA;
        this.flowDistortionB = flowDistortionB;
        this.flowScale = flowScale;
        this.flowEase = flowEase;
        this.flowEnabled = flowEnabled;



        // Texture generation.
        // textureMode is set directly rather than through its setter: the setter
        // rebuilds the program, and there is no program yet at this point.
        this._textureMode = textureMode === 'baked' ? 'baked' : 'bitmap';
        this._textureBakeResolution = textureBakeResolution;
        this._bakeEdgeSoftness = bakeEdgeSoftness;
        this.enableProceduralTexture = enableProceduralTexture;
        this.textureVoidLikelihood = textureVoidLikelihood;
        this.textureVoidWidthMin = textureVoidWidthMin;
        this.textureVoidWidthMax = textureVoidWidthMax;
        this.textureBandDensity = textureBandDensity;
        this.textureColorBlending = textureColorBlending;
        this.textureSeed = textureSeed;
        this.textureEase = textureEase;
        this._proceduralBackgroundColor = proceduralBackgroundColor;
        this.transparentTextureVoid = transparentTextureVoid;

        this._textureShapeTriangles = textureShapeTriangles;
        this._textureShapeCircles = textureShapeCircles;
        this._textureShapeBars = textureShapeBars;
        this._textureShapeSquiggles = textureShapeSquiggles;

        this.domainWarpEnabled = domainWarpEnabled;
        this.domainWarpIntensity = domainWarpIntensity;
        this.domainWarpScale = domainWarpScale;
        this.vignetteIntensity = vignetteIntensity;
        this.vignetteRadius = vignetteRadius;
        this.fresnelEnabled = fresnelEnabled;
        this.fresnelPower = fresnelPower;
        this.fresnelIntensity = fresnelIntensity;
        this.fresnelColor = fresnelColor;
        this.iridescenceEnabled = iridescenceEnabled;
        this.iridescenceIntensity = iridescenceIntensity;
        this.iridescenceSpeed = iridescenceSpeed;
        this.prismEdgeEnabled = prismEdgeEnabled;
        this.prismEdgeIntensity = prismEdgeIntensity;
        this.prismEdgeThinness = prismEdgeThinness;
        this.prismEdgeSpread = prismEdgeSpread;
        this.prismEdgeSpeed = prismEdgeSpeed;
        this.prismEdgeRipple = prismEdgeRipple;
        this.bloomIntensity = bloomIntensity;
        this.bloomThreshold = bloomThreshold;
        this.chromaticAberration = chromaticAberration;
        this.silhouetteFade = silhouetteFade;
        this.cylinderFade = cylinderFade;
        this.ribbonFade = ribbonFade;
        this._flatShading = flatShading;

        this._cameraLock = cameraLock;
        this._cameraX = cameraX;
        this._cameraY = cameraY;
        this._cameraZ = cameraZ;
        this._cameraRotationX = cameraRotationX;
        this._cameraRotationY = cameraRotationY;
        this._cameraRotationZ = cameraRotationZ;
        this._cameraZoom = cameraZoom;

        this._shapeType = shapeType;
        this._shapeRotationX = shapeRotationX;
        this._shapeRotationY = shapeRotationY;
        this._shapeRotationZ = shapeRotationZ;
        this._shapeAutoRotateSpeedX = shapeAutoRotateSpeedX;
        this._shapeAutoRotateSpeedY = shapeAutoRotateSpeedY;
        this._sphereRadius = sphereRadius;
        this._torusRadius = torusRadius;
        this._torusTube = torusTube;
        this._cylinderRadius = cylinderRadius;
        this._cylinderHeight = cylinderHeight;
        this._planeBend = planeBend;
        this._planeTwist = planeTwist;

        this.glState = this._initScene(resolution, preserveDrawingBuffer);

        // A baked texture's program used to be compiled inside the first frame, on
        // its own. Issued here it links alongside the gradient's, and the first frame
        // waits for both (see _completeStartup).
        if (this._enableProceduralTexture && this._resolveTextureMode() === 'baked') {
            this._startBakeProgram(this.glState.gl as WebGL2RenderingContext);
        }

        injectMetaGenerator();

        // The watermark is only built when it will be shown: straight away without a
        // license key, and with one only once the key has failed to verify. A valid
        // key never compiles its program, rasterises its label or listens to the
        // pointer, and nothing is drawn over the gradient while a key is checked.
        if (licenseKey) {
            verifyLicenseKey(licenseKey).then((result) => {
                if (this._destroyed) return;
                this._licensed = result.valid;
                if (!result.valid) {
                    this._startWatermark();
                    this._wake();   // the watermark has to go on even if we parked
                    console.warn(`NEAT license key error: ${result.reason}`);
                    _logBranding();
                }
            });
        } else {
            this._startWatermark();
            _logBranding();
        }

        let tick = seed !== undefined ? seed : getElapsedSecondsInLastHour();
        let lastTime = performance.now();

        const render = () => {

            // The constructor only issues the compiles (see _startProgram). Until they
            // have linked there is nothing to draw with, and asking would block, so
            // look again next frame. Cancelling first keeps this to one loop:
            // setSize calls render() too.
            if (!this._initialized) {
                if (!this._completeStartup()) {
                    cancelAnimationFrame(this.requestRef);
                    this.requestRef = this._isVisible ? requestAnimationFrame(render) : -1;
                    return;
                }
                lastTime = performance.now();   // the clock starts at the first frame, not while linking
            }

            // Set by anything this frame could not finish because a program is still
            // linking. The loop must not park on such a frame.
            let awaitingLink = false;

            // A toggled feature needs a different shader variant. Only worth checking
            // on frames where something actually changed.
            if (this.__uniformsDirty && this._shaderKey !== this._shaderFeatureKey()) {
                this._rebuildProgram();
            }
            // The variant is swapped in once it has linked; until then the frame draws
            // with the one it already has, rather than stalling on the compile.
            if (this._pendingGradient) {
                const pending = this._pendingGradient;
                if (this._linked(this.glState.gl, pending.program)) {
                    const previous = this.glState.program;
                    this._pendingGradient = null;
                    this._wireProgram(this.glState.gl, pending);
                    this.glState.gl.deleteProgram(previous);
                } else {
                    awaitingLink = true;
                }
            }

            const { gl, program, locations, indexCount, indexType } = this.glState;

            if (this._initialized) {
                const timeNow = performance.now();
                tick += ((timeNow - lastTime) / 1000) * this._speed;
                lastTime = timeNow;

                gl.useProgram(program);

                gl.uniform1f(locations.uniforms['u_time'], tick);

                // Rebuilt and re-uploaded every frame on purpose. Skipping it when
                // nothing moved looks like free savings and measured ~6% *slower*
                // in fill-bound scenes on ANGLE/Metal — the steady per-frame upload
                // keeps the driver on a faster path. Benchmark before reinstating.
                {
                    const camera = this.glState.camera;
                    const modelViewMatrix = this._modelViewMatrix;
                    modelViewMatrix.identity();

                    // 1. Camera translation (default camera distance + displacement)
                    modelViewMatrix.translate(
                        -camera.position[0] - this._cameraX,
                        -camera.position[1] - this._cameraY,
                        -camera.position[2] - this._cameraZ
                    );
                    modelViewMatrix.translate(0, 0, -1);

                    // 2. Camera rotation (revolving around target)
                    modelViewMatrix.rotateX(-this._cameraRotationX);
                    modelViewMatrix.rotateY(-this._cameraRotationY);
                    modelViewMatrix.rotateZ(-this._cameraRotationZ);

                    let rx = this._shapeRotationX;
                    let ry = this._shapeRotationY;
                    const rz = this._shapeRotationZ;

                    if (this._shapeAutoRotateSpeedX !== 0) {
                        rx += tick * this._shapeAutoRotateSpeedX * 0.1;
                    }
                    if (this._shapeAutoRotateSpeedY !== 0) {
                        ry += tick * this._shapeAutoRotateSpeedY * 0.1;
                    }

                    if (this._shapeType === 'plane' || this._shapeType === 'ribbon') {
                        modelViewMatrix.rotateX(rx - Math.PI / 3.5);
                    } else {
                        modelViewMatrix.rotateX(rx);
                    }
                    modelViewMatrix.rotateY(ry);
                    modelViewMatrix.rotateZ(rz);

                    const mvLoc = locations.uniforms["modelViewMatrix"];
                    if (mvLoc) gl.uniformMatrix4fv(mvLoc, false, modelViewMatrix.elements);
                }

                // Fast path: only upload yOffset when it changed (scroll)
                if (this._yOffsetDirty && !this._uniformsDirty) {
                    gl.uniform1f(locations.uniforms['u_y_offset'], this._yOffset);
                    this._yOffsetDirty = false;
                }

                // Only upload static uniforms when they've been modified
                if (this._uniformsDirty) {
                    gl.uniform2f(locations.uniforms['u_resolution'], this._ref.width, this._ref.height);
                    gl.uniform2f(locations.uniforms['u_color_pressure'], this._horizontalPressure, this._verticalPressure);

                    gl.uniform1f(locations.uniforms['u_wave_frequency_x'], this._waveFrequencyX);
                    gl.uniform1f(locations.uniforms['u_wave_frequency_y'], this._waveFrequencyY);
                    gl.uniform1f(locations.uniforms['u_wave_amplitude'], this._waveAmplitude);
                    gl.uniform1f(locations.uniforms['u_wave2_frequency_x'], this._secondaryWaveFrequencyX);
                    gl.uniform1f(locations.uniforms['u_wave2_frequency_y'], this._secondaryWaveFrequencyY);
                    gl.uniform1f(locations.uniforms['u_wave2_amplitude'], this._secondaryWaveAmplitude);
                    gl.uniform1f(locations.uniforms['u_wave2_speed'], this._secondaryWaveSpeed);
                    gl.uniform1f(locations.uniforms['u_wave2_angle'], this._secondaryWaveAngle);
                    gl.uniform1f(locations.uniforms['u_color_blending'], this._colorBlending);
                    gl.uniform1f(locations.uniforms['u_shadows'], this._shadows);
                    gl.uniform1f(locations.uniforms['u_highlights'], this._highlights);
                    gl.uniform1f(locations.uniforms['u_saturation'], this._saturation);
                    gl.uniform1f(locations.uniforms['u_brightness'], this._brightness);
                    gl.uniform1f(locations.uniforms['u_grain_intensity'], this._grainIntensity);
                    gl.uniform1f(locations.uniforms['u_grain_sparsity'], this._grainSparsity);
                    gl.uniform1f(locations.uniforms['u_grain_speed'], this._grainSpeed);
                    gl.uniform1f(locations.uniforms['u_grain_scale'], this._grainScale);
                    gl.uniform1f(locations.uniforms['u_y_offset'], this._yOffset);
                    gl.uniform1f(locations.uniforms['u_y_offset_wave_multiplier'], this._yOffsetWaveMultiplier);
                    gl.uniform1f(locations.uniforms['u_y_offset_color_multiplier'], this._yOffsetColorMultiplier);
                    gl.uniform1f(locations.uniforms['u_y_offset_flow_multiplier'], this._yOffsetFlowMultiplier);
                    gl.uniform1f(locations.uniforms['u_flow_distortion_a'], this._flowDistortionA);
                    gl.uniform1f(locations.uniforms['u_flow_distortion_b'], this._flowDistortionB);
                    gl.uniform1f(locations.uniforms['u_flow_scale'], this._flowScale);
                    gl.uniform1f(locations.uniforms['u_flow_ease'], this._flowEase);
                    gl.uniform1f(locations.uniforms['u_flow_enabled'], this._flowEnabled ? 1.0 : 0.0);

                    let shapeTypeVal = 0.0;
                    if (this._shapeType === 'sphere') shapeTypeVal = 1.0;
                    else if (this._shapeType === 'torus') shapeTypeVal = 2.0;
                    else if (this._shapeType === 'cylinder') shapeTypeVal = 3.0;
                    else if (this._shapeType === 'ribbon') shapeTypeVal = 4.0;
                    gl.uniform1f(locations.uniforms['u_shape_type'], shapeTypeVal);

                    gl.uniform1f(locations.uniforms['u_enable_procedural_texture'], this._enableProceduralTexture ? 1.0 : 0.0);
                    gl.uniform1f(locations.uniforms['u_texture_ease'], this._textureEase);
                    gl.uniform1f(locations.uniforms['u_transparent_texture_void'], this._transparentTextureVoid ? 1.0 : 0.0);

                    gl.uniform1f(locations.uniforms['u_domain_warp_enabled'], this._domainWarpEnabled ? 1.0 : 0.0);
                    gl.uniform1f(locations.uniforms['u_domain_warp_intensity'], this._domainWarpIntensity);
                    gl.uniform1f(locations.uniforms['u_domain_warp_scale'], this._domainWarpScale);

                    gl.uniform1f(locations.uniforms['u_vignette_intensity'], this._vignetteIntensity);
                    gl.uniform1f(locations.uniforms['u_vignette_radius'], this._vignetteRadius);

                    gl.uniform1f(locations.uniforms['u_fresnel_enabled'], this._fresnelEnabled ? 1.0 : 0.0);
                    gl.uniform1f(locations.uniforms['u_fresnel_power'], this._fresnelPower);
                    gl.uniform1f(locations.uniforms['u_fresnel_intensity'], this._fresnelIntensity);
                    gl.uniform3fv(locations.uniforms['u_fresnel_color'], this._fresnelColorRgb);

                    gl.uniform1f(locations.uniforms['u_iridescence_enabled'], this._iridescenceEnabled ? 1.0 : 0.0);
                    gl.uniform1f(locations.uniforms['u_iridescence_intensity'], this._iridescenceIntensity);
                    gl.uniform1f(locations.uniforms['u_iridescence_speed'], this._iridescenceSpeed);

                    gl.uniform1f(locations.uniforms['u_prism_edge_intensity'], this._prismEdgeIntensity);
                    gl.uniform1f(locations.uniforms['u_prism_edge_thinness'], this._prismEdgeThinness);
                    gl.uniform1f(locations.uniforms['u_prism_edge_spread'], this._prismEdgeSpread);
                    gl.uniform1f(locations.uniforms['u_prism_edge_speed'], this._prismEdgeSpeed);
                    gl.uniform1f(locations.uniforms['u_prism_edge_ripple'], this._prismEdgeRipple);

                    gl.uniform1f(locations.uniforms['u_bloom_intensity'], this._bloomIntensity);
                    gl.uniform1f(locations.uniforms['u_bloom_threshold'], this._bloomThreshold);
                    gl.uniform1f(locations.uniforms['u_chromatic_aberration'], this._chromaticAberration);
                    gl.uniform1f(locations.uniforms['u_silhouette_fade'], this._silhouetteFade);
                    gl.uniform1f(locations.uniforms['u_cylinder_fade'], this._cylinderFade);
                    gl.uniform1f(locations.uniforms['u_ribbon_fade'], this._ribbonFade);
                    gl.uniform1f(locations.uniforms['u_flat_shading'], this._flatShading ? 1.0 : 0.0);

                    this._uniformsDirty = false;
                    this._yOffsetDirty = false;
                }

                // Regenerate the procedural texture when needed. Both modes
                // produce a texture; they differ only in how it is drawn. A bake
                // whose program is still linking keeps the current texture.
                if (this._textureNeedsUpdate && this._enableProceduralTexture) {
                    if (this._bakeProgramLinking(gl)) {
                        awaitingLink = true;
                    } else {
                        if (this._proceduralTexture) {
                            gl.deleteTexture(this._proceduralTexture);
                        }
                        this._proceduralTexture = this._createProceduralTexture(gl);
                        this._textureNeedsUpdate = false;
                        this._textureDirty = true;
                    }
                }

                // Procedural texture binding — only when texture changes
                if (this._textureDirty && this._proceduralTexture) {
                    gl.activeTexture(gl.TEXTURE1);
                    gl.bindTexture(gl.TEXTURE_2D, this._proceduralTexture);
                    gl.uniform1i(locations.uniforms['u_procedural_texture'], 1);
                    this._textureDirty = false;
                }

                // Color update — only when colors have changed
                if (this._colorsChanged) {
                    this._colorsChanged = false;

                    for (let i = 0; i < COLORS_COUNT; i++) {
                        if (i < this._colors.length) {
                            const c = this._colors[i];
                            const rgb = this._cachedColorRgb[i] || [0, 0, 0];
                            gl.uniform1f(locations.uniforms[`u_colors[${i}].is_active`], c.enabled ? 1.0 : 0.0);
                            gl.uniform3fv(locations.uniforms[`u_colors[${i}].color`], rgb);
                            // Defaults to 1, not 0: every config written before this
                            // existed omits it, and 0 would render them as a flat
                            // base colour.
                            gl.uniform1f(locations.uniforms[`u_colors[${i}].influence`], c.influence ?? 1);
                        } else {
                            gl.uniform1f(locations.uniforms[`u_colors[${i}].is_active`], 0.0);
                        }
                    }

                    gl.uniform1i(locations.uniforms['u_colors_count'], COLORS_COUNT);
                }
            }


            // Draw scene
            gl.clearColor(
                this._backgroundColorRgb[0],
                this._backgroundColorRgb[1],
                this._backgroundColorRgb[2],
                this._backgroundAlpha
            );
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

            if (this._wireframe) {
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glState.buffers.wireframeIndex);
                gl.drawElements(gl.LINES, this.glState.wireframeIndexCount, indexType, 0);
                gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glState.buffers.index);
            } else {
                gl.drawElements(gl.TRIANGLES, indexCount, indexType, 0);
            }

            // Draw watermark overlay inside the canvas (skipped for licensed users)
            if (!this._licensed && !this._renderWatermark(gl)) awaitingLink = true;

            if (!this._isVisible) {
                this._parked = false;   // the visibility handlers own rescheduling
                this.requestRef = -1;
                return;
            }

            // `tick` only advances by `dt * speed`, so at speed 0 the clock behind
            // the waves, flow field, grain, iridescence and auto-rotation stands
            // still and the next frame would be pixel-identical. Park instead, and
            // let the dirty-flag setters wake us for the one frame a change needs.
            if (this._speed === 0 && !awaitingLink) {
                this._parked = true;
                this.requestRef = -1;
                return;
            }

            this.requestRef = requestAnimationFrame(render);
        };

        this._renderFrame = render;

        // Visibility optimization: pause rendering when off-screen or tab hidden
        this._visibilityObserver = new IntersectionObserver((entries) => {
            const wasVisible = this._isVisible;
            this._isVisible = entries[0].isIntersecting && document.visibilityState !== 'hidden';
            if (this._isVisible && !wasVisible) {
                lastTime = performance.now(); // Avoid time jump after resume
                this._parked = false;
                this.requestRef = requestAnimationFrame(render);
            }
        }, { threshold: 0 });
        this._visibilityObserver.observe(ref);

        this._visibilityHandler = () => {
            const wasVisible = this._isVisible;
            if (document.visibilityState === 'hidden') {
                this._isVisible = false;
            } else {
                this._isVisible = true;
                if (!wasVisible) {
                    lastTime = performance.now();
                    this._parked = false;
                    this.requestRef = requestAnimationFrame(render);
                }
            }
        };
        document.addEventListener('visibilitychange', this._visibilityHandler);

        const setSize = (cssWidth: number, cssHeight: number, fromObserver: boolean = false) => {

            // A canvas with no CSS sizing takes its layout size from the width and
            // height attributes. Scaling the drawing buffer would then shrink the
            // element, the observer would report the smaller box, and it would
            // shrink again. That echo is an observed size that both differs from the
            // size we last acted on and exactly matches the buffer we just wrote —
            // detect it once and stop scaling.
            if (fromObserver && this._renderScale !== 1 && this._cssWidth > 0
                && cssWidth !== this._cssWidth
                && cssWidth === this._ref.width && cssHeight === this._ref.height) {
                console.warn("NeatGradient: ignoring renderScale — the canvas takes its size from its width/height attributes. Size it with CSS to use renderScale.");
                this._renderScale = 1;
                // Restore the size the element had before we shrank it, rather than
                // adopting the shrunken one.
                cssWidth = this._cssWidth;
                cssHeight = this._cssHeight;
            }

            this._cssWidth = cssWidth;
            this._cssHeight = cssHeight;

            const width = Math.max(1, Math.round(cssWidth * this._renderScale));
            const height = Math.max(1, Math.round(cssHeight * this._renderScale));

            // Skip if dimensions haven't changed — setting canvas.width or
            // canvas.height (even to the same value) clears the WebGL
            // backbuffer, causing a visible 1-frame blank flash.
            if (this._ref.width === width && this._ref.height === height) return;

            const { gl, camera } = this.glState;

            // Update canvas buffer dimensions to match layout size
            this._ref.width = width;
            this._ref.height = height;

            gl.viewport(0, 0, width, height);

            updateCamera(camera, width, height, PLANE_WIDTH, PLANE_HEIGHT, this._shapeType, this._cameraZoom);

            // Recompute projection matrix on resize
            this._uploadProjection();
            this._uniformsDirty = true;

            // Mesh density follows the canvas, so a big size change rebuilds it
            if (this._segmentsFor(this._meshBase, width, height) !== this._segmentsInUse) {
                this._updateGeometry();
            }

            // Immediately redraw so the cleared backbuffer is never visible
            // as a blank frame. The next scheduled rAF will simply overwrite
            // this with the next animation tick.
            render();
        };

        this._applySize = setSize;

        // Debounce resize to prevent excessive operations
        // Dimensions are extracted from contentRect immediately (no layout cost)
        // and captured in the closure for the debounced callback.
        this.sizeObserver = new ResizeObserver((entries) => {
            const entry = entries[entries.length - 1];
            const width = Math.round(entry.contentRect.width);
            const height = Math.round(entry.contentRect.height);
            if (this._resizeTimeoutId !== null) {
                clearTimeout(this._resizeTimeoutId);
            }
            this._resizeTimeoutId = window.setTimeout(() => {
                setSize(width, height, true);
                this._resizeTimeoutId = null;
                // Invalidate watermark rect cache so it's refreshed
                // on next mouse event without forcing a reflow
                this._wmCachedRect = null;
            }, 100); // Wait 100ms after last resize event
        });

        this.sizeObserver.observe(ref);


        render();
    }

    destroy() {
        this._destroyed = true;
        cancelAnimationFrame(this.requestRef);
        this.sizeObserver.disconnect();

        // Cleanup visibility observers
        if (this._visibilityObserver) {
            this._visibilityObserver.disconnect();
            this._visibilityObserver = null;
        }
        if (this._visibilityHandler) {
            document.removeEventListener('visibilitychange', this._visibilityHandler);
            this._visibilityHandler = null;
        }

        // Clear resize timeout
        if (this._resizeTimeoutId !== null) {
            clearTimeout(this._resizeTimeoutId);
            this._resizeTimeoutId = null;
        }

        // Remove watermark click/hover listeners
        if (this._wmClickHandler) {
            document.removeEventListener('click', this._wmClickHandler, true);
            this._wmClickHandler = null;
        }
        if (this._wmMoveHandler) {
            document.removeEventListener('mousemove', this._wmMoveHandler);
            this._wmMoveHandler = null;
        }

        // Cleanup WebGL resources
        if (this.glState) {
            const gl = this.glState.gl;
            this._deleteProgram(gl, this.glState.program);
            gl.deleteBuffer(this.glState.buffers.position);
            gl.deleteBuffer(this.glState.buffers.normal);
            gl.deleteBuffer(this.glState.buffers.uv);
            gl.deleteBuffer(this.glState.buffers.index);
            gl.deleteBuffer(this.glState.buffers.wireframeIndex);

            // Cleanup watermark resources
            if (this._watermarkProgram) this._deleteProgram(gl, this._watermarkProgram);
            if (this._watermarkTexture) gl.deleteTexture(this._watermarkTexture);
            if (this._watermarkBuffer) gl.deleteBuffer(this._watermarkBuffer);
            if (this._watermarkTexCoordBuffer) gl.deleteBuffer(this._watermarkTexCoordBuffer);
            // Cleanup VAOs
            const gl2 = gl as WebGL2RenderingContext;
            if (gl2.deleteVertexArray) {
                if (this._gradientVAO) gl2.deleteVertexArray(this._gradientVAO);
                if (this._watermarkVAO) gl2.deleteVertexArray(this._watermarkVAO);
            }

        }
        if (this.glState) {
            const g = this.glState.gl;
            // Programs destroyed while still linking. The first gradient program is
            // also `glState.program`, deleted above.
            for (const pending of [this._pendingGradient, this._pendingBake]) {
                if (!pending) continue;
                g.deleteShader(pending.vertex);
                g.deleteShader(pending.fragment);
                if (pending.program !== this.glState.program) this._deleteProgram(g, pending.program);
            }
            this._pendingGradient = null;
            this._pendingBake = null;
            if (this._bakeProgram) { g.deleteProgram(this._bakeProgram); this._bakeProgram = null; }
            if (this._bakeQuad) { g.deleteBuffer(this._bakeQuad); this._bakeQuad = null; }
            if (this._bakeFbo) { g.deleteFramebuffer(this._bakeFbo); this._bakeFbo = null; }
            if (this._bakeVao) { (g as WebGL2RenderingContext).deleteVertexArray(this._bakeVao); this._bakeVao = null; }
            if (this._shapeTexture) {
                this.glState.gl.deleteTexture(this._shapeTexture);
                this._shapeTexture = null;
            }
            if (this._auxTexture) {
                this.glState.gl.deleteTexture(this._auxTexture);
                this._auxTexture = null;
            }
        }
        if (this._proceduralTexture && this.glState) {
            this.glState.gl.deleteTexture(this._proceduralTexture);
        }
    }

    // ── Manual getters/setters (special logic) ──

    get colors(): NeatColor[] {
        return this._colors;
    }
    set colors(colors: NeatColor[]) {
        this._uniformsDirty = true;
        this._colors = colors;
        this._cachedColorRgb = colors.map(c => this._hexToRgb(c.color));
        this._colorsChanged = true;
    }

    get grainScale(): number {
        return this._grainScale;
    }
    set grainScale(grainScale: number) {
        this._uniformsDirty = true;
        this._grainScale = grainScale == 0 ? 1 : grainScale;
    }

    get renderScale(): number {
        return this._renderScale;
    }

    set renderScale(value: number) {
        const next = Math.min(Math.max(value, 0.1), 3);
        if (this._renderScale === next) return;
        this._renderScale = next;
        if (this._applySize && this._cssWidth > 0) {
            this._applySize(this._cssWidth, this._cssHeight);
        }
    }

    get resolution(): number {
        return this._resolution;
    }
    set resolution(resolution: number) {
        if (this._resolution === resolution) return;
        this._resolution = resolution;
        this._updateGeometry();
    }

    get antialias(): boolean {
        return this._antialias;
    }
    set antialias(antialias: boolean) {
        if (this._antialias === antialias) return;
        this._antialias = antialias;
        console.warn("NeatGradient: Changing 'antialias' at runtime is not supported because the WebGL context is already created. Recreate the NeatGradient instance to apply this change.");
    }

    get backgroundColor(): string {
        return this._backgroundColor;
    }
    set backgroundColor(backgroundColor: string) {
        this._uniformsDirty = true;
        this._backgroundColor = backgroundColor;
        this._backgroundColorRgb = this._hexToRgb(backgroundColor);
    }

    get yOffset(): number {
        return this._yOffset;
    }
    set yOffset(yOffset: number) {
        if (this._yOffset !== yOffset) {
            this._yOffsetDirty = true;
            this._yOffset = yOffset;
        }
    }

    /**
     * How the procedural texture is produced.
     *
     * `bitmap` (default) draws the shapes through Canvas2D at a fixed 1024px.
     * `baked` rasterizes them analytically on the GPU instead, at a resolution
     * derived from the canvas, so edges get exact coverage rather than landing
     * on a coarse grid. Both end up as an ordinary mipmapped texture, so the
     * runtime cost is identical — the difference is how sharp it is, and how
     * long generation takes (the GPU bake is the faster of the two).
     *
     * `baked` needs WebGL2; it falls back to `bitmap` otherwise. Squiggles are
     * not supported when baking. Read `activeTextureMode` for what is in use.
     */
    get textureMode(): 'bitmap' | 'baked' {
        return this._textureMode;
    }
    set textureMode(value: 'bitmap' | 'baked') {
        const next = value === 'baked' ? 'baked' : 'bitmap';
        if (this._textureMode === next) return;
        this._textureMode = next;
        this._bakeWarned = false;
        if (this._enableProceduralTexture) this._textureNeedsUpdate = true;
    }

    /** Resolution of the baked texture. 0 derives it from the canvas size. */
    get textureBakeResolution(): number {
        return this._textureBakeResolution;
    }
    set textureBakeResolution(value: number) {
        if (this._textureBakeResolution === value) return;
        this._textureBakeResolution = value;
        if (this._enableProceduralTexture) this._textureNeedsUpdate = true;
    }

    /**
     * Multiplier on the antialiasing filter width used while baking, in output
     * texels. 1 gives exact single-texel coverage; raise it to soften.
     */
    get bakeEdgeSoftness(): number {
        return this._bakeEdgeSoftness;
    }
    set bakeEdgeSoftness(value: number) {
        if (this._bakeEdgeSoftness === value) return;
        this._bakeEdgeSoftness = value;
        if (this._enableProceduralTexture) this._textureNeedsUpdate = true;
    }

    /** The mode actually in use, which falls back to `bitmap` if baking is unsupported. */
    get activeTextureMode(): 'bitmap' | 'baked' {
        return this._activeTextureMode;
    }

    get enableProceduralTexture(): boolean {
        return this._enableProceduralTexture;
    }
    set enableProceduralTexture(value: boolean) {
        this._uniformsDirty = true;
        this._enableProceduralTexture = value;
        if (value && !this._proceduralTexture) {
            this._textureNeedsUpdate = true;
        }
    }

    _updateGeometry() {
        if (!this.glState) return;
        const gl = this.glState.gl;
        const segments = this._segmentsFor(this._meshBase, this._ref.width, this._ref.height);
        this._segmentsInUse = segments;

        let geometry;
        if (this._shapeType === 'sphere') {
            geometry = generateSphereGeometry(this._sphereRadius, segments, segments);
        } else if (this._shapeType === 'torus') {
            geometry = generateTorusGeometry(this._torusRadius, this._torusTube, segments, segments);
        } else if (this._shapeType === 'cylinder') {
            geometry = generateCylinderGeometry(this._cylinderRadius, this._cylinderRadius, this._cylinderHeight, segments, segments);
        } else if (this._shapeType === 'ribbon') {
            geometry = generateRibbonGeometry(PLANE_WIDTH, PLANE_HEIGHT, segments, segments, this._planeBend, this._planeTwist);
        } else {
            geometry = generatePlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT, segments, segments);
        }
        const { position, normal, uv, index, wireframeIndex } = geometry;

        gl.bindBuffer(gl.ARRAY_BUFFER, this.glState.buffers.position);
        gl.bufferData(gl.ARRAY_BUFFER, position, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.glState.buffers.normal);
        gl.bufferData(gl.ARRAY_BUFFER, normal, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ARRAY_BUFFER, this.glState.buffers.uv);
        gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glState.buffers.index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glState.buffers.wireframeIndex);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireframeIndex, gl.STATIC_DRAW);

        // Restore default bound element buffer
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glState.buffers.index);

        this.glState.indexCount = index.length;
        this.glState.wireframeIndexCount = wireframeIndex.length;
        this.glState.indexType = (index instanceof Uint32Array) ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;

        // Keep camera updated with the new shapeType and dimensions
        const width = this._ref.width;
        const height = this._ref.height;
        updateCamera(this.glState.camera, width, height, PLANE_WIDTH, PLANE_HEIGHT, this._shapeType, this._cameraZoom);

        // Recompute projection matrix
        this._uploadProjection();

        this._uniformsDirty = true;
    }

    /**
     * Uploads the camera's projection to the gradient program. Before the first
     * program has linked there is nothing to upload to, and touching it would wait
     * for the link; `_wireProgram` uploads the camera as it stands by then.
     */
    _uploadProjection() {
        if (!this._initialized) return;
        const gl = this.glState.gl;
        const projLoc = this.glState.locations.uniforms["projectionMatrix"];
        gl.useProgram(this.glState.program);
        if (projLoc) gl.uniformMatrix4fv(projLoc, false, this.glState.camera.projectionMatrix.elements);
    }

    _hexToRgb(hex: string): [number, number, number] {
        const bigint = parseInt(hex.replace('#', ''), 16);
        return [
            ((bigint >> 16) & 255) / 255.0,
            ((bigint >> 8) & 255) / 255.0,
            (bigint & 255) / 255.0
        ];
    }

    _initScene(resolution: number, preserveDrawingBuffer: boolean = false): WebGLState {

        // Use the canvas element's own width/height attributes if already set
        // by the consumer (e.g. via CSS + width/height attributes).  Fall back
        // to reading layout dimensions only once, batching reads before writes
        // to avoid a read→write→read forced-reflow cycle.
        let cssWidth = this._ref.width;
        let cssHeight = this._ref.height;
        if (cssWidth === 0 || cssHeight === 0 || (cssWidth === 300 && cssHeight === 150)) {
            // Default canvas size (300×150) means the consumer hasn't set
            // explicit dimensions — read layout once, then write.
            cssWidth = this._ref.clientWidth || 300;
            cssHeight = this._ref.clientHeight || 150;
        }
        this._cssWidth = cssWidth;
        this._cssHeight = cssHeight;

        const width = Math.max(1, Math.round(cssWidth * this._renderScale));
        const height = Math.max(1, Math.round(cssHeight * this._renderScale));
        this._ref.width = width;
        this._ref.height = height;

        const gl2 = this._ref.getContext("webgl2", { alpha: true, preserveDrawingBuffer, antialias: this._antialias });
        const gl = gl2 || this._ref.getContext("webgl", { alpha: true, preserveDrawingBuffer, antialias: this._antialias });

        if (!gl) {
            throw new Error("WebGL not supported");
        }

        this._isWebGL2 = !!gl2;

        const ext = gl.getExtension("OES_standard_derivatives");
        gl.getExtension("OES_element_index_uint");
        this._parallelCompile = gl.getExtension("KHR_parallel_shader_compile");

        this._derivativesSupported = this._isWebGL2 || !!ext;

        gl.viewport(0, 0, width, height);

        // Generate parametric geometry based on shapeType, at a density the canvas
        // can actually show (see _segmentsFor)
        const segments = this._segmentsFor(this._meshBase, width, height);
        this._segmentsInUse = segments;

        let geometry;
        if (this._shapeType === 'sphere') {
            geometry = generateSphereGeometry(this._sphereRadius, segments, segments);
        } else if (this._shapeType === 'torus') {
            geometry = generateTorusGeometry(this._torusRadius, this._torusTube, segments, segments);
        } else if (this._shapeType === 'cylinder') {
            geometry = generateCylinderGeometry(this._cylinderRadius, this._cylinderRadius, this._cylinderHeight, segments, segments);
        } else if (this._shapeType === 'ribbon') {
            geometry = generateRibbonGeometry(PLANE_WIDTH, PLANE_HEIGHT, segments, segments, this._planeBend, this._planeTwist);
        } else {
            geometry = generatePlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT, segments, segments);
        }
        const { position, normal, uv, index, wireframeIndex } = geometry;

        const positionBuffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, position, gl.STATIC_DRAW);

        const normalBuffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, normal, gl.STATIC_DRAW);

        const uvBuffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);

        const indexBuffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);

        const wireframeIndexBuffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wireframeIndexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, wireframeIndex, gl.STATIC_DRAW);

        // Rebind the triangle index buffer as default
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);

        // Issued, not read back: the first frame wires it up once it has linked
        // (see _startProgram and _completeStartup).
        this._pendingGradient = this._compileProgram(gl);
        const program = this._pendingGradient.program;

        const camera = new OrthographicCamera(0, 0, 0, 0, 0, 1000);
        camera.position = [0, 0, 5];
        updateCamera(camera, width, height, PLANE_WIDTH, PLANE_HEIGHT, this._shapeType, this._cameraZoom);

        // Define attributes, at the slots _compileProgram binds before linking —
        // which is what lets this happen before the link has finished.
        const aPosition = GRADIENT_ATTRIBUTES.indexOf("position");
        const aNormal = GRADIENT_ATTRIBUTES.indexOf("normal");
        const aUv = GRADIENT_ATTRIBUTES.indexOf("uv");

        // WebGL2 keeps that state in the gradient's own vertex array, so the bake
        // and watermark passes switch away and back with one call each.
        if (gl2) {
            this._gradientVAO = gl2.createVertexArray();
            gl2.bindVertexArray(this._gradientVAO);
        }

        gl.enableVertexAttribArray(aPosition);
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

        gl.enableVertexAttribArray(aNormal);
        gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);

        gl.enableVertexAttribArray(aUv);
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);

        // modelViewMatrix is set dynamically in the render loop. The projection,
        // the other uniforms and their locations wait for the link (_wireProgram).
        const locations: WebGLState["locations"] = {
            attributes: { position: aPosition, normal: aNormal, uv: aUv },
            uniforms: {}
        };

        // Enable alpha blending
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.DEPTH_TEST);

        return {
            gl,
            program,
            buffers: {
                position: positionBuffer,
                normal: normalBuffer,
                uv: uvBuffer,
                index: indexBuffer,
                wireframeIndex: wireframeIndexBuffer
            },
            locations,
            camera,
            indexCount: index.length,
            wireframeIndexCount: wireframeIndex.length,
            indexType: (index instanceof Uint32Array) ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT
        };
    }



    /** Uniform locations belong to a program, so they are re-resolved on every recompile. */
    _resolveProgramLocations(
        gl: WebGLRenderingContext | WebGL2RenderingContext,
        program: WebGLProgram,
        locations: WebGLState["locations"]
    ) {
        const uniformsList = [
            "projectionMatrix", "modelViewMatrix",
            "u_time", "u_resolution", "u_color_pressure", "u_wave_frequency_x", "u_wave_frequency_y",
            "u_wave_amplitude", "u_wave2_frequency_x", "u_wave2_frequency_y", "u_wave2_amplitude",
            "u_wave2_speed", "u_wave2_angle",
            "u_colors_count", "u_plane_width", "u_plane_height", "u_shadows",
            "u_highlights", "u_grain_intensity", "u_grain_sparsity", "u_grain_scale", "u_grain_speed",
            "u_flow_distortion_a", "u_flow_distortion_b", "u_flow_scale", "u_flow_ease", "u_flow_enabled",
            "u_y_offset", "u_y_offset_wave_multiplier", "u_y_offset_color_multiplier", "u_y_offset_flow_multiplier",

            "u_procedural_texture", "u_enable_procedural_texture", "u_texture_ease", "u_transparent_texture_void", "u_saturation", "u_brightness", "u_color_blending",
            "u_domain_warp_enabled", "u_domain_warp_intensity", "u_domain_warp_scale",
            "u_vignette_intensity", "u_vignette_radius",
            "u_fresnel_enabled", "u_fresnel_power", "u_fresnel_intensity", "u_fresnel_color",
            "u_iridescence_enabled", "u_iridescence_intensity", "u_iridescence_speed",
            "u_prism_edge_intensity", "u_prism_edge_thinness", "u_prism_edge_spread", "u_prism_edge_speed",
            "u_prism_edge_ripple",
            "u_bloom_intensity", "u_bloom_threshold", "u_chromatic_aberration",
            "u_shape_type", "u_silhouette_fade", "u_cylinder_fade", "u_ribbon_fade", "u_flat_shading",

            "u_neat_shapes", "u_neat_aux", "u_neat_grid_dim", "u_neat_items_row",
            "u_neat_stripes_row", "u_neat_stripe_count", "u_neat_stripe_lut_row", "u_neat_tile",
            "u_neat_bg0", "u_neat_bg1", "u_neat_base", "u_neat_void_alpha",
            "u_neat_edge_softness", "u_neat_seam_blend"
        ];

        uniformsList.forEach(name => {
            locations.uniforms[name] = gl.getUniformLocation(program, name);
        });

        // Add colors uniforms manually
        for (let i = 0; i < COLORS_COUNT; i++) {
            locations.uniforms[`u_colors[${i}].is_active`] = gl.getUniformLocation(program, `u_colors[${i}].is_active`);
            locations.uniforms[`u_colors[${i}].color`] = gl.getUniformLocation(program, `u_colors[${i}].color`);
            locations.uniforms[`u_colors[${i}].influence`] = gl.getUniformLocation(program, `u_colors[${i}].influence`);
        }

        locations.attributes.position = gl.getAttribLocation(program, "position");
        locations.attributes.normal = gl.getAttribLocation(program, "normal");
        locations.attributes.uv = gl.getAttribLocation(program, "uv");
    }

    /** Compiles and links the gradient program. */
    /**
     * Identifies the shader variant the current config needs. Compared each time a
     * property changes; a different key means a recompile.
     */
    _shaderFeatureKey(): string {
        return [
            this._flatShading,
            this._flowEnabled,
            this._enableProceduralTexture,
            this._domainWarpEnabled,
            this._fresnelEnabled,
            this._iridescenceEnabled,
            this._secondaryWaveEnabled,
            this._prismEdgeEnabled,
            this._vignetteIntensity > 0,
            this._bloomIntensity > 0,
            this._chromaticAberration > 0,
            this._grainIntensity > 0
        ].map((on) => (on ? "1" : "0")).join("");
    }

    /**
     * Feature flags as compile-time constants rather than uniforms.
     *
     * Every effect used to be a runtime branch on a uniform, so a plain two-colour
     * gradient still carried the domain-warp fbm calls, the triplanar texture taps,
     * fresnel, iridescence, bloom and the 3D shading path in its instruction stream
     * — costing register pressure and occupancy on mobile GPUs even when skipped.
     * Feeding the flags in as constants lets the compiler fold the conditions and
     * drop the dead half outright. Toggling a feature recompiles, which is fine for
     * something that changes on a click rather than per frame.
     */
    _buildShaderDefines(): string {
        const flag = (name: string, on: boolean) => `#define ${name} ${on ? "1.0" : "0.0"}\n`;
        return flag("NEAT_FLAT_SHADING", this._flatShading)
            + flag("NEAT_FLOW_ENABLED", this._flowEnabled)
            + flag("NEAT_PROC_TEXTURE_ENABLED", this._enableProceduralTexture)
            + flag("NEAT_DOMAIN_WARP_ENABLED", this._domainWarpEnabled)
            + flag("NEAT_FRESNEL_ENABLED", this._fresnelEnabled)
            + flag("NEAT_IRIDESCENCE_ENABLED", this._iridescenceEnabled)
            + flag("NEAT_SECONDARY_WAVE_ENABLED", this._secondaryWaveEnabled)
            + flag("NEAT_PRISM_EDGE_ENABLED", this._prismEdgeEnabled)
            + flag("NEAT_VIGNETTE_ENABLED", this._vignetteIntensity > 0)
            + flag("NEAT_BLOOM_ENABLED", this._bloomIntensity > 0)
            + flag("NEAT_CHROMATIC_ENABLED", this._chromaticAberration > 0)
            + flag("NEAT_GRAIN_ENABLED", this._grainIntensity > 0);
    }

    /**
     * Starts building a program for the current feature set. The render loop swaps
     * it in once it has linked and draws with the current one until then, so a
     * toggle does not stall the page while the driver compiles. Attribute
     * locations are pinned (GRADIENT_ATTRIBUTES), so the vertex buffers and the VAO
     * stay valid across the swap.
     */
    _rebuildProgram() {
        const gl = this.glState.gl;
        // A variant still linking from an earlier toggle is already out of date.
        const stale = this._pendingGradient;
        if (stale) {
            gl.deleteShader(stale.vertex);
            gl.deleteShader(stale.fragment);
            this._deleteProgram(gl, stale.program);
        }
        this._pendingGradient = this._compileProgram(gl);
    }

    /** Issues the gradient program for the current feature set. See _startProgram. */
    _compileProgram(gl: WebGLRenderingContext | WebGL2RenderingContext): PendingProgram {
        const defines = this._buildShaderDefines();
        this._shaderKey = this._shaderFeatureKey();
        const vertShaderSourceCombined = defines + buildVertUniforms() + "\n" + buildNoise() + "\n" + buildColorFunctions() + "\n" + vertexShaderSource;
        const fragShaderSourceCombined = defines + buildFragUniforms() + "\n" + buildColorFunctions() + "\n" + buildNoise() + "\n" + fragmentShaderSource;
        return this._startProgram(gl, vertShaderSourceCombined, fragShaderSourceCombined, GRADIENT_ATTRIBUTES);
    }

    /**
     * Issues a program's compile and link without reading anything back.
     *
     * `compileShader` and `linkProgram` only queue work for the driver. The first
     * read after them — a compile or link status, a uniform or attribute location —
     * is what makes the main thread wait for the driver to finish, and on a cold
     * shader cache that was one uninterrupted task: ~300ms for the gradient and bake
     * programs on an M2 Pro, and several times that on a phone. So nothing is read
     * here. Attribute slots are bound before the link instead of looked up after it.
     * `_linked` asks whether the program is done without waiting for it.
     */
    _startProgram(
        gl: WebGLRenderingContext | WebGL2RenderingContext,
        vertexSource: string,
        fragmentSource: string,
        attributes: string[]
    ): PendingProgram {
        const vertex = gl.createShader(gl.VERTEX_SHADER)!;
        gl.shaderSource(vertex, vertexSource);
        gl.compileShader(vertex);

        const fragment = gl.createShader(gl.FRAGMENT_SHADER)!;
        gl.shaderSource(fragment, fragmentSource);
        gl.compileShader(fragment);

        const program = gl.createProgram()!;
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        attributes.forEach((name, slot) => gl.bindAttribLocation(program, slot, name));
        gl.linkProgram(program);

        return { program, vertex, fragment, vertexSource, fragmentSource };
    }

    /**
     * Whether a program has finished compiling and linking, asked without waiting.
     *
     * With KHR_parallel_shader_compile the driver does that work off the main thread
     * and this polls it. Without the extension it always answers yes, and the first
     * read afterwards waits for the driver exactly as it always did.
     */
    _linked(gl: WebGLRenderingContext | WebGL2RenderingContext, program: WebGLProgram): boolean {
        const parallel = this._parallelCompile;
        // A lost context reports completion rather than leaving callers waiting.
        return !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR) !== false;
    }

    /**
     * Deletes a program, but never while it is still linking.
     *
     * Chrome frees a deleted program's name straight away and hands it to the
     * next `createProgram` on the context while the driver is still finishing the
     * old link under it; the new program's queries then fail with
     * GL_INVALID_VALUE "Program object expected". Destroying a gradient mid-link
     * and building another on the same canvas does exactly that — React
     * StrictMode's mount, unmount, mount — and so does toggling a feature again
     * before the previous variant has linked. A program still linking is deleted
     * from a later task instead, once it has finished. Works after destroy().
     */
    _deleteProgram(gl: WebGLRenderingContext | WebGL2RenderingContext, program: WebGLProgram) {
        if (this._linked(gl, program)) {
            gl.deleteProgram(program);
        } else {
            setTimeout(() => this._deleteProgram(gl, program), 16);
        }
    }

    /**
     * Finishes what the constructor started, once every program it issued has
     * linked: the gradient's and, for a baked texture, the bake's. False while
     * either is still linking. The watermark is not waited for: it is only built
     * when it will be shown, and draws from the first frame its program is ready.
     */
    _completeStartup(): boolean {
        const gl = this.glState.gl;
        const gradient = this._pendingGradient;
        if (gradient && !this._linked(gl, gradient.program)) return false;
        if (this._pendingBake && !this._linked(gl, this._pendingBake.program)) return false;
        if (gradient) {
            this._pendingGradient = null;
            this._wireProgram(gl, gradient);
        }
        this._initialized = true;
        return true;
    }

    /**
     * Makes a linked gradient program current: reports what its compile and link
     * said, uploads the uniforms that never change, and resolves its locations,
     * which belong to a program and so are needed again after every recompile.
     */
    _wireProgram(gl: WebGLRenderingContext | WebGL2RenderingContext, pending: PendingProgram) {
        const { program, vertex, fragment } = pending;
        if (!gl.getShaderParameter(vertex, gl.COMPILE_STATUS)) {
            console.log("VERTEX_SHADER_ERROR_START");
            console.log("Vertex shader error: ", gl.getShaderInfoLog(vertex));
            console.log("GL Error Code:", gl.getError());
            console.log("Vertex Shader Source Dump:");
            console.log(pending.vertexSource.split('\n').map((line, i) => `${i + 1}: ${line}`).join('\n'));
            console.log("VERTEX_SHADER_ERROR_END");
        }
        if (!gl.getShaderParameter(fragment, gl.COMPILE_STATUS)) {
            console.log("FRAGMENT_SHADER_ERROR_START");
            console.log("Fragment shader error: ", gl.getShaderInfoLog(fragment));
            console.log("GL Error Code:", gl.getError());
            console.log("Fragment Shader Source Dump:");
            console.log(pending.fragmentSource.split('\n').map((line, i) => `${i + 1}: ${line}`).join('\n'));
            console.log("FRAGMENT_SHADER_ERROR_END");
        }
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.log("PROGRAM_LINK_ERROR_START");
            console.log("Program linking error: ", gl.getProgramInfoLog(program));
            console.log("GL Error Code:", gl.getError());
            console.log("PROGRAM_LINK_ERROR_END");
        }
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);

        this.glState.program = program;
        gl.useProgram(program);

        const projLoc = gl.getUniformLocation(program, "projectionMatrix");
        if (projLoc) gl.uniformMatrix4fv(projLoc, false, this.glState.camera.projectionMatrix.elements);
        const planeWidthLoc = gl.getUniformLocation(program, "u_plane_width");
        if (planeWidthLoc) gl.uniform1f(planeWidthLoc, PLANE_WIDTH);
        const planeHeightLoc = gl.getUniformLocation(program, "u_plane_height");
        if (planeHeightLoc) gl.uniform1f(planeHeightLoc, PLANE_HEIGHT);
        const colorsCountLoc = gl.getUniformLocation(program, "u_colors_count");
        if (colorsCountLoc) gl.uniform1i(colorsCountLoc, COLORS_COUNT);

        this.glState.locations.uniforms = {};
        this._resolveProgramLocations(gl, program, this.glState.locations);

        // A new program needs every uniform uploaded on its first frame
        this._uniformsDirty = true;
        this._colorsChanged = true;
        this._textureDirty = true;
    }

    /**
     * Builds the pattern description from the current config.
     *
     * Both render modes go through this, so a given `textureSeed` describes the
     * same artwork whether it ends up rasterized into a bitmap or compiled into
     * the shader.
     */
    _buildPattern(size: number): Pattern | null {
        return generatePattern({
            size,
            seed: this._textureSeed,
            colors: this._colors,
            colorBlending: this._textureColorBlending,
            baseColor: this._proceduralBackgroundColor || "#000000",
            tile: this._shapeType !== 'plane',
            transparentVoid: this._transparentTextureVoid,
            voidLikelihood: this._textureVoidLikelihood,
            voidWidthMin: this._textureVoidWidthMin,
            voidWidthMax: this._textureVoidWidthMax,
            bandDensity: this._textureBandDensity,
            triangles: this._textureShapeTriangles,
            circles: this._textureShapeCircles,
            bars: this._textureShapeBars,
            squiggles: this._textureShapeSquiggles
        });
    }

    /**
     * Chooses the bake resolution.
     *
     * The old Canvas2D path used a hardcoded 1024 whether it was backing a
     * 600px divider or a 5K hero, which is most of why the texture looked soft
     * when magnified. Scaling with the canvas costs nothing at generation time
     * and is what actually buys the sharpness.
     */
    _bakeResolution(): number {
        if (this._textureBakeResolution > 0) return this._textureBakeResolution;
        const longest = Math.max(this._ref.width || 0, this._ref.height || 0, 1);
        // Round up to a power of two: mipmaps plus REPEAT wrapping want one, and
        // it keeps the memory step predictable.
        const target = Math.pow(2, Math.ceil(Math.log2(longest * 1.5)));
        // Capped at 2048 by default: RGBA8 plus mipmaps is ~22MB there, and a
        // page can hold several instances, each with its own context and so its
        // own copy — textures cannot be shared across WebGL contexts. 4096 is
        // ~89MB apiece, which is opt-in territory via textureBakeResolution.
        return Math.min(2048, Math.max(1024, target));
    }

    /** Issues the bake program's compile and link, once per context. See _startProgram. */
    _startBakeProgram(gl: WebGL2RenderingContext) {
        if (this._bakeProgram || this._pendingBake) return;
        this._pendingBake = this._startProgram(gl, PATTERN_BAKE_VERT, buildPatternBakeFrag(), ["a_pos"]);
    }

    /** Whether the next texture is a bake whose program has not linked yet. */
    _bakeProgramLinking(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
        return this._resolveTextureMode() === 'baked'
            && this._ensureBakePipeline(gl as WebGL2RenderingContext) === "linking";
    }

    /**
     * Readies the bake program, its quad and its framebuffer, once per context.
     * "linking" while the program has not linked yet: the caller keeps the texture
     * it has and asks again on the next frame.
     */
    _ensureBakePipeline(gl: WebGL2RenderingContext): "ready" | "linking" | "failed" {
        if (this._bakeProgram) return "ready";

        this._startBakeProgram(gl);
        const pending = this._pendingBake!;
        if (!this._linked(gl, pending.program)) return "linking";
        this._pendingBake = null;

        const { program, vertex, fragment } = pending;
        let compiled = true;
        for (const [sh, src] of [[vertex, pending.vertexSource], [fragment, pending.fragmentSource]] as const) {
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                console.log("NEAT_BAKE_SHADER_ERROR_START");
                console.log(gl.getShaderInfoLog(sh));
                console.log(src.split("\n").map((l, i) => `${i + 1}: ${l}`).join("\n"));
                console.log("NEAT_BAKE_SHADER_ERROR_END");
                compiled = false;
            }
        }
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        if (!compiled) {
            gl.deleteProgram(program);
            return "failed";
        }
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            console.log("NEAT_BAKE_LINK_ERROR:", gl.getProgramInfoLog(program));
            gl.deleteProgram(program);
            return "failed";
        }

        this._bakeProgram = program;
        for (const name of [
            "u_neat_shapes", "u_neat_aux", "u_neat_grid_dim", "u_neat_items_row",
            "u_neat_stripes_row", "u_neat_stripe_count", "u_neat_stripe_lut_row",
            "u_neat_tile", "u_neat_bg0", "u_neat_bg1", "u_neat_base",
            "u_neat_void_alpha", "u_neat_edge_softness", "u_neat_seam_blend",
            "u_neat_bake_size"
        ]) {
            this._bakeUniforms[name] = gl.getUniformLocation(program, name);
        }

        // A single oversized triangle covers the target with no seam down the
        // middle that a two-triangle quad would risk.
        //
        // It gets its own vertex array. Attribute state belongs to whichever VAO
        // is bound, and the bake runs mid-frame with the gradient's VAO active —
        // setting up the quad without switching would overwrite the gradient's
        // own attribute bindings and leave it drawing nothing.
        const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
        this._bakeVao = gl.createVertexArray();
        gl.bindVertexArray(this._bakeVao);
        this._bakeQuad = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this._bakeQuad);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindVertexArray(prevVao);

        this._bakeFbo = gl.createFramebuffer();
        return "ready";
    }

    /** Uploads the packed pattern into the two data textures the bake reads. */
    _uploadPatternData(gl: WebGL2RenderingContext, data: ReturnType<typeof buildPatternData>) {
        const upload = (tex: WebGLTexture, w: number, h: number, pixels: Float32Array) => {
            gl.bindTexture(gl.TEXTURE_2D, tex);
            // NEAREST and CLAMP_TO_EDGE: RGBA32F is not filterable without an
            // extension, and texelFetch ignores filtering anyway — but the
            // sampler still has to describe a complete texture.
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, pixels);
        };

        if (!this._shapeTexture) this._shapeTexture = gl.createTexture();
        if (!this._auxTexture) this._auxTexture = gl.createTexture();

        gl.activeTexture(gl.TEXTURE3);
        upload(this._shapeTexture!, SHAPE_TEXELS, Math.max(1, data.shapeCount), data.shapes);
        gl.activeTexture(gl.TEXTURE4);
        upload(this._auxTexture!, AUX_WIDTH, data.auxHeight, data.aux);

        const u = this._bakeUniforms;
        gl.uniform1i(u["u_neat_shapes"], 3);
        gl.uniform1i(u["u_neat_aux"], 4);
        gl.uniform1f(u["u_neat_grid_dim"], data.gridDim);
        gl.uniform1i(u["u_neat_items_row"], data.itemsRow);
        gl.uniform1i(u["u_neat_stripes_row"], data.stripesRow);
        gl.uniform1i(u["u_neat_stripe_count"], data.stripeCount);
        gl.uniform1i(u["u_neat_stripe_lut_row"], data.stripeLutRow);
        gl.uniform1f(u["u_neat_tile"], data.tile ? 1 : 0);
        gl.uniform3fv(u["u_neat_bg0"], data.background0);
        gl.uniform3fv(u["u_neat_bg1"], data.background1);
        gl.uniform3fv(u["u_neat_base"], data.baseColor);
        gl.uniform1f(u["u_neat_void_alpha"], data.voidAlpha);
        gl.uniform1f(u["u_neat_edge_softness"], this._bakeEdgeSoftness);
        gl.uniform1f(u["u_neat_seam_blend"], this._bakeSeamBlend ? 1 : 0);
    }

    /**
     * Renders the pattern analytically into a texture.
     *
     * Returns null if anything is unavailable, which puts the caller back on
     * the Canvas2D path.
     */
    _bakePatternTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
        const pattern = this._buildPattern(1024);
        if (!pattern) return null;
        // The render loop only gets here once the program has linked (see
        // _bakeProgramLinking), so anything but "ready" is a failure.
        if (this._ensureBakePipeline(gl) !== "ready") return null;

        const data = buildPatternData(pattern);

        if (!this._bakeWarned && data.droppedSquiggles > 0) {
            console.warn(
                `NeatGradient: textureMode 'baked' does not support squiggles (cubic Béziers have no closed-form distance); ${data.droppedSquiggles} dropped. Set textureShapeSquiggles to 0, or use textureMode 'bitmap'.`
            );
            this._bakeWarned = true;
        }

        const size = this._bakeResolution();

        const tex = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

        gl.useProgram(this._bakeProgram);
        this._uploadPatternData(gl, data);
        gl.uniform1f(this._bakeUniforms["u_neat_bake_size"], size);

        gl.bindFramebuffer(gl.FRAMEBUFFER, this._bakeFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteTexture(tex);
            return null;
        }

        // The bake writes finished RGBA; blending or depth would corrupt it.
        const hadBlend = gl.isEnabled(gl.BLEND);
        const hadDepth = gl.isEnabled(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.viewport(0, 0, size, size);

        const prevVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
        gl.bindVertexArray(this._bakeVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(prevVao);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        if (hadBlend) gl.enable(gl.BLEND);
        if (hadDepth) gl.enable(gl.DEPTH_TEST);
        gl.viewport(0, 0, this._ref.width, this._ref.height);

        // Mipmaps and anisotropy are the half that runtime evaluation cannot
        // have: they are what keeps the far, foreshortened end of the ribbon
        // filtered rather than shimmering.
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);

        const ext = gl.getExtension('EXT_texture_filter_anisotropic') ||
            gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
            gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
        if (ext) {
            const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
            gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, max));
        }

        // Hand the context back exactly as it was found. The bake runs partway
        // through a frame, after the render loop has already bound the gradient
        // program — leaving the bake program current would draw the rest of that
        // frame's geometry through the wrong shader.
        if (this.glState && this.glState.program) gl.useProgram(this.glState.program);
        gl.activeTexture(gl.TEXTURE0);

        return tex;
    }

    /** Resolves the requested mode against what this context can actually do. */
    _resolveTextureMode(): 'bitmap' | 'baked' {
        if (this._textureMode !== 'baked') return 'bitmap';
        if (!this._isWebGL2) {
            if (!this._bakeWarned) {
                console.warn(
                    "NeatGradient: textureMode 'baked' needs WebGL2 (texelFetch and float textures). Falling back to 'bitmap'."
                );
                this._bakeWarned = true;
            }
            return 'bitmap';
        }
        return 'baked';
    }

    _createProceduralTexture(gl: WebGLRenderingContext | WebGL2RenderingContext): WebGLTexture | null {
        this._activeTextureMode = this._resolveTextureMode();

        if (this._activeTextureMode === 'baked') {
            const baked = this._bakePatternTexture(gl as WebGL2RenderingContext);
            if (baked) return baked;
            // Anything unavailable in the bake path drops through to Canvas2D.
            this._activeTextureMode = 'bitmap';
        }

        // Texture size - 1024 provides good balance between quality and performance
        // Reduced from 2048 for better performance
        const texSize = 1024;

        if (!this._sourceCanvas) {
            this._sourceCanvas = document.createElement('canvas');
            this._sourceCanvas.width = texSize;
            this._sourceCanvas.height = texSize;
            this._sourceCtx = this._sourceCanvas.getContext('2d');
        }
        const sourceCanvas = this._sourceCanvas;
        const sCtx = this._sourceCtx;
        if (!sCtx) return null;

        if (!this._maskedCanvas) {
            this._maskedCanvas = document.createElement('canvas');
            this._maskedCanvas.width = texSize;
            this._maskedCanvas.height = texSize;
            this._maskedCtx = this._maskedCanvas.getContext('2d');
        }
        const canvas = this._maskedCanvas;
        const ctx = this._maskedCtx;
        if (!ctx) return null;

        const pattern = this._buildPattern(texSize);
        if (!pattern) return null;

        paintPattern(pattern, sourceCanvas, sCtx, ctx);

        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);

        const ext = gl.getExtension('EXT_texture_filter_anisotropic') ||
            gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
            gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
        if (ext) {
            const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
            gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, max));
        }

        return tex;
    }

    // ── Manual getters/setters (special logic) ──

    get fresnelColor(): string {
        return this._fresnelColor;
    }
    set fresnelColor(fresnelColor: string) {
        if (this._fresnelColor !== fresnelColor) {
            this._fresnelColor = fresnelColor;
            this._fresnelColorRgb = this._hexToRgb(fresnelColor);
            this._uniformsDirty = true;
        }
    }

    // Getters and Setters for 3D Shapes
    get shapeType(): 'plane' | 'sphere' | 'torus' | 'cylinder' | 'ribbon' {
        return this._shapeType;
    }
    set shapeType(val: 'plane' | 'sphere' | 'torus' | 'cylinder' | 'ribbon') {
        if (this._shapeType !== val) {
            this._shapeType = val;
            this._updateGeometry();
        }
    }

    // Camera Getters and Setters
    get cameraLock(): boolean { return this._cameraLock; }
    set cameraLock(val: boolean) {
        this._cameraLock = val;
    }

    get cameraZoom(): number { return this._cameraZoom; }
    set cameraZoom(val: number) {
        if (this._cameraZoom !== val) {
            this._cameraZoom = val;
            this._updateCameraFrustum();
        }
    }

    _updateCameraFrustum() {
        if (!this.glState) return;
        const width = this._ref.width;
        const height = this._ref.height;
        updateCamera(this.glState.camera, width, height, PLANE_WIDTH, PLANE_HEIGHT, this._shapeType, this._cameraZoom);

        this._uploadProjection();
        this._uniformsDirty = true;
    }

    /**
     * Issues the watermark shader, creates the text texture, and sets up the
     * screen-space quad buffers. Uses VAOs on WebGL2 to minimise per-frame state
     * switching (~2 calls instead of ~20).
     *
     * Only called once the watermark will be shown: at construction without a
     * license key, or when a key fails to verify. Once per instance.
     */
    private _startWatermark(): void {
        if (this._destroyed || this._watermarkProgram) return;
        const gl = this.glState.gl;
        const gl2 = gl as WebGL2RenderingContext;
        const hasVAO = typeof gl2.createVertexArray === 'function';

        // ── 1. Issue the watermark program; it links in the background (see _startProgram) ──
        const pending = this._startProgram(gl, WATERMARK_VS, WATERMARK_FS, ["a_wm_position", "a_wm_texcoord"]);
        const prog = pending.program;
        this._watermarkProgram = prog;

        // Nothing reads its compile log, so its shaders can go now.
        gl.deleteShader(pending.vertex);
        gl.deleteShader(pending.fragment);

        // ── 2. Rasterise "NEAT" text into an offscreen canvas ──
        const fontSize = 13;
        const padX = 6;
        const padY = 5;

        const measure = document.createElement('canvas').getContext('2d')!;
        measure.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
        const metrics = measure.measureText('NEAT');
        const textW = Math.ceil(metrics.width);
        const textH = fontSize;

        const cw = textW + padX * 2;
        const ch = textH + padY * 2;
        this._watermarkWidth = cw;
        this._watermarkHeight = ch;

        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d')!;

        ctx.clearRect(0, 0, cw, ch);
        ctx.shadowColor = 'rgba(0,0,0,0.4)';
        ctx.shadowBlur = 2;
        ctx.shadowOffsetX = 1;
        ctx.shadowOffsetY = 1;

        ctx.font = `bold ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fillText('NEAT', cw / 2, ch / 2);

        // ── 3. Upload as a WebGL texture ──
        const tex = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        this._watermarkTexture = tex;

        // ── 4. Create buffers ──
        const tcBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, tcBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), gl.STATIC_DRAW);
        this._watermarkTexCoordBuffer = tcBuf;

        const posBuf = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(8), gl.DYNAMIC_DRAW);
        this._watermarkBuffer = posBuf;

        // Cache attribute locations: the slots bound before the link. The texture
        // uniform needs the link, so the first draw resolves it (_renderWatermark).
        this._wmLocPos = 0;
        this._wmLocTc = 1;

        // ── 5. Set up the watermark VAO (WebGL2 only) for fast state switching ──
        if (hasVAO) {
            this._watermarkVAO = gl2.createVertexArray();
            gl2.bindVertexArray(this._watermarkVAO);
            gl.enableVertexAttribArray(this._wmLocPos);
            gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
            gl.vertexAttribPointer(this._wmLocPos, 2, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(this._wmLocTc);
            gl.bindBuffer(gl.ARRAY_BUFFER, tcBuf);
            gl.vertexAttribPointer(this._wmLocTc, 2, gl.FLOAT, false, 0, 0);

            // Leave the gradient VAO (built in _initScene) bound as default
            gl2.bindVertexArray(this._gradientVAO);
        } else {
            // WebGL1: re-bind gradient buffers (already done in _initScene)
        }

        // ── 6. Make the watermark region clickable (throttled) ──
        this._wmClickHandler = (e: MouseEvent) => {
            if (this._licensed) return;
            if (this._isOverWatermark(e)) {
                e.preventDefault();
                e.stopPropagation();
                window.open('https://neat.corabase.dev', '_blank', 'noopener');
            }
        };
        this._wmMoveHandler = (e: MouseEvent) => {
            if (this._licensed) {
                if (this._currentCursor !== '') {
                    this._currentCursor = '';
                    this._ref.style.cursor = '';
                    document.body.style.cursor = '';
                }
                return;
            }
            if (this._wmMoveRafPending) return;
            this._wmMoveRafPending = true;
            requestAnimationFrame(() => {
                this._wmMoveRafPending = false;
                // ── READ phase (geometry queries) ──
                const now = performance.now();
                if (!this._wmCachedRect || now - this._wmRectCacheTime > 500) {
                    this._wmCachedRect = this._ref.getBoundingClientRect();
                    this._wmRectCacheTime = now;
                }
                const rect = this._wmCachedRect;
                const x = e.clientX - rect.left;
                const y = e.clientY - rect.top;
                const cw = rect.width;
                const ch = rect.height;

                // ── COMPUTE phase (no DOM access) ──
                let wantCursor = '';
                if (x >= 0 && y >= 0 && x <= cw && y <= ch) {
                    // Watermark metrics are in drawing-buffer pixels, the pointer is
                    // in CSS pixels; they differ whenever renderScale is not 1.
                    const s = this._ref.width ? cw / this._ref.width : 1;
                    const m = this._watermarkMargin * s;
                    const ww = this._watermarkWidth * s;
                    const wh = this._watermarkHeight * s;
                    const left = cw - m - ww;
                    const top = ch - m - wh;
                    if (x >= left && x <= cw - m && y >= top && y <= ch - m) {
                        wantCursor = 'pointer';
                    }
                }

                // ── WRITE phase (style mutations, only if changed) ──
                if (this._currentCursor !== wantCursor) {
                    this._currentCursor = wantCursor;
                    this._ref.style.cursor = wantCursor;
                    document.body.style.cursor = wantCursor;
                }
            });
        };
        document.addEventListener('click', this._wmClickHandler, true);
        document.addEventListener('mousemove', this._wmMoveHandler);
    }

    /** Returns true if the mouse event is inside the watermark's pixel bounds. */
    private _isOverWatermark(e: MouseEvent): boolean {
        // Use cached rect from the mousemove handler to avoid a forced reflow
        // during click handling. If no cache exists yet, populate it once.
        if (!this._wmCachedRect) {
            this._wmCachedRect = this._ref.getBoundingClientRect();
            this._wmRectCacheTime = performance.now();
        }
        const rect = this._wmCachedRect;
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const cw = rect.width;
        const ch = rect.height;
        if (x < 0 || y < 0 || x > cw || y > ch) return false;

        // Watermark metrics are in drawing-buffer pixels, the pointer in CSS pixels
        const s = this._ref.width ? cw / this._ref.width : 1;
        const m = this._watermarkMargin * s;
        const ww = this._watermarkWidth * s;
        const wh = this._watermarkHeight * s;
        const left = cw - m - ww;
        const top = ch - m - wh;

        return x >= left && x <= cw - m && y >= top && y <= ch - m;
    }

    /**
     * Draws the watermark quad as a second pass after the main gradient.
     * Uses VAO switching on WebGL2 (~2 GL calls) or manual restore on WebGL1.
     *
     * Returns false only while the watermark program is still linking, so the
     * loop keeps running until it can draw.
     */
    private _renderWatermark(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
        const prog = this._watermarkProgram;
        const tex = this._watermarkTexture;
        const posBuf = this._watermarkBuffer;
        if (!prog || !tex || !posBuf) return true;

        if (!this._wmLinked) {
            if (!this._linked(gl, prog)) return false;
            this._wmLocTex = gl.getUniformLocation(prog, 'u_wm_texture');
            this._wmLinked = true;
        }

        const canvasW = this._ref.width;
        const canvasH = this._ref.height;
        if (canvasW === 0 || canvasH === 0) return true;

        const margin = 4;
        const qw = this._watermarkWidth;
        const qh = this._watermarkHeight;

        const r = 1.0 - (margin / canvasW) * 2.0;
        const l = r - (qw / canvasW) * 2.0;
        const b = -1.0 + (margin / canvasH) * 2.0;
        const t = b + (qh / canvasH) * 2.0;

        const posData = this._wmPosData;
        posData[0] = l; posData[1] = b;
        posData[2] = r; posData[3] = b;
        posData[4] = l; posData[5] = t;
        posData[6] = r; posData[7] = t;
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, posData);

        const gl2 = gl as WebGL2RenderingContext;
        const hasVAO = this._watermarkVAO !== null;

        // Switch to watermark state
        gl.useProgram(prog);
        gl.disable(gl.DEPTH_TEST);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

        if (hasVAO) {
            // WebGL2 fast path: single VAO bind sets all attributes
            gl2.bindVertexArray(this._watermarkVAO);
            // Re-bind position buffer since it's DYNAMIC_DRAW and was just updated
            gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
            gl.vertexAttribPointer(this._wmLocPos, 2, gl.FLOAT, false, 0, 0);
        } else {
            // WebGL1 fallback: manual attribute setup
            gl.enableVertexAttribArray(this._wmLocPos);
            gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
            gl.vertexAttribPointer(this._wmLocPos, 2, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(this._wmLocTc);
            gl.bindBuffer(gl.ARRAY_BUFFER, this._watermarkTexCoordBuffer!);
            gl.vertexAttribPointer(this._wmLocTc, 2, gl.FLOAT, false, 0, 0);
        }

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(this._wmLocTex, 2);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        // Restore gradient state
        gl.enable(gl.DEPTH_TEST);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.glState.program);

        if (hasVAO) {
            // WebGL2 fast path: single VAO bind restores all gradient attributes
            gl2.bindVertexArray(this._gradientVAO);
        } else {
            // WebGL1 fallback: manual attribute restore
            const locs = this.glState.locations.attributes;
            gl.enableVertexAttribArray(locs.position);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.glState.buffers.position);
            gl.vertexAttribPointer(locs.position, 3, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(locs.normal);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.glState.buffers.normal);
            gl.vertexAttribPointer(locs.normal, 3, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(locs.uv);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.glState.buffers.uv);
            gl.vertexAttribPointer(locs.uv, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.glState.buffers.index);
        }
        return true;
    }
}

// Generate getters/setters from the descriptor table
for (const [pub, priv, gf, sf, mode] of PROP_DESCRIPTORS) {
    Object.defineProperty(NeatGradient.prototype, pub, {
        get(this: NeatGradient) {
            return gf === 1 ? (this as any)[priv] : (this as any)[priv] * gf;
        },
        set(this: NeatGradient, v: any) {
            const stored = sf === 1 ? v : v * sf;
            // Skip update if value hasn't changed (avoids unnecessary uniform uploads)
            if ((this as any)[priv] === stored) return;
            (this as any)[priv] = stored;
            (this as any)._uniformsDirty = true;
            if (mode === 't' && (this as any)._enableProceduralTexture) {
                (this as any)._textureNeedsUpdate = true;
            } else if (mode === 'g') {
                (this as any)._updateGeometry();
            }
        },
        enumerable: true,
        configurable: true,
    });
}


function getElapsedSecondsInLastHour() {
    const now = new Date();
    const minutes = now.getMinutes();
    const seconds = now.getSeconds();
    return (minutes * 60) + seconds;
}



/**
 * Injects a <meta name="generator"> tag — the industry-standard, SEO-safe
 * way for tools/libraries to identify themselves (used by WordPress, Hugo, etc.).
 * This is semantically correct and will not harm the end-user's SEO.
 */
function injectMetaGenerator() {
    if (document.querySelector('meta[name="generator"][content*="NEAT"]')) return;
    const meta = document.createElement('meta');
    meta.name = 'generator';
    meta.content = 'NEAT by Corabase — https://neat.corabase.dev';
    document.head.appendChild(meta);
}

// ── Watermark shaders (minimal pass-through for a textured screen quad) ──

const WATERMARK_VS = `
attribute vec2 a_wm_position;
attribute vec2 a_wm_texcoord;
varying vec2 v_wm_texcoord;
void main() {
    gl_Position = vec4(a_wm_position, 0.0, 1.0);
    v_wm_texcoord = a_wm_texcoord;
}
`;

const WATERMARK_FS = `
precision mediump float;
varying vec2 v_wm_texcoord;
uniform sampler2D u_wm_texture;
void main() {
    gl_FragColor = texture2D(u_wm_texture, v_wm_texcoord);
}
`;
