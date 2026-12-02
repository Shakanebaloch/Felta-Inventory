export interface QuantityRow {
  quantity: number
  name: string
}

export interface PositionedTextItem {
  str: string
  transform: number[]
}

export declare function splitQuantityRuns(text: string): QuantityRow[]
export declare function textLines(items: PositionedTextItem[] | any[], tolerance?: number): string[]
export declare function rowsFromTextItems(items: PositionedTextItem[] | any[]): QuantityRow[]
export declare function rowsFromOcrText(text: string): QuantityRow[]
export declare function inferCategory(name: string): string
