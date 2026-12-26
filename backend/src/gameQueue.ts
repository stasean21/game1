// Последовательно выполняем чтение, изменение и запись одной партии в одном
// процессе. Другие партии не ждут. Ошибка не блокирует следующие команды.
const tails = new Map<string, Promise<void>>();

export async function inGameOrder<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const result = (tails.get(id) ?? Promise.resolve()).then(operation);
  const tail = result.then(() => {}, () => {});
  tails.set(id, tail);
  try {
    return await result;
  } finally {
    if (tails.get(id) === tail) tails.delete(id);
  }
}
