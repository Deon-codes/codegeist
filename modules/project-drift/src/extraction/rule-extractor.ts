import type {
  RequirementDocument,
  RequirementExtractionInput,
  RequirementExtractor,
} from '../contracts/extraction';
import type { AcceptanceCriterion, Requirement, RequirementDraft } from '../contracts/requirement';

const KIND = (text: string): AcceptanceCriterion['kind'] => {
  if (/\b(login|sign in|sign-in|password|audit|sso|saml|security|two-factor|access)\b/i.test(text)) {
    return 'security';
  }
  return 'functional';
};

function cleanSentence(raw: string): string {
  let text = raw.trim().replace(/^[-*•]\s*/, '').replace(/[.;]+$/, '');
  text = text.replace(
    /^(clients can also|clients can|clients|the portal|portal|admins|admin|users can|users|the system|system|we)\s+/i,
    '',
  );
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function slugId(prefix: string, section: string, index?: number): string {
  const base = section.replace(/\./g, '-').replace(/[^A-Za-z0-9-]/g, '');
  return index === undefined ? `${prefix}-${base}` : `${prefix}-${base}-${index}`;
}

/**
 * Rule-based extractor for simple requirement documents.
 *
 * Supported shapes:
 * 1. A document with numbered headings (for example "2.1 Secure client sign-in")
 *    and bullet lines under each heading. Each bullet becomes one atomic criterion.
 * 2. A transcript with lines like "The client asked about X". Each such line
 *    becomes one candidate draft with one criterion.
 *
 * Output is always drafts only. This extractor never writes approvals.
 */
export class RuleRequirementExtractor implements RequirementExtractor {
  readonly name = 'm4-rule-extractor-v1';

  async extract(input: RequirementExtractionInput): Promise<RequirementDraft[]> {
    const drafts: RequirementDraft[] = [];
    for (const document of input.documents) {
      if (document.projectId !== input.projectId) continue;
      drafts.push(...this.extractFromDocument(document, input));
    }
    return drafts;
  }

  private extractFromDocument(
    document: RequirementDocument,
    input: RequirementExtractionInput,
  ): RequirementDraft[] {
    const drafts: RequirementDraft[] = [];
    const extraction = {
      method: 'rule' as const,
      extractedAt: input.extractedAt,
      extractor: input.extractor || this.name,
    };

    let current: { section: string; title: string; bullets: string[] } | null = null;
    let candidateCount = 0;

    const flush = (): void => {
      if (!current || current.bullets.length === 0) return;
      const requirementId = slugId('REQ', current.section);
      const statement = current.bullets.map(cleanSentence).join('; ');
      const requirement: Requirement = {
        id: requirementId,
        projectId: input.projectId,
        title: current.title,
        statement,
        source: document.source,
        extraction,
      };
      const criteria: AcceptanceCriterion[] = current.bullets.map((bullet, index) => {
        const text = cleanSentence(bullet);
        return {
          id: slugId('AC', current?.section ?? 'X', index + 1),
          requirementId,
          text,
          kind: KIND(text),
          source: document.source,
          createdAt: input.extractedAt,
        };
      });
      drafts.push({ requirement, criteria });
    };

    for (const rawLine of document.text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (line.length === 0) continue;

      const heading = /^(\d+(?:\.\d+)+)\s+(.+)$/.exec(line);
      if (heading) {
        flush();
        current = { section: heading[1] ?? '', title: (heading[2] ?? '').trim(), bullets: [] };
        continue;
      }

      if (current && /^[-*•]\s+/.test(line)) {
        current.bullets.push(line);
        continue;
      }

      const asked = /\b(?:asked about|requested|would like|wants? to have|needs?)\b\s+(.+)$/i.exec(line);
      if (asked && asked[1]) {
        candidateCount += 1;
        const requirementId = slugId('REQ', `KB-${candidateCount}`);
        const criterionId = slugId('AC', `KB-${candidateCount}`, 1);
        const body = cleanSentence(asked[1].replace(/^[-*•]\s*/, ''));
        const requirement: Requirement = {
          id: requirementId,
          projectId: input.projectId,
          title: body,
          statement: cleanSentence(line.replace(/^[A-Z][A-Za-z ]+:\s*/, '')),
          source: document.source,
          extraction,
        };
        const criteria: AcceptanceCriterion[] = [
          {
            id: criterionId,
            requirementId,
            text: body,
            kind: KIND(body),
            source: document.source,
            createdAt: input.extractedAt,
          },
        ];
        drafts.push({ requirement, criteria });
      }
    }
    flush();
    return drafts;
  }
}

export const ruleExtractor = new RuleRequirementExtractor();
