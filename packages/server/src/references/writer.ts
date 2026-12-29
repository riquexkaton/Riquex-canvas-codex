import {
  DesignReferenceEntry,
  UrlExtractionResult
} from "@riquex/shared";

// The save paths can access only the current library's index and staging area.
export interface ReferenceWriter {
  readonly itemsDir: string;
  ensureDirs(): Promise<void>;
  getExtraction(id: string): Promise<UrlExtractionResult | null>;
  suppressWatcherFor(id: string): void;
  readIndex(): Promise<DesignReferenceEntry[]>;
  writeIndex(entries: DesignReferenceEntry[]): Promise<void>;
}
