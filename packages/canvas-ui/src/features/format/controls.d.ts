export function mountControls(
  host: HTMLElement,
  sample: HTMLElement,
  text: Text | undefined,
  restore: () => void,
  save: () => void,
  cancel: () => void,
  initialStyle: CSSStyleDeclaration,
  frameFamilies: string[],
): {
  fontWarning(message: string): void;
  conflict(): void;
  dispose(): void;
  escape(): boolean;
  confirm(discard: () => void): void;
  invalid(): boolean;
  validate(): boolean;
};
