/**
 * Thin API client: session cookies, CSRF token and platform school scope.
 * Every call hits the real Express backend; there is no client-side mock data.
 */

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

let csrfToken = null;
let activeSchool = localStorage.getItem('erp.school') || '';

export function setCsrf(token) {
  csrfToken = token || null;
}

export function getCsrf() {
  return csrfToken;
}

export function getActiveSchool() {
  return activeSchool;
}

export function setActiveSchool(id) {
  activeSchool = id || '';
  if (activeSchool) localStorage.setItem('erp.school', activeSchool);
  else localStorage.removeItem('erp.school');
}

function queryString(params) {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

async function request(method, path, { body, params, raw = false, headers = {} } = {}) {
  const options = { method, credentials: 'same-origin', headers: { accept: 'application/json', ...headers } };
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    options.headers['content-type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  if (method !== 'GET' && csrfToken) options.headers['x-csrf-token'] = csrfToken;
  if (activeSchool) options.headers['x-school-id'] = activeSchool;

  let response;
  try {
    response = await fetch(`/api${path}${queryString(params)}`, options);
  } catch (error) {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }

  if (response.status === 401) window.dispatchEvent(new CustomEvent('erp:unauthorized'));

  if (raw) {
    if (!response.ok) {
      let message = response.statusText;
      try {
        const data = await response.json();
        message = data?.error || message;
      } catch {
        /* non-JSON error body */
      }
      throw new ApiError(message, response.status);
    }
    return response;
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!response.ok) {
    throw new ApiError(data?.error || response.statusText || 'Request failed', response.status, data?.details);
  }
  return data;
}

export const api = {
  get: (path, params) => request('GET', path, { params }),
  post: (path, body) => request('POST', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: (path) => request('DELETE', path),
  blob: (path, params) => request('GET', path, { params, raw: true }),
};

export async function downloadFile(path, filename, params) {
  const response = await request('GET', path, { params, raw: true });
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return blob;
}

/** Reads a File as base64 (no data-url prefix) for the secure upload endpoint. */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new ApiError('Could not read the selected file', 0));
    reader.readAsDataURL(file);
  });
}
