import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface DocChunk {
  id: string;
  source: string;
  title: string;
  content: string;
  routes: string[];
}

export interface RetrievedChunk extends DocChunk {
  score: number;
}

export interface KnowledgeRetriever {
  readonly chunkCount: number;
  retrieve(query: string, topK?: number): RetrievedChunk[];
}

const DEFAULT_DOC_FILES = [
  'docs/product/system-guide.md',
  'docs/product/brief.md',
  'docs/frontend/feature-inventory.md',
  'docs/architecture/overview.md',
  'docs/ai/current-ai-capabilities.md',
] as const;

/**
 * Maps common Vietnamese user terms (diacritic-stripped) to FrameRoom English doc terms
 * so Vietnamese queries accurately retrieve English documentation chunks.
 */
const VI_TO_EN_SYNONYMS: ReadonlyArray<readonly [phrase: string, expansion: string]> = [
  ['dat lich', 'booking request schedule'],
  ['book lich', 'booking request schedule'],
  ['dat chup', 'booking request shoot'],
  ['loi moi dat lich', 'booking invitation'],
  ['xin phep', 'portfolio permission consent'],
  ['nhom anh', 'grouping proofing similar photos'],
  ['lich chup', 'booking shoot schedule'],
  ['chon anh', 'proofing photo selection culling'],
  ['ban giao', 'delivery final images webp drive'],
  ['phong chup', 'shoot room collaboration'],
  ['nhiep anh gia', 'photographer provider'],
  ['tho chup', 'photographer provider'],
  ['tho anh', 'photographer provider'],
  ['bao gia', 'quote package price'],
  ['goi dich vu', 'service package price duration add-ons'],
  ['danh gia', 'review completed booking'],
  ['tai khoan', 'account profile signup onboarding'],
  ['dang ky', 'registration signup onboarding'],
  ['dang nhap', 'sign in auth account'],
  ['mat khau', 'password reset recovery'],
  ['phan quyen', 'roles permissions authorization'],
  ['vai tro', 'roles permissions client photographer studio manager'],
  ['quan ly studio', 'studio manager membership team'],
  ['bao cao', 'report moderation guidelines'],
  ['vi pham', 'report moderation community guidelines'],
  ['rieng tu', 'privacy browser storage private'],
  ['ngon ngu', 'language english vietnamese'],
  ['tieng viet', 'vietnamese language'],
  ['du an', 'project creative concept moodboard'],
  ['nhan tin', 'messaging chat conversations'],
  ['tin nhan', 'messaging chat conversations'],
  ['ho so', 'profile portfolio'],
  ['bo anh', 'portfolio album collection'],
  ['tim kiem', 'explore search filter genre location'],
  ['kham pha', 'explore discover photos genres'],
  ['kien truc', 'architecture frontend backend database'],
  ['ho tro', 'support help centre'],
  ['y tuong', 'concept idea project ai'],
  ['chinh sua', 'editing ai'],
];

const ROUTE_PATTERN =
  /`(\/(?:home|explore|search|photographers|studios|genres\/:genre|portfolios\/:id|photos\/:id|providers\/:type\/:id|services\/:id|auth(?:\?mode=reset)?|onboarding|reset-password|profile|settings|notifications|portfolio|studio|projects(?:\/:id)?|bookings(?:\/:id)?|messages|about|support|community|privacy|admin(?:\/booking-completions)?|health))`/g;

export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

export function tokenize(text: string): string[] {
  const normalized = normalizeText(text);
  const matches = normalized.match(/[a-z0-9]+/g);
  return matches ? matches.filter((token) => token.length > 1) : [];
}

export function expandBilingualQuery(query: string): string {
  const normalized = normalizeText(query);
  const extras: string[] = [];
  for (const [phrase, expansion] of VI_TO_EN_SYNONYMS) {
    if (normalized.includes(phrase)) {
      extras.push(expansion);
    }
  }
  return extras.length > 0 ? `${query} ${extras.join(' ')}` : query;
}

function extractRoutes(text: string): string[] {
  const routes = new Set<string>();
  for (const match of text.matchAll(ROUTE_PATTERN)) {
    const route = match[1];
    if (route && !route.includes(':')) {
      routes.add(route);
    }
  }
  return [...routes];
}

/**
 * Splits a Markdown document into self-contained sections using ## and ### headings.
 */
