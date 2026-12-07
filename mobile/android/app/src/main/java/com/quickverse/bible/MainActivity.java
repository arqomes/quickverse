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
        LookupPlugin.handle(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        LookupPlugin.handle(this, intent);
    }

    @Override
    public void onStart() {
        super.onStart();
        // O botão flutuante não fica por cima do próprio QuickVerse; e arranca aqui se estiver
        // ligado em Ajustes (por exemplo ao voltar da página da permissão)
        FloatingLookupService.setAppVisible(true);
        FloatingLookupService.sync(this);
    }

    @Override
    public void onStop() {
        super.onStop();
        FloatingLookupService.setAppVisible(false);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Só com o foco o Android deixa ler o que foi copiado noutro app
        if (hasFocus) LookupPlugin.onFocus(this);
    }
}
