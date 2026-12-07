/* eslint-disable @typescript-eslint/no-explicit-any */
interface AthanorBridge {
  invoke<T = any>(channel: string, ...args: unknown[]): Promise<T>
  on(channel: string, fn: (...args: any[]) => void): () => void
}

declare global {
  interface Window {
    athanor: AthanorBridge
  }
}

export const api: AthanorBridge = window.athanor