export function chunkMarkdownDocument(source: string, markdown: string): DocChunk[] {
  const lines = markdown.split(/\r?\n/);
  const chunks: DocChunk[] = [];
  let docTitle = source;
  let currentH2 = '';
  let currentH3 = '';
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').trim();
    buffer = [];
    if (!content || content.length < 30) return;

    const titleParts = [docTitle, currentH2, currentH3].filter(Boolean);
    const title = titleParts.join(' > ');
    chunks.push({
      id: `${source}#${chunks.length + 1}`,
      source,
      title,
      content,
      routes: extractRoutes(content),
    });
  };

  for (const line of lines) {
    const h1 = /^#\s+(.+)$/.exec(line);
    if (h1) {
      flush();
      docTitle = h1[1].trim();
      currentH2 = '';
      currentH3 = '';
      continue;
    }
    const h2 = /^##\s+(.+)$/.exec(line);
    if (h2) {
      flush();
      currentH2 = h2[1].trim();
      currentH3 = '';
      continue;
    }
    const h3 = /^###\s+(.+)$/.exec(line);
    if (h3) {
      flush();
      currentH3 = h3[1].trim();
      continue;
    }
    buffer.push(line);
  }
  flush();

  return chunks;
}

interface IndexedChunk {
  chunk: DocChunk;
  titleTokens: Set<string>;
  termFreqs: Map<string, number>;
  length: number;
}

/**
 * Lightweight in-memory BM25 retriever with title boosting and Vietnamese-to-English query expansion.
 */
export class DocsRetriever implements KnowledgeRetriever {
  private readonly indexed: IndexedChunk[];
  private readonly docFreq: Map<string, number>;
  private readonly avgDocLength: number;

  constructor(chunks: DocChunk[]) {
    this.docFreq = new Map();
    let totalLength = 0;

    this.indexed = chunks.map((chunk) => {
      const titleTokens = new Set(tokenize(chunk.title));
      const allTokens = [...tokenize(chunk.title), ...tokenize(chunk.content)];
      const termFreqs = new Map<string, number>();

      for (const token of allTokens) {
        termFreqs.set(token, (termFreqs.get(token) ?? 0) + 1);
      }
      for (const uniqueTerm of termFreqs.keys()) {
        this.docFreq.set(uniqueTerm, (this.docFreq.get(uniqueTerm) ?? 0) + 1);
      }

      totalLength += allTokens.length;
      return {
        chunk,
        titleTokens,
        termFreqs,
        length: allTokens.length,
      };
    });

    this.avgDocLength = chunks.length > 0 ? totalLength / chunks.length : 1;
  }

  get chunkCount(): number {
    return this.indexed.length;
  }

  retrieve(query: string, topK = 4): RetrievedChunk[] {
    if (this.indexed.length === 0) return [];

    const expanded = expandBilingualQuery(query);
    const queryTokens = [...new Set(tokenize(expanded))];
    if (queryTokens.length === 0) return [];

    const k1 = 1.5;
    const b = 0.75;
    const n = this.indexed.length;
    const scored: RetrievedChunk[] = [];

    for (const entry of this.indexed) {
      let score = 0;
      for (const term of queryTokens) {
        const tf = entry.termFreqs.get(term);
        if (!tf) continue;

        const df = this.docFreq.get(term) ?? 0;
        const idf = Math.log((n - df + 0.5) / (df + 0.5) + 1);
        const denom = tf + k1 * (1 - b + b * (entry.length / this.avgDocLength));
        const bm25 = idf * ((tf * (k1 + 1)) / denom);

        // Give headings a slight boost since section titles capture intent well.
        const titleBoost = entry.titleTokens.has(term) ? 1.35 : 1;
        // Prefer the compiled system-guide over secondary technical docs on ties.
        const sourceBoost = entry.chunk.source === 'docs/product/system-guide.md' ? 1.15 : 1;
        score += bm25 * titleBoost * sourceBoost;
      }

      if (score > 0) {
        scored.push({ ...entry.chunk, score });
      }
    }

    scored.sort((a, bScore) => bScore.score - a.score);
    return scored.slice(0, topK);
  }
}

export function loadDefaultDocsRetriever(repoRoot?: string): DocsRetriever {
  const root = repoRoot ?? fileURLToPath(new URL('../../../../', import.meta.url));
  const chunks: DocChunk[] = [];

  for (const relativePath of DEFAULT_DOC_FILES) {
    const fullPath = resolve(root, relativePath);
    if (!existsSync(fullPath)) continue;
    const content = readFileSync(fullPath, 'utf8');
    chunks.push(...chunkMarkdownDocument(relativePath, content));
  }

  return new DocsRetriever(chunks);
}
