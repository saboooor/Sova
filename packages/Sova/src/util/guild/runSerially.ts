// Serialize changes to the same Discord resource within its guild shard.
const pending = new Map<string, Promise<unknown>>();

export default async function runSerially<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = pending.get(key);
  const result = previous ? previous.catch(() => undefined).then(task) : task();
  pending.set(key, result);
  try {
    return await result;
  }
  finally {
    if (pending.get(key) === result) pending.delete(key);
  }
}
