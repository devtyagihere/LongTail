'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { copyText, shareImage, shareText, type ShareData } from '@/lib/share';
import { useUi } from '@/lib/ui';

export function ShareButtons({ data }: { data: ShareData }) {
  const { toast } = useUi();
  const [busy, setBusy] = useState(false);

  const copy = async () => {
    const ok = await copyText(shareText(data));
    toast(ok ? 'Result copied. Paste it anywhere.' : 'Could not copy on this device.', ok ? 'success' : 'error');
  };

  const image = async () => {
    setBusy(true);
    try {
      const blob = await shareImage(data);
      const file = new File([blob], 'longtail-result.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: shareText(data) });
      } else {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      }
    } catch (err) {
      // Closing the share sheet is not an error.
      if ((err as Error).name !== 'AbortError') toast('Could not create the image.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="secondary" onClick={copy}>
        Copy result
      </Button>
      <Button variant="secondary" onClick={image} busy={busy}>
        Share image
      </Button>
    </div>
  );
}
