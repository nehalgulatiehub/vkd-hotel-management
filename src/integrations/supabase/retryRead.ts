export async function retryRead<T extends { status: number }>(read: () => PromiseLike<T>): Promise<T> {
  let result = await read();
  for (const delay of [400, 1000]) {
    const { status } = result;
    if (status !== 0 && status !== 408 && status !== 429 && status < 500) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    result = await read();
  }
  return result;
}
