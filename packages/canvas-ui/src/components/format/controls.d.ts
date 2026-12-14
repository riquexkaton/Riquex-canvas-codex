export function mountControls(
  host: HTMLElement,
  sample: HTMLElement,
  text: Text | undefined,
  restore: () => void,
  save: () => void,
  cancel: () => void,
  initialStyle: CSSStyleDeclaration,
): void;
