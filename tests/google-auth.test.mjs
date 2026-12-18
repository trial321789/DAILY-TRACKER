import test from 'node:test';
import assert from 'node:assert/strict';

import { googleAuth, isGoogleAuthAvailable, signInWithGoogle } from '../src/google-auth.js';

function withCapacitor(value, fn) {
  const had = Object.prototype.hasOwnProperty.call(globalThis, 'Capacitor');
  const previous = globalThis.Capacitor;
  globalThis.Capacitor = value;
  try {
    return fn();
  } finally {
    if (had) globalThis.Capacitor = previous;
    else delete globalThis.Capacitor;
  }
}

const native = (plugin = { signIn: async () => ({}) }) => ({
  isNativePlatform: () => true,
  isPluginAvailable: (name) => name === 'GoogleAuth',
  registerPlugin: (name) => (name === 'GoogleAuth' ? plugin : {})
});

test('googleAuth registers the native plugin', () => {
  const plugin = { signIn: async () => ({}) };

  withCapacitor(native(plugin), () => {
    assert.equal(googleAuth(), plugin);
    assert.equal(isGoogleAuthAvailable(), true);
  });
});

test('googleAuth is unavailable on web or when the native plugin is missing', () => {
  withCapacitor({ isNativePlatform: () => false }, () => {
    assert.equal(googleAuth(), null);
  });

  withCapacitor(
    { isNativePlatform: () => true, isPluginAvailable: () => false, registerPlugin: () => ({}) },
    () => {
      assert.equal(googleAuth(), null);
      assert.equal(isGoogleAuthAvailable(), false);
    }
  );

  withCapacitor(undefined, () => {
    assert.equal(isGoogleAuthAvailable(), false);
  });
});

test('google sign-in maps the native plugin response', async () => {
  const user = await signInWithGoogle({
    signIn: async () => ({
      email: 'me@example.com',
      displayName: 'Me',
      authentication: { accessToken: 'drive-token' }
    })
  });

  assert.deepEqual(user, {
    email: 'me@example.com',
    name: 'Me',
    accessToken: 'drive-token'
  });
});

test('google sign-in accepts a top-level access token too', async () => {
  const user = await signInWithGoogle({
    signIn: async () => ({ email: 'x@y.z', accessToken: 'tok' })
  });
  assert.equal(user.accessToken, 'tok');
});

test('google sign-in rejects without a plugin or an access token', async () => {
  await assert.rejects(signInWithGoogle(null), /not set up/i);
  await assert.rejects(signInWithGoogle({ signIn: async () => ({}) }), /access token/i);
});
