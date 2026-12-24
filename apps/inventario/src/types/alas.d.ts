/**
 * Tipos de window.Alas: el cliente de la plataforma ALAS que carga index.html
 * desde alas-api (/client/alas-client.js). Alas.db imita un subconjunto de
 * supabase-js sobre la API propia (D1).
 */

export interface AlasPayload {
  userId: string;
  name: string;
  email?: string;
  role: string;
  permissions: string[];
  iat?: number;
  exp: number;
}

export interface AlasError {
  message: string;
  status: number;
  code: string | null;
  details: null;
  hint: null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface AlasResponse<T = any> {
  data: T;
  error: AlasError | null;
  count: number | null;
  status: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface AlasQuery<T = any> extends PromiseLike<AlasResponse<T>> {
  select(columns?: string, opts?: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean }): AlasQuery<T>;
  insert(values: object | object[]): AlasQuery<T>;
  upsert(values: object | object[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }): AlasQuery<T>;
  update(values: object): AlasQuery<T>;
  delete(): AlasQuery<T>;
  eq(column: string, value: unknown): AlasQuery<T>;
  neq(column: string, value: unknown): AlasQuery<T>;
  gt(column: string, value: unknown): AlasQuery<T>;
  gte(column: string, value: unknown): AlasQuery<T>;
  lt(column: string, value: unknown): AlasQuery<T>;
  lte(column: string, value: unknown): AlasQuery<T>;
  like(column: string, pattern: string): AlasQuery<T>;
  ilike(column: string, pattern: string): AlasQuery<T>;
  is(column: string, value: null | boolean): AlasQuery<T>;
  in(column: string, values: readonly unknown[]): AlasQuery<T>;
  not(column: string, operator: string, value: unknown): AlasQuery<T>;
  or(filters: string): AlasQuery<T>;
  match(query: Record<string, unknown>): AlasQuery<T>;
  filter(column: string, operator: string, value: unknown): AlasQuery<T>;
  order(column: string, opts?: { ascending?: boolean; nullsFirst?: boolean }): AlasQuery<T>;
  limit(count: number): AlasQuery<T>;
  range(from: number, to: number): AlasQuery<T>;
  single(): AlasQuery<T>;
  maybeSingle(): AlasQuery<T>;
}

export interface AlasChannel {
  on(
    type: 'postgres_changes',
    filter: { event: string; schema?: string; table: string; filter?: string },
    callback: (payload: unknown) => void,
  ): AlasChannel;
  subscribe(callback?: (status: string) => void): AlasChannel;
  unsubscribe(): Promise<string>;
}

export interface AlasBucket {
  upload(
    path: string,
    file: Blob,
    opts?: { contentType?: string; upsert?: boolean; cacheControl?: string },
  ): Promise<{ data: { path: string; fullPath: string } | null; error: AlasError | null }>;
  getPublicUrl(path: string): { data: { publicUrl: string } };
  download(path: string): Promise<{ data: Blob | null; error: AlasError | null }>;
  remove(paths: string[]): Promise<{ data: { name: string }[] | null; error: AlasError | null }>;
}

export interface AlasDb {
  from(table: string): AlasQuery;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<AlasResponse<T>>;
  channel(name: string): AlasChannel;
  removeChannel(channel: AlasChannel): Promise<string>;
  storage: { from(bucket: string): AlasBucket };
}

export interface AlasGlobal {
  apiUrl: string;
  module: string;
  ready: Promise<boolean>;
  db: AlasDb;
  user(): AlasPayload | null;
  token(): Promise<string | null>;
  /** Launcher para volver o redirigir (el que abrió el módulo, si se sabe). */
  launcherUrl?(): string;
  /** Otra vista del mismo módulo en la pestaña del launcher (Calendario: 'mapa' | 'mes'). */
  canOpenView?(): boolean;
  openView?(view: string): boolean;
  logout(): void;
}

declare global {
  interface Window {
    Alas?: AlasGlobal;
  }
}
