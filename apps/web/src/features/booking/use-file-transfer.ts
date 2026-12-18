import { useEffect, useRef, useState } from 'react';

export type TransferControl = {
  signal: AbortSignal;
  progress: (fraction: number) => void;
  register: () => void;
};

// Once registration starts, only the server can resolve whether the reference
// was committed. Stop offering cancellation at this boundary.
export function useFileTransfer() {
  const active = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<number>();
  const [stage, setStage] = useState<'idle' | 'uploading' | 'registering' | 'cancelled'>('idle');
  useEffect(() => () => active.current?.abort(), []);
  const run = async (work: (control: TransferControl) => Promise<unknown>) => {
    const controller = new AbortController();
    active.current = controller;
    setProgress(undefined);
    setStage('uploading');
    try {
      await work({
        signal: controller.signal,
        progress: setProgress,
        register() {
          controller.signal.throwIfAborted();
          active.current = null;
          setStage('registering');
        },
      });
      setStage('idle');
    } catch (error) {
      if (controller.signal.aborted) {
        setStage('cancelled');
        return;
      }
      setStage('idle');
      throw error;
    } finally {
      if (active.current === controller) active.current = null;
    }
  };
  return { run, stage, progress, cancel: () => active.current?.abort() };
}
