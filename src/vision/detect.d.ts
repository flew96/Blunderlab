export interface RgbImage {
  data: Uint8ClampedArray | Float32Array
  width: number
  height: number
}
export type Box = [x0: number, y0: number, x1: number, y1: number]
export function rgbaToRgb(rgba: Uint8ClampedArray, width: number, height: number): RgbImage
export function findBoard(img: RgbImage): Box | null
export function splitSquares(img: RgbImage, box: Box, tile?: number): Float32Array
