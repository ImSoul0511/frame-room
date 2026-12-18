import type { InfiniteData } from '@tanstack/react-query';
import type { Message, Messages } from './types';
export function mergeMessage(
  history: InfiniteData<Messages, string> | undefined,
  message: Message,
) {
  if (
    !history?.pages.length ||
    history.pages.some((page) =>
      page.items.some(
        (item) =>
          item.id === message.id ||
          (message.submissionId &&
            item.senderId === message.senderId &&
            item.submissionId === message.submissionId),
      ),
    )
  )
    return history;
  const [latest, ...earlier] = history.pages;
  const items = [message, ...latest.items].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id),
  );
  return { ...history, pages: [{ ...latest, items }, ...earlier] };
}
