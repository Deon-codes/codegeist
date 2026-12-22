import type { DocumentationRef, IsoTimestamp } from './source';
import type { RequirementDraft } from './requirement';

/** A requirement document or transcript that extraction reads. */
export interface RequirementDocument {
  id: string;
  projectId: string;
  title: string;
  text: string;
  source: DocumentationRef;
}

export interface RequirementExtractionInput {
  projectId: string;
  documents: RequirementDocument[];
  extractedAt: IsoTimestamp;
  /** Person or component that runs extraction. */
  extractor: string;
}

/**
 * Splits documents into requirements and atomic acceptance criteria.
 *
 * Extraction only proposes candidates. It never creates an approval record
 * and never creates a baseline version. A person must approve each criterion
 * first.
 */
export interface RequirementExtractor {
  readonly name: string;
  extract(input: RequirementExtractionInput): Promise<RequirementDraft[]>;
}
