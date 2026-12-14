function resolveApiBase(): string {
  const envUrl = import.meta.env.VITE_API_URL as string | undefined;
  if (!envUrl || !envUrl.trim()) return '/api';
  const cleaned = envUrl.trim().replace(/\/+$/, '');
  return cleaned.endsWith('/api') ? cleaned : `${cleaned}/api`;
}

const API_BASE = resolveApiBase();

export function getToken(): string | null {
  return localStorage.getItem('proofchain_token');
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem('proofchain_token', token);
  } else {
    localStorage.removeItem('proofchain_token');
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      errMsg = data.detail || data.message || errMsg;
    } catch {
      // ignore parse error
    }
    throw new Error(errMsg);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => request<{ status: string; service: string }>('/health'),

  login: (email: string, password: string) =>
    request<{ access_token: string; token_type: string; user: import('../types').User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getMe: () => request<import('../types').User>('/auth/me'),

  getOrganisations: () => request<import('../types').Organisation[]>('/organisations'),

  createOrganisation: (data: { org_code: string; name: string; role: string; location: string }) =>
    request<import('../types').Organisation>('/organisations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getKeys: () => request<import('../types').SigningKey[]>('/keys'),

  rotateOrgKey: (orgId: number) =>
    request<import('../types').SigningKey>(`/organisations/${orgId}/rotate-key`, { method: 'POST' }),

  revokeKey: (keyId: string, reason: string) =>
    request<import('../types').SigningKey>(`/keys/${encodeURIComponent(keyId)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getProducts: (search?: string) =>
    request<import('../types').Product[]>(
      search ? `/products?search=${encodeURIComponent(search)}` : '/products'
    ),

  getProduct: (productId: string) =>
    request<import('../types').ProductDetail>(`/products/${encodeURIComponent(productId)}`),

  createProduct: (data: {
    product_id?: string;
    name: string;
    batch_number: string;
    category: string;
    manufacturing_date: string;
    expiry_date: string;
    description: string;
  }) =>
    request<import('../types').Product>('/products', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getProductQR: (productId: string) =>
    request<import('../types').QRCodeData>(`/products/${encodeURIComponent(productId)}/qr`),

  verifyProduct: (data: {
    product_id?: string;
    qr_payload?: string;
    location?: string;
    latitude?: number;
    longitude?: number;
  }) =>
    request<import('../types').ProductVerifyResponse>('/products/verify', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getProductHistory: (productId: string) =>
    request<import('../types').CustodyEvent[]>(`/products/${encodeURIComponent(productId)}/history`),

  getTransfers: () => request<import('../types').CustodyTransfer[]>('/transfers'),

  createTransfer: (data: { product_id: string; recipient_org_id: number; notes?: string }) =>
    request<import('../types').CustodyTransfer>('/transfers', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  acceptTransfer: (transferId: string, notes?: string) =>
    request<import('../types').CustodyTransfer>(`/transfers/${encodeURIComponent(transferId)}/accept`, {
      method: 'POST',
      body: JSON.stringify({ notes: notes || '' }),
    }),

  rejectTransfer: (transferId: string, notes?: string) =>
    request<import('../types').CustodyTransfer>(`/transfers/${encodeURIComponent(transferId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ notes: notes || '' }),
    }),

  getAlerts: (params?: Record<string, string>) => {
    const qs = params ? new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString() : '';
    return request<import('../types').SecurityAlert[]>(`/security/alerts${qs ? `?${qs}` : ''}`);
  },

  resolveAlert: (
    alertId: string,
    status: 'OPEN' | 'INVESTIGATING' | 'RESOLVED',
    resolution_note?: string
  ) =>
    request<import('../types').SecurityAlert>(`/security/alerts/${encodeURIComponent(alertId)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, resolution_note }),
    }),

  getAuditLogs: (limit = 50) =>
    request<import('../types').AuditLog[]>(`/security/audit-logs?limit=${limit}`),

  getDashboardStats: () => request<import('../types').DashboardStats>('/dashboard/stats'),

  getDashboardActivity: () => request<import('../types').DashboardActivity[]>('/dashboard/activity'),

  runSimulatorTest: (testKey: string, payload?: Record<string, unknown>) =>
    request<import('../types').SimulatorResult>(`/simulator/${testKey}`, {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    }),

  getSimulatorResults: () => request<import('../types').SimulatorResult[]>('/simulator/results'),

  resetDemoData: () => request<{ status: string; message: string }>('/simulator/reset', { method: 'POST' }),
};
