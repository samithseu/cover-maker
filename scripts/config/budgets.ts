export interface BudgetSpec {
  readonly key: 'initial' | 'compilerWorker' | 'rendererChunk' | 'serviceWorker' | 'ogImage';
  readonly label: string;
  readonly bytes: number;
  readonly gzip: boolean;
}

export const BUDGETS = Object.freeze({
  initial: Object.freeze({
    key: 'initial',
    label: 'Initial JS+CSS',
    bytes: 42 * 1024,
    gzip: true,
  }),
  compilerWorker: Object.freeze({
    key: 'compilerWorker',
    label: 'Compiler worker',
    bytes: 36 * 1024,
    gzip: true,
  }),
  rendererChunk: Object.freeze({
    key: 'rendererChunk',
    label: 'Renderer chunk',
    bytes: 8 * 1024,
    gzip: true,
  }),
  serviceWorker: Object.freeze({
    key: 'serviceWorker',
    label: 'Service worker',
    bytes: 8 * 1024,
    gzip: true,
  }),
  ogImage: Object.freeze({
    key: 'ogImage',
    label: 'OG image',
    bytes: 300 * 1024,
    gzip: false,
  }),
} satisfies Record<string, BudgetSpec>);

export const BUDGET_LIST: readonly BudgetSpec[] = Object.freeze([
  BUDGETS.initial,
  BUDGETS.compilerWorker,
  BUDGETS.rendererChunk,
  BUDGETS.serviceWorker,
  BUDGETS.ogImage,
]);
