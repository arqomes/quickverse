package com.quickverse.bible;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins próprios do app: voz (motor do Google) e consulta de versículos vinda de outros apps
        registerPlugin(SpeechPlugin.class);
        registerPlugin(LookupPlugin.class);
        super.onCreate(savedInstanceState);
        LookupPlugin.handle(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        LookupPlugin.handle(intent);
    }
}
