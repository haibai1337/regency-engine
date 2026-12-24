declare const data: { version: number; sourceSha256: string; atlases: Array<{ file: string; width: number; height: number; sha256: string; masterFile: string; masterSha256: string; reconstruction: string; frames: Array<{ name: string; x: number; y: number; width: number; height: number; sourceRect: Array<number>; cellBorderPixels: number }> }> };
export = data;
