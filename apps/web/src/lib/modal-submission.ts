import { createContext } from 'react';

export const ModalSubmissionContext = createContext<{
  hide: () => void;
  show: () => void;
  close: () => void;
} | null>(null);
