import { afterEach, describe, expect, it, vi } from 'vitest';
import { uploadDelivery, type DeliveryUpload } from './deliveryUpload';

const api = vi.hoisted(() => ({ post: vi.fn(), signed: vi.fn() }));
vi.mock('../../lib/api', () => ({
  post: api.post,
  RequestError: class extends Error {},
  supabase: { storage: { from: () => ({ uploadToSignedUrl: api.signed }) } },
}));
vi.mock('../../lib/env', () => ({ env: { VITE_SUPABASE_URL: 'https://storage.test' } }));

const ticket = { storagePath: 'shots/file.jpg', token: 'test', mimeType: 'image/jpeg' };
function controls() {
  const controller = new AbortController();
  return { controller, signal: controller.signal, progress: vi.fn(), register: vi.fn() };
}

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('delivery registration', () => {
  it('does not attach a signed transfer that finished after cancellation', async () => {
    const control = controls();
    const transfer: DeliveryUpload = { file: new File(['bytes'], 'file.jpg') };
    api.post.mockResolvedValueOnce(ticket);
    api.signed.mockImplementationOnce(() => {
      control.controller.abort();
      return { error: null };
    });
    await expect(uploadDelivery('b', transfer, control)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(control.register).not.toHaveBeenCalled();
    expect(api.post).toHaveBeenCalledTimes(1);
  });

  it('resumes at the storage offset, reports bytes and registers the right photo once', async () => {
    const offset = 6 * 1024 * 1024;
    const file = new File([new Uint8Array(offset + 2)], 'file.jpg');
    const transfer: DeliveryUpload = {
      file,
      ticket,
      uploadUrl: new URL('https://storage.test/upload/1'),
      originalImageId: 'image',
      round: 2,
    };
    const control = controls();
    const request = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { headers: { 'Upload-Offset': String(offset) } }))
      .mockResolvedValueOnce(
        new Response(null, { headers: { 'Upload-Offset': String(file.size) } }),
      );
    vi.stubGlobal('fetch', request);
    await uploadDelivery('b', transfer, control);
    expect(request.mock.calls[0][1]).toMatchObject({ method: 'HEAD', signal: control.signal });
    expect(request.mock.calls[1][1]).toMatchObject({
      method: 'PATCH',
      signal: control.signal,
      body: { size: 2 },
    });
    expect(control.progress.mock.calls).toEqual([[offset / file.size], [1]]);
    expect(control.register).toHaveBeenCalledOnce();
    expect(api.post).toHaveBeenCalledExactlyOnceWith('/v1/bookings/b/deliveries', {
      storagePath: ticket.storagePath,
      fileName: file.name,
      size: file.size,
      originalImageId: 'image',
      round: 2,
    });
  });
});
