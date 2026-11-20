package com.quickverse.bible;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Leitura em voz alta com o motor do Google (plugin próprio do app)
        registerPlugin(SpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
