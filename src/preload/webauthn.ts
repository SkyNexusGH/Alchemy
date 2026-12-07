/**
 * Sign-in pages ask for passkeys "conditionally": the browser is meant to offer them quietly
 * in the username field's autofill list. Athanor's engine has no such list, so on Windows
 * the request opened the full Windows Security passkey dialog on every sign-in page, even
 * when you weren't signing in with that account. Here conditional requests are reported as
 * unsupported and never answered, so sites fall back to their usual sign-in. A passkey you
 * choose on purpose ("Sign in with a passkey") still opens the dialog as before.
 * Serialized into the page, so it must be self-contained.
 */
export function quietPasskeys(): void {
  const PKC = (window as unknown as { PublicKeyCredential?: Record<string, unknown> }).PublicKeyCredential
  if (!PKC || !navigator.credentials) return
  const disguise = (fn: (...a: never[]) => unknown, original: unknown, name: string): void => {
    const native = Function.prototype.toString.call(original)
    Object.defineProperty(fn, 'name', { value: name })
    Object.defineProperty(fn, 'toString', { value: () => native })
  }

  const conditional = PKC.isConditionalMediationAvailable
  if (typeof conditional === 'function') {
    const fn = (): Promise<boolean> => Promise.resolve(false)
    disguise(fn, conditional, 'isConditionalMediationAvailable')
    Object.defineProperty(PKC, 'isConditionalMediationAvailable', { value: fn, writable: true, configurable: true })
  }

  const capabilities = PKC.getClientCapabilities
  if (typeof capabilities === 'function') {
    const fn = async (): Promise<Record<string, boolean>> => ({ ...(await (capabilities as () => Promise<Record<string, boolean>>).call(PKC)), conditionalGet: false, conditionalCreate: false })
    disguise(fn, capabilities, 'getClientCapabilities')
    Object.defineProperty(PKC, 'getClientCapabilities', { value: fn, writable: true, configurable: true })
  }

  const get = CredentialsContainer.prototype.get
  const quietGet = function (this: CredentialsContainer, options?: CredentialRequestOptions): Promise<Credential | null> {
    if (options?.publicKey && options.mediation === 'conditional') {
      // Wait like an autofill list nobody picked from; give up only when the page cancels.
      return new Promise((_resolve, reject) => {
        const signal = options.signal
        if (signal?.aborted) return reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'))
        signal?.addEventListener('abort', () => reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')), { once: true })
      })
    }
    return get.call(this, options)
  }
  disguise(quietGet, get, 'get')
  Object.defineProperty(CredentialsContainer.prototype, 'get', { value: quietGet, writable: true, configurable: true })
}

/** On Google's sign-in page Athanor presents itself as Firefox, which has no navigator.userAgentData. */
export function hideClientHints(): void {
  try {
    delete (Navigator.prototype as unknown as Record<string, unknown>).userAgentData
  } catch {
    /* not removable */
  }
}
