package com.quickverse.bible;

import android.content.Intent;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Leitura em voz alta com o motor de voz do Google (com.google.android.tts) quando está instalado;
 * sem ele, o Android usa o motor padrão do aparelho (ex.: Samsung).
 * speak() só termina quando a frase acaba de ser dita (ou é interrompida).
 */
@CapacitorPlugin(name = "QVSpeech")
public class SpeechPlugin extends Plugin implements TextToSpeech.OnInitListener {
    private static final String GOOGLE = "com.google.android.tts";

    private TextToSpeech tts;
    private boolean ready = false;
    private boolean failed = false;
    private final List<Runnable> waiting = new ArrayList<>();
    private final Map<String, PluginCall> pending = new HashMap<>();

    @Override
    public void load() {
        // Com um motor que não existe, o Android usa o padrão
        tts = new TextToSpeech(getContext(), this, GOOGLE);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String id) {}

            @Override
            public void onDone(String id) { finish(id, null); }

            @Override
            @Deprecated
            public void onError(String id) { finish(id, "Erro na voz"); }

            @Override
            public void onError(String id, int code) { finish(id, "Erro na voz (" + code + ")"); }

            @Override
            public void onStop(String id, boolean interrupted) { finish(id, null); }
        });
    }

    @Override
    public void onInit(int status) {
        ready = status == TextToSpeech.SUCCESS;
        failed = !ready;
        if (ready) {
            tts.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build());
        }
        List<Runnable> queued;
        synchronized (waiting) {
            queued = new ArrayList<>(waiting);
            waiting.clear();
        }
        for (Runnable task : queued) task.run();
    }

    private void whenReady(PluginCall call, Runnable task) {
        if (failed) { call.reject("O motor de voz do aparelho não iniciou"); return; }
        if (ready) { task.run(); return; }
        synchronized (waiting) { waiting.add(() -> { if (failed) call.reject("O motor de voz do aparelho não iniciou"); else task.run(); }); }
    }

    private void finish(String id, String error) {
        PluginCall call;
        synchronized (pending) { call = pending.remove(id); }
        if (call == null) return;
        if (error == null) call.resolve(); else call.reject(error);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        String lang = call.getString("lang", "pt-BR");
        String voiceName = call.getString("voice", null);
        float rate = call.getFloat("rate", 1.0f);
        whenReady(call, () -> {
            Locale locale = Locale.forLanguageTag(lang);
            Voice chosen = null;
            if (voiceName != null) {
                Set<Voice> voices = tts.getVoices();
                if (voices != null) for (Voice v : voices) if (v.getName().equals(voiceName)) { chosen = v; break; }
            }
            if (chosen != null) tts.setVoice(chosen); else tts.setLanguage(locale);
            tts.setSpeechRate(rate);
            String id = UUID.randomUUID().toString();
            synchronized (pending) { pending.put(id, call); }
            Bundle params = new Bundle();
            params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, id);
            if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, id) == TextToSpeech.ERROR) {
                synchronized (pending) { pending.remove(id); }
                call.reject("Não foi possível falar");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (tts != null) tts.stop();
        List<PluginCall> open;
        synchronized (pending) { open = new ArrayList<>(pending.values()); pending.clear(); }
        for (PluginCall c : open) c.resolve();
        call.resolve();
    }

    /** Vozes do motor em uso: nome, língua (pt-BR), se precisa de internet e se já está instalada */
    @PluginMethod
    public void getVoices(PluginCall call) {
        whenReady(call, () -> {
            JSArray list = new JSArray();
            Set<Voice> voices = tts.getVoices();
            if (voices != null) {
                for (Voice v : voices) {
                    JSObject item = new JSObject();
                    item.put("name", v.getName());
                    item.put("lang", v.getLocale().toLanguageTag());
                    item.put("network", v.isNetworkConnectionRequired());
                    item.put("installed", !v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED));
                    item.put("quality", v.getQuality());
                    list.put(item);
                }
            }
            JSObject result = new JSObject();
            result.put("engine", tts.getDefaultEngine());
            String current = null;
            try { current = (String) TextToSpeech.class.getMethod("getCurrentEngine").invoke(tts); } catch (Exception ignored) { }
            result.put("google", GOOGLE.equals(current) || isGoogleInstalled());
            result.put("voices", list);
            call.resolve(result);
        });
    }

    private boolean isGoogleInstalled() {
        if (tts == null) return false;
        for (TextToSpeech.EngineInfo info : tts.getEngines()) if (GOOGLE.equals(info.name)) return true;
        return false;
    }

    /** Ajustes de voz do Android (motor preferido, vozes, velocidade do sistema) */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent("com.android.settings.TTS_SETTINGS");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception error) {
            Intent fallback = new Intent(Settings.ACTION_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(fallback);
        }
        call.resolve();
    }

    /** Baixar vozes do Google (ecrã de dados de voz do motor) */
    @PluginMethod
    public void installVoices(PluginCall call) {
        Intent intent = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
        intent.setPackage(GOOGLE);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(intent);
        } catch (Exception error) {
            openSettings(call);
            return;
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
    }
}
