// The types of vis-anima.js. Only what's used here is described.
export interface Region { x: number; y: number; width: number; height: number }
export interface Model { canvas: { width: number; height: number; originX: number; originY: number; pixelsPerUnit: number }; parameters: { id: string; min: number; max: number; default: number }[] }
export interface Pose { meshes: unknown[] }
export interface View { zoom: number; panX: number; panY: number }
export type State = 'idle' | 'listening' | 'thinking' | 'talking'
export function readAnima(bytes: Uint8Array): { model: Model; textures: Uint8Array[] }
export class Animator {
  constructor(model: Model, options?: { idle?: boolean; chatter?: boolean; random?: () => number })
  readonly state: State; readonly parameterIds: string[]
  setState(s: State): void
  /** False if she has no such face. The number is how long it takes to get there. */
  setExpression(name: string, ms?: number, much?: number): boolean
  /** A movement of the model's own, or one that every model can do. */
  playMotion(name: string): boolean
  setParameter(id: string, value: number, ms?: number): void
  apply(c: { type: 'look_at'; x: number; y: number }): boolean
  update(ms: number): void
  valueOf(id: string): number
  partOpacity(part: string): number
}
export function createPoseEvaluator(model: Model): { evaluate(get: (id: string) => number, more?: { partOpacity?: (id: string) => number }): Pose }
export function poseBounds(pose: Pose): Region | null
export function viewForRegion(canvas: Model['canvas'], region: Region, w: number, h: number): View
export interface Renderer { resize(w: number, h: number, ratio?: number): void; setModel(model: Model, textures: ImageBitmap[]): void; draw(pose: Pose, view?: View): void; isLost(): boolean; dispose(): void }
export function createRenderer(canvas: HTMLCanvasElement, options?: { transparent?: boolean }): Renderer
