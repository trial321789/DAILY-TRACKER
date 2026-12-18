package com.lifeos.tracker;

import android.accounts.Account;
import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Task;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Google sign-in for the account and the Drive backup.
 *
 * The Drive backup writes to the hidden appDataFolder, so the access
 * token needs the drive.appdata scope - the standard Capacitor Google
 * auth plugins only return an ID token, which is not enough.
 *
 * The OAuth client (package + SHA-1) comes from the Google Cloud console;
 * the web client id is the serverClientId in capacitor.config.json.
 */
@CapacitorPlugin(name = "GoogleAuth")
public class GoogleAuthPlugin extends Plugin {
    private static final String DRIVE_APPDATA =
            "https://www.googleapis.com/auth/drive.appdata";

    private GoogleSignInClient client;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        String clientId = getConfig().getString("serverClientId", "");
        if (clientId == null || clientId.isEmpty()) {
            clientId = getContext().getString(R.string.server_client_id);
        }

        GoogleSignInOptions.Builder options =
                new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                        .requestEmail()
                        .requestScopes(new Scope(DRIVE_APPDATA));
        if (clientId != null && !clientId.isEmpty()) {
            options.requestIdToken(clientId);
        }

        client = GoogleSignIn.getClient(getContext(), options.build());
    }

    @PluginMethod
    public void initialize(PluginCall call) {
        // Nothing to do: load() already built the sign-in client from the config.
        call.resolve();
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        if (client == null) {
            call.reject("Google sign-in is not configured");
            return;
        }
        Intent intent = client.getSignInIntent();
        startActivityForResult(call, intent, "signInResult");
    }

    @ActivityCallback
    private void signInResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
        try {
            GoogleSignInAccount account = task.getResult(ApiException.class);
            Account googleAccount = account.getAccount();
            if (googleAccount == null) {
                call.reject("Google did not return an account");
                return;
            }

            executor.execute(() -> {
                try {
                    String token = GoogleAuthUtil.getToken(
                            getContext(), googleAccount, "oauth2:" + DRIVE_APPDATA);

                    JSObject authentication = new JSObject();
                    authentication.put("accessToken", token);
                    authentication.put("idToken",
                            account.getIdToken() == null ? "" : account.getIdToken());
                    authentication.put("refreshToken", "");

                    JSObject user = new JSObject();
                    user.put("email", account.getEmail() == null ? "" : account.getEmail());
                    user.put("name",
                            account.getDisplayName() == null ? "" : account.getDisplayName());
                    user.put("displayName",
                            account.getDisplayName() == null ? "" : account.getDisplayName());
                    user.put("authentication", authentication);

                    resolveOnUiThread(call, user);
                } catch (Exception error) {
                    rejectOnUiThread(call,
                            "Could not get Google access: " + error.getMessage(), error);
                }
            });
        } catch (ApiException error) {
            // 12501 = cancelled, 10 = DEVELOPER_ERROR (OAuth client/SHA-1 mismatch)
            call.reject("Google sign-in failed (code " + error.getStatusCode() + ")", error);
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        if (client == null) {
            call.resolve();
            return;
        }
        client.signOut().addOnCompleteListener(task -> call.resolve());
    }

    private void resolveOnUiThread(PluginCall call, JSObject value) {
        getActivity().runOnUiThread(() -> call.resolve(value));
    }

    private void rejectOnUiThread(PluginCall call, String message, Exception cause) {
        getActivity().runOnUiThread(() -> call.reject(message, cause));
    }
}
