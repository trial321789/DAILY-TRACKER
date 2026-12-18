/**
 * Google sign-in seam.
 * ═══════════════════════════════════════════════════════════════════
 * The native GoogleAuth plugin is registered by the Android app
 * (android/.../GoogleAuthPlugin.java) and returns a Drive-scoped access
 * token. Sign-in still needs an OAuth client from the Google Cloud
 * console; until it is configured every entry point degrades to
 * "unavailable" instead of pretending to log in.
 */

/**
 * The native plugin proxy, or null when this platform has no GoogleAuth.
 * Capacitor exposes native plugins through registerPlugin(), not through
 * Capacitor.Plugins (which only holds what JS registered by hand).
 */
export function googleAuth() {
  const capacitor = globalThis.Capacitor;
  if (!capacitor) return null;

  if (typeof capacitor.isNativePlatform === 'function' && !capacitor.isNativePlatform()) {
    return null;
  }
  if (typeof capacitor.isPluginAvailable === 'function' && !capacitor.isPluginAvailable('GoogleAuth')) {
    return null;
  }

  if (typeof capacitor.registerPlugin === 'function') {
    return capacitor.registerPlugin('GoogleAuth');
  }

  const plugin = capacitor.Plugins && capacitor.Plugins.GoogleAuth;
  return plugin && typeof plugin.signIn === 'function' ? plugin : null;
}

export function isGoogleAuthAvailable() {
  return Boolean(googleAuth());
}

/** Resolves { email, name, accessToken }; throws a readable error. */
export async function signInWithGoogle(plugin = googleAuth()) {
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
