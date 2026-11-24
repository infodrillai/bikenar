export const accessChanged = 'bikenar:access-changed';
export const downloadFailed = 'bikenar:download-failed';

export async function reportFetch(url, options) {
  const response = await fetch(url, options);
  if (response.status === 401 || response.status === 403) {
    window.dispatchEvent(new Event(accessChanged));
  }
  return response;
}

export async function request(url, { method = 'GET', body, signal } = {}) {
  const response = await fetch(`/api/${url}`, {
    method, signal, cache: 'no-store',
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(data?.error || 'Could not complete the request. Try again.'), { status: response.status });
  }
  return data;
}

export async function downloadReport(url) {
  try {
    const response = await reportFetch(url);
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) return;
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || 'Could not download the report.');
    }
    const filename = response.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/i)?.[1];
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename || 'report.xlsx';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
  } catch (error) {
    window.dispatchEvent(new CustomEvent(downloadFailed, { detail: error.message }));
  }
}
