/**
 * Google sign-in seam.
 * ═══════════════════════════════════════════════════════════════════
 * The native Google Auth plugin only exists once the OAuth client is
 * configured in the Android project. Until then every entry point
 * degrades to "unavailable" instead of pretending to log in.
 */

export function googleAuth() {
  const plugins = globalThis.Capacitor && globalThis.Capacitor.Plugins;
  const plugin = plugins && plugins.GoogleAuth;
  return plugin && typeof plugin.signIn === 'function' ? plugin : null;
}

export function isGoogleAuthAvailable() {
  return Boolean(googleAuth());
}

/** Resolves { email, name, accessToken }; throws a readable error. */
export async function signInWithGoogle() {
  const plugin = googleAuth();
  if (!plugin) {
    throw new Error(
      'Google sign-in is not set up yet. Add an OAuth client to activate it.'
    );
  }

  const user = await plugin.signIn();
  const accessToken =
    (user && user.accessToken) ||
    (user && user.authentication && user.authentication.accessToken) ||
    '';

  if (!accessToken) throw new Error('Google did not return an access token');

  return {
    email: (user && user.email) || '',
    name: (user && (user.displayName || user.name)) || '',
    accessToken
  };
}
