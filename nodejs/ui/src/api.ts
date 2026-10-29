export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function createApi(key: string) {
  return async function request<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
    const response = await fetch(`/api${path}`, {
      method: options.method || 'GET', signal: options.signal,
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new ApiError(response.status, data.error || `リクエストに失敗しました (${response.status})`);
    }
    return response.status === 204 ? undefined as T : response.json();
  };
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'API キーを確認してください。接続設定から入力できます。';
    if (error.status === 403) return 'この接続は許可されていません。サーバー側の管理キー設定を確認してください。';
    if (error.status === 409) return `操作を完了できませんでした。実行中・停止状態を確認して再試行してください。(${error.message})`;
  }
  return error instanceof TypeError ? 'サーバーに接続できません。起動状態とネットワークを確認してください。' : error instanceof Error ? error.message : 'エラーが発生しました。';
}
