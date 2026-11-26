/**
 * Where to go after login. Only an in-app path captured by our own router is accepted, never a
 * full URL — this blocks "open redirect" tricks like /login?next=https://evil.example.
 *
 * @param {unknown} from  `location.state.from` set by RequireAuth.
 */
export function resolvePostLoginPath(from) {
  const path = typeof from === 'string' ? from : '/';
  return path.startsWith('/') && !path.startsWith('//') ? path : '/';
}
